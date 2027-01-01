import type { Show } from "./api";
import { failureMessage } from "./test-push";

export type SearchState =
  | { status: "idle" | "loading" | "empty" }
  | { status: "results"; shows: Show[] }
  | { status: "error"; message: string };

type Options = {
  search: (query: string) => Promise<Show[]>;
  onState: (state: SearchState) => void;
  delayMs?: number;
};

/** Searches as the person types. Only the answer to the last query reaches `onState`. */
export function createSearch({ search, onState, delayMs = 400 }: Options) {
  let query = "";
  let latest = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  /** Cancels a waiting search and ignores the answer to a running one. */
  function stop() {
    clearTimeout(timer);
    latest++;
  }

  async function send() {
    const mine = latest;
    let state: SearchState;
    try {
      const shows = await search(query);
      state = shows.length ? { status: "results", shows } : { status: "empty" };
    } catch (error) {
      state = { status: "error", message: failureMessage(error) };
    }
    if (mine === latest) onState(state);
  }

  function type(text: string) {
    // A space at an end changes nothing to search for.
    if (text.trim() === query) return;
    stop();
    query = text.trim();
    // Counted as code points, as the server does.
    if ([...query].length < 2) return onState({ status: "idle" });
    onState({ status: "loading" });
    timer = setTimeout(() => void send(), delayMs);
  }

  function retry() {
    stop();
    onState({ status: "loading" });
    void send();
  }

  return { type, retry, stop };
}
