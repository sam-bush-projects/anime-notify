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

const GONE = "DeviceNotRegistered";
const name = (to: string) => to.slice("ExponentPushToken[".length, -1);
const errorOf = (error: string) => ({ status: "error", message: token("1"), details: { error } });

/** Tickets with the id `r-<name>`, but an error ticket for the phones in `bad`. */
const ticketsFor = (messages: PushMessage[], bad: string[] = [], error = GONE) =>
  Response.json({
    data: messages.map(({ to }) =>
      bad.includes(name(to)) ? errorOf(error) : { status: "ok", id: `r-${name(to)}` },
    ),
  });

const receipts = (receipt: (id: string) => object) => (ids: string[]) =>
  Response.json({ data: Object.fromEntries(ids.map((id) => [id, receipt(id)])) });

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

  it("AC-18: the project error is found after another error", async () => {
    const { expo, follower, run, requests, store } = job();
    await follower("one", "a");
    await follower("bad", "a");
    await store(listing("a", 1));
    const details = { [EXPERIENCE]: [token("one")], [STRANGER]: [token("bad")] };
    const errors = [{ code: "PUSH_TOO_BIG" }, { code: CODE, details }];
    let calls = 0;
    expo.reply = (messages) =>
      ++calls === 1 ? Response.json({ errors }, { status: 400 }) : accepted(messages);
    await run(1);
    expect(requests().map(tokens)).toEqual([[token("bad"), token("one")], [token("one")]]);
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

  it("AC-19: an error ticket deletes only its device, and a short ticket list nobody", async () => {
    const { expo, run, rows, follows } = await crowd(103);
    let calls = 0;
    let gone = "";
    expo.reply = (messages) => {
      if (++calls === 1) return Response.json({ data: [errorOf(GONE)] });
      gone = messages[1]!.to; // Between two good ones.
      return ticketsFor(messages, [name(gone)]);
    };
    await run(1);
    expect(rows("devices")).toHaveLength(102);
    expect(rows("devices").map((row) => row.push_token)).not.toContain(gone);
    expect(follows()).toHaveLength(102);
    expect(vi.mocked(console.log).mock.calls).toEqual([["alert sent", 2]]);
    expect(logged()).not.toMatch(/ExponentPushToken|hash-/);
  });

  it("AC-19: another ticket error keeps the device, and is logged", async () => {
    const { expo, rows, follows, run, pushes, receiptRequests } = await crowd(2);
    expo.reply = (messages) => ticketsFor(messages, ["1"], "MessageRateExceeded");
    await run(1);
    expect(pushes()).toHaveLength(2);
    await run(16);
    expect(pushes()).toEqual([]);
    expect(receiptRequests()).toEqual([["r-0"]]);
    expect(rows("devices")).toHaveLength(2);
    expect(follows()).toHaveLength(2);
    expect(logged()).toContain("MessageRateExceeded");
    expect(logged()).not.toMatch(/ExponentPushToken|hash-/);
  });

  it("AC-19: a receipt is read once after 15 minutes, and deletes its device", async () => {
    const context = await crowd(3);
    const { env, expo, register, rows, follows, run, receiptRequests } = context;
    expo.reply = (messages) => ticketsFor(messages);
    expo.receipts = receipts(() => errorOf(GONE));
    await run(1);
    // Phone 1 gets a new token, and phone 2 registers its token again under a new key.
    await env.DB.prepare("UPDATE devices SET push_token = ? WHERE key_hash = 'hash-1'")
      .bind(token("new"))
      .run();
    await register(token("2"));
    await run(15);
    expect(receiptRequests()).toEqual([]);
    await run(16);
    expect(receiptRequests().map((ids) => ids.filter((id) => id !== "r-2").sort())).toEqual([
      ["r-0", "r-1"],
    ]);
    const left = rows("devices").map((row) => row.push_token);
    expect(left.sort()).toEqual([token("2"), token("new")]);
    expect(follows()).toHaveLength(1);
    await run(17);
    expect(receiptRequests()).toEqual([]);
    expect(logged()).not.toMatch(/ExponentPushToken|hash-/);
  });

  it.each([
    ["MessageTooBig", "MessageTooBig"],
    ["MessageRateExceeded", "MessageRateExceeded"],
    ["MismatchSenderId", "MismatchSenderId"],
    ["InvalidCredentials", "InvalidCredentials"],
    [`${token("1")} hash-1`, "unknown"],
  ])("AC-19: a receipt that says %s keeps the device and is logged", async (error, code) => {
    const { expo, rows, follows, run } = await crowd(1);
    expo.receipts = receipts(() => errorOf(error));
    await run(1);
    await run(16);
    expect(rows("devices").map((row) => row.push_token)).toEqual([token("0")]);
    expect(follows()).toHaveLength(1);
    expect(logged()).toContain(code);
    expect(logged()).not.toMatch(/ExponentPushToken|hash-/);
  });

  it("AC-19: a missing receipt is dropped and counted in the log", async () => {
    const { expo, rows, run, receiptRequests } = await crowd(3);
    expo.reply = (messages) => ticketsFor(messages);
    expo.receipts = (ids) => receipts(() => ({ status: "ok" }))(ids.filter((id) => id === "r-0"));
    await run(1);
    vi.mocked(console.log).mockClear();
    await run(16);
    expect(logged()).toMatch(/\b2\b/);
    expect(receiptRequests()).toHaveLength(1);
    await run(17);
    expect(receiptRequests()).toEqual([]);
    expect(rows("devices")).toHaveLength(3);
  });

  it.each<[string, () => Response]>([
    ["answers 500", () => new Response(token("0"), { status: 500 })],
    ["answers without data", () => Response.json({ errors: [token("0")] })],
    [
      "throws",
      () => {
        throw new Error(token("0"));
      },
    ],
  ])("AC-19: when Expo %s, receipts are asked again for 24 hours", async (_name, reply) => {
    const { expo, run, receiptRequests } = await crowd(1);
    expo.reply = (messages) => ticketsFor(messages);
    expo.receipts = reply;
    await run(1);
    for (const minute of [16, 17, 24 * 60]) {
      await run(minute);
      expect(receiptRequests()).toEqual([["r-0"]]);
    }
    await run(24 * 60 + 3);
    expect(receiptRequests()).toEqual([]);
    expect(logged()).not.toMatch(/ExponentPushToken|hash-/);
  });

  it("AC-19: receipts are read while a stale timetable holds an alert", async () => {
    const { down, follower, run, pushes, receiptRequests, store } = job();
    await follower("one", "a", "b");
    await store(listing("a", 1), listing("b", 70));
    await run(1);
    expect(pushes()).toHaveLength(1);
    down.add("all");
    await run(75);
    expect(pushes()).toEqual([]);
    expect(receiptRequests()).toHaveLength(1);
  });

  it("AC-19: 1,001 tickets are asked for as 1,000, then 1", async () => {
    const { run, receiptRequests } = await crowd(1001);
    await run(1);
    await run(2);
    const lengths = () => receiptRequests().map(({ length }) => length);
    await run(17);
    expect(lengths()).toEqual([1000]);
    await run(18);
    expect(lengths()).toEqual([1]);
  });
});
