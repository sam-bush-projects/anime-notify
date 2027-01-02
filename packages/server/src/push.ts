/** `fetch`, passed in so tests can record what would be sent. */
export type Send = (url: string, init: RequestInit) => Promise<Response>;

export type PushMessage = { to: string; title: string; body: string };

type ExpoError = { code?: unknown; details?: unknown } | null | undefined;

const EXPO_URL = "https://exp.host/--/api/v2/push/send";
const RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";

/** The error code of a ticket or receipt whose app is no longer on the phone. */
export const GONE = "DeviceNotRegistered";

/**
 * `refused`: Expo accepted nothing, so sending again repeats nothing. `failed`: anything else that
 * isn't `ok`, where it may have accepted something.
 */
export type PushResult = "ok" | "refused" | "failed";

/** An error code as it may be logged: Expo could put a token where the code goes. */
const safeCode = (code: unknown) =>
  typeof code === "string" && /^[A-Za-z_]{1,40}$/.test(code) ? code : "unknown";

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

/** A ticket or a receipt. `error` is null when it is good. */
export type Answer = { id: string | null; error: string | null };

function readAnswer(value: unknown): Answer {
  const { status, id, details } = Object(value) as Record<string, unknown>;
  return {
    id: typeof id === "string" ? id : null,
    error: status === "ok" ? null : safeCode((Object(details) as { error?: unknown }).error),
  };
}

const postJson = (send: Send, url: string, body: unknown) =>
  send(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });

/**
 * The request's tokens that belong to another Expo project, by a refusal that lists tokens per
 * project. None unless it lists one of them as ours: a wrong `experience` would name them all.
 */
function foreignTokens(
  errors: ExpoError[],
  messages: PushMessage[],
  experience?: string,
): string[] {
  const error = errors.find((each) => each?.code === "PUSH_TOO_MANY_EXPERIENCE_IDS");
  if (!error || !experience) return [];
  const projects = Object(error.details) as Record<string, unknown>;
  const lists = Object.values(projects);
  if (!lists.every(isStrings)) return [];
  const sent = messages.map(({ to }) => to);
  const ours = new Set(projects[experience] as string[] | undefined);
  if (!sent.some((token) => ours.has(token))) return [];
  const listed = new Set(lists.flat());
  return sent.filter((token) => listed.has(token) && !ours.has(token));
}

/**
 * One Expo request. `tickets` are in the order of the messages, or empty when Expo didn't give one
 * per message. Never log Expo's text or a token.
 */
export async function sendPush(
  send: Send,
  messages: PushMessage[],
  experience?: string,
): Promise<{ outcome: PushResult; foreign: string[]; tickets: Answer[] }> {
  const result = (outcome: PushResult, foreign: string[] = [], tickets: Answer[] = []) => ({
    outcome,
    foreign,
    tickets,
  });
  let status: number | undefined;
  try {
    const response = await postJson(
      send,
      EXPO_URL,
      messages.map((message) => ({ ...message, channelId: "episodes", priority: "high" })),
    );
    status = response.status;
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { errors?: unknown } | null;
      const errors = Array.isArray(body?.errors) ? (body.errors as ExpoError[]) : undefined;
      console.error("Expo push failed", status, safeCode(errors?.[0]?.code));
      const refused = status >= 400 && (status < 500 || errors !== undefined);
      if (!refused) return result("failed");
      return result("refused", foreignTokens(errors ?? [], messages, experience));
    }
    const { data } = (await response.json()) as { data: unknown[] };
    const tickets = data.map(readAnswer);
    const failed = tickets.filter(({ error }) => error !== null);
    for (const { error } of failed) console.error("Expo push ticket failed", status, error);
    if (tickets.length !== messages.length) return result("failed");
    return result(failed.length === 0 ? "ok" : "failed", [], tickets);
  } catch {
    console.error("Expo push failed", status);
    return result("failed");
  }
}

/** The receipts Expo has for these tickets, by ticket id, or null when the request failed. */
export async function fetchReceipts(
  send: Send,
  ids: string[],
): Promise<Map<string, Answer> | null> {
  let status: number | undefined;
  try {
    const response = await postJson(send, RECEIPTS_URL, { ids });
    status = response.status;
    if (response.ok) {
      const { data } = (await response.json()) as { data?: unknown };
      if (typeof data === "object" && data !== null && !Array.isArray(data)) {
        return new Map(Object.entries(data).map(([id, value]) => [id, readAnswer(value)]));
      }
    }
  } catch {
    // Logged below, like every other failure.
  }
  console.error("Expo receipts failed", status);
  return null;
}
