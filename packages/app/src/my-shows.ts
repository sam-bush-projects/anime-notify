import type { Follow, NextEpisode } from "./api";
import { failureMessage } from "./test-push";

export type MyShowsState = {
  shows: Follow[];
  status: "loading" | "ready" | "error";
  message: string; // Why the load failed, else empty.
  busy: string[]; // Ids of the shows with a follow or unfollow running.
};

export const NO_SHOWS: MyShowsState = { shows: [], status: "ready", message: "", busy: [] };

/** The line under a followed show, in the phone's time zone unless one is given. */
export function nextEpisodeText(next: NextEpisode | null, timeZone?: string): string {
  if (!next) return "No subtitled date yet";
  const { firstEpisode, lastEpisode, airsAt } = next;
  const episodes =
    firstEpisode === lastEpisode
      ? `Episode ${lastEpisode}`
      : `Episodes ${firstEpisode}–${lastEpisode}`;
  const time = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(airsAt));
  return `${episodes}: ${time}`;
}

type Options = {
  list: () => Promise<Follow[]>;
  follow: (showId: string) => Promise<void>;
  unfollow: (showId: string) => Promise<void>;
  onState: (state: MyShowsState) => void;
};

/** The followed shows, for both screens. */
export function createMyShows({ list, follow, unfollow, onState }: Options) {
  let state = NO_SHOWS;
  let latest = 0;
  const set = (change: Partial<MyShowsState>) => onState((state = { ...state, ...change }));

  async function load(): Promise<void> {
    const mine = ++latest; // Only the answer to the latest load counts.
    set({ status: "loading", message: "" });
    try {
      const shows = await list();
      if (mine === latest) set({ shows, status: "ready" });
    } catch (error) {
      if (mine === latest) set({ status: "error", message: failureMessage(error) });
    }
  }

  /** Follows or unfollows. Returns the failure message, empty when all is well. */
  async function setFollowed(show: Follow, followed: boolean): Promise<string> {
    if (state.busy.includes(show.id)) return "";
    set({ busy: [...state.busy, show.id] });
    try {
      await (followed ? follow : unfollow)(show.id);
      const others = state.shows.filter(({ id }) => id !== show.id);
      set({ shows: followed ? [...others, show] : others });
      void load(); // For the server's order.
      return "";
    } catch (error) {
      return failureMessage(error);
    } finally {
      set({ busy: state.busy.filter((id) => id !== show.id) });
    }
  }

  return { load, setFollowed };
}
