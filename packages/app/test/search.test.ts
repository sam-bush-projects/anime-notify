import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api";
import { createSearch, type SearchState } from "../src/search";

const show = (title: string) => ({ id: title, title, image: null, services: [] });
const results = (title: string) => ({ status: "results", shows: [show(title)] });
const loading = { status: "loading" };
const idle = { status: "idle" };

/** A search whose server answers only when the test says so. */
function world() {
  const answers: { resolve: (title?: string) => void; reject: (error: unknown) => void }[] = [];
  const search = vi.fn<(query: string) => Promise<ReturnType<typeof show>[]>>(
    () =>
      new Promise((resolve, reject) => {
        answers.push({ resolve: (title) => resolve(title ? [show(title)] : []), reject });
      }),
  );
  const states: SearchState[] = [];
  const box = createSearch({ search, onState: (state) => void states.push(state) });
  const wait = (ms = 400) => vi.advanceTimersByTimeAsync(ms);
  const queries = () => search.mock.calls.map(([query]) => query);
  return { box, answers, queries, states, wait, last: () => states.at(-1) };
}

describe("first-version", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("AC-7: typing quickly shows loading and sends only the last query", async () => {
    const { box, answers, queries, wait, last } = world();
    for (const text of ["fr", "fri", "frie"]) {
      box.type(text);
      expect(last()).toEqual(loading);
      await wait(399);
    }
    expect(queries()).toEqual([]);
    await wait(1);
    expect(queries()).toEqual(["frie"]);
    answers[0]!.resolve("Frieren");
    await wait(0);
    expect(last()).toEqual(results("Frieren"));
    box.type("friez");
    expect(last()).toEqual(loading);
  });

  it("AC-7: the same trimmed query is not searched again", async () => {
    const { box, answers, queries, wait, last } = world();
    box.type("one");
    box.type("one ");
    await wait();
    answers[0]!.resolve("One");
    await wait(0);
    box.type(" one");
    expect(last()).toEqual(results("One"));
    await wait();
    expect(queries()).toEqual(["one"]);
  });

  it.each(["answer", "error"])("AC-7: ignores a late %s to an older query", async (late) => {
    const { box, answers, wait, last } = world();
    box.type("one");
    await wait();
    box.type("two");
    await wait();
    answers[1]!.resolve("Two");
    await wait(0);
    if (late === "answer") answers[0]!.resolve("One");
    else answers[0]!.reject(new ApiError(503));
    await wait(0);
    expect(last()).toEqual(results("Two"));
  });

  it("AC-7: an empty result has its own state", async () => {
    const { box, answers, wait, last } = world();
    box.type("zz");
    await wait();
    answers[0]!.resolve();
    await wait(0);
    expect(last()).toEqual({ status: "empty" });
  });

  it.each([
    [503, "Search is not available right now. Try again in a minute."],
    [429, "Too many tries. Wait a minute, then try again."],
    [undefined, "Can't reach the server. Check your connection and try again."],
  ])("AC-7: status %s is an error, and retry repeats the query", async (status, message) => {
    const { box, answers, queries, wait, last } = world();
    box.type("frieren");
    await wait();
    answers[0]!.reject(new ApiError(status));
    await wait(0);
    expect(last()).toEqual({ status: "error", message });
    box.retry();
    expect(last()).toEqual(loading);
    await wait(0);
    expect(queries()).toEqual(["frieren", "frieren"]);
    answers[1]!.resolve("Frieren");
    await wait(0);
    expect(last()).toEqual(results("Frieren"));
  });

  it.each(["", "a", " a ", "😀"])(
    "AC-7: '%s' goes back to idle and sends nothing",
    async (text) => {
      const { box, answers, queries, wait, last } = world();
      box.type("one");
      await wait();
      box.type("two");
      box.type(text);
      expect(last()).toEqual(idle);
      answers[0]!.resolve("One");
      await wait();
      expect(queries()).toEqual(["one"]);
      expect(last()).toEqual(idle);
    },
  );

  it("AC-7: stop cancels the waiting search and ignores a late answer", async () => {
    const { box, answers, queries, states, wait } = world();
    box.type("one");
    await wait();
    box.type("two");
    box.stop();
    const seen = states.length;
    answers[0]!.resolve("One");
    await wait();
    expect(queries()).toEqual(["one"]);
    expect(states).toHaveLength(seen);
  });
});
