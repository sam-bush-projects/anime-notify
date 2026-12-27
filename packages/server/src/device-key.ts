const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

export const newDeviceKey = () => hex(crypto.getRandomValues(new Uint8Array(32)));

export async function hashKey(key: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return hex(new Uint8Array(digest));
}

// Expo's SDK accepts both prefixes.
const PUSH_TOKEN = /^Expo(nent)?PushToken\[[^\]\s]{1,100}\]$/;

export const isPushToken = (value: unknown): value is string =>
  typeof value === "string" && PUSH_TOKEN.test(value);
