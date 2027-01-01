import type { RateLimit } from "@cloudflare/workers-types";

/** The rate limit bindings. Their numbers are in `wrangler.jsonc`. */
export type Limiters = {
  LIMIT_REGISTER: RateLimit;
  LIMIT_TEST_PUSH: RateLimit;
  LIMIT_SEARCH: RateLimit;
  LIMIT_OTHER: RateLimit;
};

/** Routes with their own limit. Every other request counts on `LIMIT_OTHER`. */
const OWN_LIMIT: Record<string, keyof Limiters> = {
  "POST /devices": "LIMIT_REGISTER",
  "POST /test-push": "LIMIT_TEST_PUSH",
  "GET /shows": "LIMIT_SEARCH",
};

/** An IPv4 address as it is; an IPv6 address by its /64, whatever its spelling. */
function networkOf(address: string): string {
  if (!address.includes(":")) return address;
  // A trailing IPv4 part stands for two groups.
  const [head = [], tail = []] = address
    .replace(/\d+(\.\d+){3}$/, "0:0")
    .split("::")
    .map((part) => (part ? part.split(":") : []));
  const zeros = Array<string>(Math.max(0, 8 - head.length - tail.length)).fill("0");
  return [...head, ...zeros, ...tail]
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(":");
}

/** Counts this request against its address. True when the address is over the route's limit. */
export async function isOverLimit(
  env: Limiters,
  route: string,
  request: Request,
): Promise<boolean> {
  const limiter = Object.hasOwn(OWN_LIMIT, route) ? OWN_LIMIT[route]! : "LIMIT_OTHER";
  // Cloudflare always sets the header. Without it, requests share one count.
  const key = networkOf(request.headers.get("CF-Connecting-IP") ?? "");
  return !(await env[limiter].limit({ key })).success;
}
