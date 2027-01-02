import type { D1Database } from "@cloudflare/workers-types";
import { hashKey, newDeviceKey } from "./device-key.js";

export type Device = { keyHash: string; pushToken: string | null };

/** Stores a new device and returns its key. A stored push token replaces its old row. */
export async function register(db: D1Database, pushToken: string | null): Promise<string> {
  const key = newDeviceKey();
  await db
    .prepare("INSERT OR REPLACE INTO devices (key_hash, push_token) VALUES (?, ?)")
    .bind(await hashKey(key), pushToken)
    .run();
  return key;
}

export async function findDevice(db: D1Database, key: string): Promise<Device | null> {
  return db
    .prepare("SELECT key_hash AS keyHash, push_token AS pushToken FROM devices WHERE key_hash = ?")
    .bind(await hashKey(key))
    .first<Device>();
}

/** Gives a device another push token. A device that holds it is deleted, with its follows. */
export async function replacePushToken(
  db: D1Database,
  keyHash: string,
  pushToken: string,
): Promise<void> {
  await db
    .prepare("UPDATE OR REPLACE devices SET push_token = ? WHERE key_hash = ?")
    .bind(pushToken, keyHash)
    .run();
}

/** Sets these push tokens aside. Their devices keep their rows and follows. */
export async function dropPushTokens(db: D1Database, pushTokens: string[]): Promise<void> {
  await db
    .prepare(
      "UPDATE devices SET push_token = NULL WHERE push_token IN (SELECT value FROM json_each(?))",
    )
    .bind(JSON.stringify(pushTokens))
    .run();
}

/** Deletes these devices, with their follows. One that has another token by now stays. */
export async function deleteDevices(
  db: D1Database,
  devices: { keyHash: string; pushToken: string }[],
): Promise<void> {
  if (devices.length === 0) return;
  await db
    .prepare(
      `DELETE FROM devices WHERE (key_hash, push_token) IN
       (SELECT value ->> 'keyHash', value ->> 'pushToken' FROM json_each(?))`,
    )
    .bind(JSON.stringify(devices))
    .run();
}
