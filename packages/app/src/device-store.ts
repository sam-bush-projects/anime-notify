import * as SecureStore from "expo-secure-store";

export type StoredDevice = { deviceKey: string; pushToken: string | null };

const KEY = "device";

/** The stored device, or null when there is none or the text is unusable. A failed read rejects. */
export async function loadDevice(): Promise<StoredDevice | null> {
  const text = await SecureStore.getItemAsync(KEY);
  if (text === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  const { deviceKey, pushToken } = (value ?? {}) as Partial<Record<keyof StoredDevice, unknown>>;
  if (typeof deviceKey !== "string") return null;
  if (typeof pushToken !== "string" && pushToken !== null) return null;
  return { deviceKey, pushToken };
}

export function saveDevice(device: StoredDevice): Promise<void> {
  return SecureStore.setItemAsync(KEY, JSON.stringify(device));
}
