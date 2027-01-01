import { describe, expect, it } from "vitest";
import { KEYED_ROUTES } from "../src/index.js";
import { setup } from "./helpers.js";

const anime = [
  { route: "a", title: "Zeta" },
  { route: "b", title: "Alpha", imageVersionRoute: "b.jpg" },
  { route: "re:zero", title: "Mid" },
];
const image = "https://img.animeschedule.net/production/assets/public/img/b.jpg";
const zeta = { id: "a", title: "Zeta", image: null };
const alpha = { id: "b", title: "Alpha", image };

/** Shows stored by one search, after which AnimeSchedule is down. */
async function following() {
  let down = false;
  const context = setup(() => {
    if (down) throw new Error("down");
    return Response.json({ anime });
  });
  const device = async () => {
    const auth = `Bearer ${await context.register()}`;
    const change = async (method: "PUT" | "DELETE", id: string) =>
      (await context.call(method, `/follows/${id}`, { auth })).status;
    const list = async () => {
      const response = await context.call("GET", "/follows", { auth });
      expect(response.status).toBe(200);
      return response.json();
    };
    return { auth, change, list };
  };
  const first = await device();
  expect((await context.call("GET", "/shows?q=test", { auth: first.auth })).status).toBe(200);
  down = true;
  return { ...context, first, device };
}

describe("first-version", () => {
  it("AC-9: follows and unfollows twice, and leaves another device's list alone", async () => {
    const { first, device } = await following();
    const other = await device();
    expect([await other.change("PUT", "a"), await other.change("PUT", "b")]).toEqual([204, 204]);
    expect([await first.change("PUT", "a"), await first.change("PUT", "a")]).toEqual([204, 204]);
    expect(await first.list()).toEqual({ follows: [zeta] });
    expect(await first.change("DELETE", "a")).toBe(204);
    expect(await first.change("DELETE", "a")).toBe(204);
    expect(await first.list()).toEqual({ follows: [] });
    expect(await other.list()).toEqual({ follows: [alpha, zeta] });
  });

  it("AC-9: the three follow routes need a device key", () => {
    expect(KEYED_ROUTES).toEqual(
      expect.arrayContaining([
        { method: "GET", path: "/follows" },
        { method: "PUT", path: "/follows/:show" },
        { method: "DELETE", path: "/follows/:show" },
      ]),
    );
  });

  it("AC-24: follows and lists stored shows while AnimeSchedule is down", async () => {
    const { first, send } = await following();
    for (const id of ["a", "b", "re%3Azero"]) expect(await first.change("PUT", id)).toBe(204);
    const mid = { id: "re:zero", title: "Mid", image: null };
    expect(await first.list()).toEqual({ follows: [alpha, mid, zeta] });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("AC-24: an unknown show gives 404 and stores nothing", async () => {
    const { first, follows } = await following();
    expect(await first.change("PUT", "a")).toBe(204);
    expect(await first.change("PUT", "unknown")).toBe(404);
    expect(await first.change("PUT", "%zz")).toBe(404);
    expect(follows()).toEqual(["a"]);
  });
});
