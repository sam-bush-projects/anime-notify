import { describe, expect, it, vi } from "vitest";
import { ApiError, type Follow } from "../src/api";
import { createMyShows, type MyShowsState, nextEpisodeText, NO_SHOWS } from "../src/my-shows";
import { MyShowsScreen } from "../src/MyShowsScreen";
import { ShowRow } from "../src/ShowRow";
import { themeFor } from "../src/theme";
import { elements, text } from "./elements";

const openSettings = vi.hoisted(() => vi.fn<() => Promise<void>>(async () => {}));
vi.mock("react-native", () => ({
  FlatList: "FlatList",
  Image: "Image",
  Linking: { openSettings },
  Pressable: "Pressable",
  StyleSheet: { create: <T>(styles: T) => styles },
  Text: "Text",
  View: "View",
}));

const OFF = "Notifications are off. Turn them on in your phone's settings.";
const OFFLINE = "Can't reach the server. Check your connection and try again.";
const EMPTY = "No shows yet. Search for a show to follow it.";
const show = (id: string): Follow => ({ id, title: `Title ${id}`, image: null });
const [a, b] = [show("a"), show("b")];

const flush = () => new Promise((resolve) => setTimeout(resolve));

function world() {
  const lists: PromiseWithResolvers<Follow[]>[] = [];
  const changes: PromiseWithResolvers<void>[] = [];
  const change = () => changes[changes.push(Promise.withResolvers()) - 1]!.promise;
  const list = vi.fn(() => lists[lists.push(Promise.withResolvers()) - 1]!.promise);
  const follow = vi.fn<(showId: string) => Promise<void>>(change);
  const unfollow = vi.fn<(showId: string) => Promise<void>>(change);
  let state: MyShowsState = NO_SHOWS;
  const onState = (next: MyShowsState) => void (state = next);
  const shows = createMyShows({ list, follow, unfollow, onState });
  /** Loads the list and has the server answer it. */
  async function loaded(...answer: Follow[]) {
    const done = shows.load();
    lists.at(-1)!.resolve(answer);
    await done;
  }
  return { shows, lists, changes, list, follow, unfollow, loaded, state: () => state };
}

const onChange = vi.fn<(show: Follow, followed: boolean) => void>();
function screen(state: Partial<MyShowsState>, off = false, onRetry = () => {}) {
  const props = {
    theme: themeFor("light"),
    state: { ...NO_SHOWS, ...state },
    off,
    onRetry,
    onChange,
    children: null,
  };
  const tree = elements(MyShowsScreen(props));
  const list = tree.find(({ props }) => props.renderItem)?.props;
  const rows = (list?.data ?? []).flatMap((item) => elements(list!.renderItem!({ item })));
  const all = [...tree, ...rows];
  const button = (label: string) =>
    all.find(({ props }) => props.onPress && text(props.children) === label)?.props;
  const shown = text(all.filter(({ type }) => type === "Text"));
  return { button, shown };
}

describe("first-version", () => {
  it("AC-25: a load shows loading, keeps the shows and takes only the latest answer", async () => {
    const { shows, lists, loaded, state } = world();
    expect(NO_SHOWS).toEqual({ shows: [], status: "ready", message: "", busy: [] });
    await loaded(a);
    void shows.load();
    expect(state()).toMatchObject({ shows: [a], status: "loading", message: "" });
    void shows.load();
    lists[2]!.resolve([b]);
    lists[1]!.reject(new ApiError());
    await flush();
    expect(state()).toEqual({ ...NO_SHOWS, shows: [b] });
    void shows.load();
    lists[3]!.reject(new ApiError());
    await flush();
    expect(state()).toMatchObject({ shows: [b], status: "error", message: OFFLINE });
  });

  it("AC-25: follow and unfollow change the list at once, then load it again", async () => {
    const { shows, lists, changes, list, follow, unfollow, loaded, state } = world();
    await loaded(b);
    const followed = shows.setFollowed(a, true);
    expect(state().busy).toEqual(["a"]);
    await expect(shows.setFollowed(a, false)).resolves.toBe("");
    expect(unfollow).not.toHaveBeenCalled();
    changes[0]!.resolve();
    // Resolves although the new load has no answer yet.
    await expect(followed).resolves.toBe("");
    expect(follow.mock.calls).toEqual([["a"]]);
    expect(state().busy).toEqual([]);
    expect(state().shows).toHaveLength(2);
    expect(list).toHaveBeenCalledTimes(2);
    lists[1]!.resolve([a, b]);
    await flush();
    expect(state().shows).toEqual([a, b]);

    const again = shows.setFollowed(a, true);
    changes[1]!.resolve();
    await again;
    expect(state().shows).toHaveLength(2);

    const removed = shows.setFollowed(a, false);
    changes[2]!.resolve();
    await removed;
    expect(unfollow.mock.calls).toEqual([["a"]]);
    expect(state().shows).toEqual([b]);
  });

  it.each([true, false])("AC-25: a failed change to %s keeps the list", async (followed) => {
    const { shows, changes, list, loaded, state } = world();
    await loaded(b);
    const result = shows.setFollowed(followed ? a : b, followed);
    changes[0]!.reject(new ApiError());
    await expect(result).resolves.toBe(OFFLINE);
    expect(state()).toEqual({ ...NO_SHOWS, shows: [b] });
    expect(list).toHaveBeenCalledTimes(1);
  });

  it("AC-25: with notifications off, says so and links to the phone's settings", () => {
    expect(screen({}).shown).not.toContain(OFF);
    const { shown, button } = screen({}, true);
    expect(shown).toContain(OFF);
    button("Open settings")!.onPress!();
    expect(openSettings).toHaveBeenCalledTimes(1);
  });

  it("AC-25: server not reached says so, and Retry loads the list", async () => {
    const { shows, lists, state } = world();
    const view = () => screen(state(), false, () => void shows.load());
    const failed = shows.load();
    lists[0]!.reject(new ApiError());
    await failed;
    expect(view().shown).toContain(OFFLINE);
    expect(view().shown).not.toContain(EMPTY);
    view().button("Retry")!.onPress!();
    lists[1]!.resolve([a]);
    await flush();
    expect(view().shown).toContain(a.title);
    expect(view().shown).not.toContain(OFFLINE);
    expect(view().button("Retry")).toBeUndefined();
  });

  it("AC-25: says when the list is loading or empty", () => {
    expect(screen({}).shown).toContain(EMPTY);
    const loading = screen({ status: "loading" }).shown;
    expect(loading).toContain("Loading…");
    expect(loading).not.toContain(EMPTY);
    expect(screen({ status: "loading", shows: [a] }).shown).not.toContain("Loading…");
  });

  it("AC-25: a show's button is Follow or Unfollow, disabled while busy", () => {
    const button = screen({ shows: [a] }).button("Unfollow")!;
    expect(button.accessibilityLabel).toContain(a.title);
    expect(button.disabled).toBeFalsy();
    button.onPress!();
    expect(onChange.mock.calls).toEqual([[a, false]]);
    expect(screen({ shows: [a], busy: ["a"] }).button("Unfollow")!.disabled).toBe(true);
    const row = elements(
      ShowRow({ theme: themeFor("light"), show: b, follows: NO_SHOWS, onChange }),
    );
    const follow = row.find(({ props }) => props.onPress)!.props;
    expect(follow.accessibilityLabel).toBe(`Follow ${b.title}`);
    expect(text(follow.children)).toBe("Follow");
    follow.onPress!();
    expect(onChange).toHaveBeenLastCalledWith(b, true);
  });

  const next = { firstEpisode: 13, lastEpisode: 13, airsAt: "2027-01-09T01:00:00Z" };
  const NO_DATE = "No subtitled date yet";
  // ICU may put a narrow space before "PM".
  const spaces = (value: string) => value.replace(/\s/g, " ");

  it.each([
    [next, "Episode 13: Fri, Jan 8, 6:00 PM"],
    [{ ...next, firstEpisode: 1, lastEpisode: 2 }, "Episodes 1–2: Fri, Jan 8, 6:00 PM"],
    [null, NO_DATE],
  ])("AC-12: formats %j in the phone's time zone", (episode, expected) => {
    expect(spaces(nextEpisodeText(episode, "America/Denver"))).toBe(expected);
  });

  it("AC-12: My shows lists each show's next episode", () => {
    const shows = [
      { ...a, nextEpisode: next },
      { ...b, nextEpisode: null },
    ];
    vi.stubEnv("TZ", "America/Denver"); // The phone's zone.
    try {
      const { shown } = screen({ shows });
      expect(spaces(shown)).toContain("Episode 13: Fri, Jan 8, 6:00 PM");
      expect(shown).toContain(NO_DATE);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("AC-12: a show just followed has no episode line until the list loads", async () => {
    const { shows, lists, changes, state } = world();
    const followed = shows.setFollowed(a, true);
    changes[0]!.resolve();
    await followed;
    expect(screen(state()).shown).toContain(a.title);
    expect(screen(state()).shown).not.toMatch(/Episode|No subtitled date/);
    lists[0]!.resolve([{ ...a, nextEpisode: null }]);
    await flush();
    expect(screen(state()).shown).toContain(NO_DATE);
  });
});
