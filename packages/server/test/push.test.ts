import { inspect } from "node:util";
import { describe, expect, it, vi } from "vitest";
import type { PushMessage } from "../src/push.js";
import { EXPERIENCE } from "./helpers.js";
import { accepted, job, listing, LOGS, spyOnLogs } from "./job.js";

const STRANGER = "@stranger/app";
const CODE = "PUSH_TOO_MANY_EXPERIENCE_IDS";
const token = (name: string) => `ExponentPushToken[${name}]`;
const tokens = (messages: PushMessage[]) => messages.map(({ to }) => to).sort();
const refuse = (error: object) => Response.json({ errors: [error] }, { status: 400 });

const logged = () =>
  inspect(
    LOGS.flatMap((level) => vi.mocked(console[level]).mock.calls),
    { depth: 9 },
  );

/** A job with this many phones that follow show "a", which is due at minute 1. */
async function crowd(count: number) {
  const context = job();
  for (let i = 0; i < count; i++) await context.follower(String(i), "a");
  await context.store(listing("a", 1));
  return context;
}

describe("first-version", () => {
  spyOnLogs();

  it("AC-18: 250 followers get 3 requests, and only the refused one is sent again", async () => {
    const { expo, run, requests } = await crowd(250);
    let calls = 0;
    expo.reply = (messages) => (++calls === 2 ? refuse({}) : accepted(messages));
    await run(1);
    const sent = requests();
    expect(sent.map(({ length }) => length)).toEqual([100, 100, 50]);
    await run(2);
    expect(requests().map(tokens)).toEqual([tokens(sent[1]!)]);
    await run(3);
    expect(requests()).toEqual([]);
  });

  it("AC-18: a token of another Expo project is set aside and the rest go out", async () => {
    const { expo, call, register, follow, follower, follows, rows, run, requests, store } = job();
    await follower("one", "a");
    // The stranger has more tokens than we do.
    await follower("other", "a");
    const key = await register(token("bad"));
    await follow(key, "a");
    await store(listing("a", 1));
    const foreign = [token("other"), token("bad")];
    expo.reply = (messages) => {
      const theirs = tokens(messages).filter((to) => foreign.includes(to));
      if (theirs.length === 0) return accepted(messages);
      const ours = tokens(messages).filter((to) => !foreign.includes(to));
      return refuse({ code: CODE, details: { [EXPERIENCE]: ours, [STRANGER]: theirs } });
    };
    await run(1);
    expect(requests().map(tokens)).toEqual([
      [token("bad"), token("one"), token("other")],
      [token("one")],
    ]);
    expect(rows("devices").map((row) => row.push_token)).toEqual([token("one"), null, null]);
    expect(follows()).toHaveLength(3);
    expect(rows("alerts")).toHaveLength(1);
    await run(2);
    expect(requests()).toEqual([]);
    const body = JSON.stringify({ pushToken: token("good") });
    await call("PUT", "/devices/me", { body, auth: `Bearer ${key}` });
    await run(3);
    expect(requests().map(tokens)).toEqual([[token("good")]]);
    expect(logged()).not.toMatch(/ExponentPushToken|hash-/);
  });

  // Each gets the refused request's tokens. "idle" is a phone that no request holds.
  type Refusal = (sent: string[]) => object;
  const split = ([first, ...rest]: string[]) => ({ [EXPERIENCE]: rest, [STRANGER]: [first] });
  const listed = (details: (sent: string[]) => unknown): Refusal => {
    return (sent) => ({ code: CODE, details: details(sent) });
  };
  it.each<[string, Refusal]>([
    ["has another code", (sent) => ({ code: "PUSH_TOO_BIG", details: split(sent) })],
    ["has a token as its code", ([first]) => ({ code: first })],
    ["has no details", listed(() => undefined)],
    ["has details that are no object", listed(([first]) => first)],
    ["lists ours as a string", listed(([a, b]) => ({ [EXPERIENCE]: b, [STRANGER]: [a] }))],
    ["lacks our name", listed(([a, ...rest]) => ({ [STRANGER]: [a], "@other/app": rest }))],
    [
      "has none of our tokens under our name",
      listed((sent) => ({ [EXPERIENCE]: [token("idle")], [STRANGER]: sent })),
    ],
    [
      "has foreign tokens that were not sent",
      listed((sent) => ({ [EXPERIENCE]: sent, [STRANGER]: [token("idle")] })),
    ],
    ["lists a token under both names", listed((sent) => ({ ...split(sent), [EXPERIENCE]: sent }))],
    ["comes with no EXPO_EXPERIENCE set", listed(split)],
  ])("AC-18: nothing is set aside when the refusal %s", async (name, refusal) => {
    const { expo, env, follower, rows, run, requests } = await crowd(101);
    await follower("idle");
    if (name.includes("EXPO_EXPERIENCE")) Reflect.deleteProperty(env, "EXPO_EXPERIENCE");
    let calls = 0;
    expo.reply = (messages) =>
      ++calls === 1 ? refuse(refusal(messages.map(({ to }) => to))) : accepted(messages);
    await run(1);
    const sent = requests();
    expect(sent.map(({ length }) => length)).toEqual([100, 1]);
    expect(rows("devices").filter((row) => row.push_token === null)).toEqual([]);
    await run(2);
    expect(requests().map(tokens)).toEqual([tokens(sent[0]!)]);
    expect(logged()).not.toMatch(/ExponentPushToken|hash-/);
  });

  it("AC-18: a run makes at most 10 requests, and the next sends the rest", async () => {
    const { run, requests } = await crowd(1001);
    await run(1);
    const first = requests();
    expect(first.map(({ length }) => length)).toEqual(Array(10).fill(100));
    await run(2);
    const next = requests();
    expect(next.map(({ length }) => length)).toEqual([1]);
    expect(new Set(tokens([...first, ...next].flat())).size).toBe(1001);
  });
});
