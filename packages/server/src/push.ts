/** `fetch`, passed in so tests can record what would be sent. */
export type Send = (url: string, init: RequestInit) => Promise<Response>;

export type PushMessage = { to: string; title: string; body: string };

type Ticket = { status?: string; details?: { error?: string } };

type ExpoError = { code?: unknown; details?: unknown } | null | undefined;

const EXPO_URL = "https://exp.host/--/api/v2/push/send";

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

/**
 * The request's tokens that belong to another Expo project, by a refusal that lists tokens per
 * project. None unless it lists one of them as ours: a wrong `experience` would name them all.
 */
function foreignTokens(error: ExpoError, messages: PushMessage[], experience?: string): string[] {
  if (error?.code !== "PUSH_TOO_MANY_EXPERIENCE_IDS" || !experience) return [];
  const projects = Object(error.details) as Record<string, unknown>;
  const lists = Object.values(projects);
  if (!lists.every(isStrings)) return [];
  const sent = messages.map(({ to }) => to);
  const ours = new Set(projects[experience] as string[] | undefined);
  if (!sent.some((token) => ours.has(token))) return [];
  const listed = new Set(lists.flat());
  return sent.filter((token) => listed.has(token) && !ours.has(token));
}

/** One Expo request. Never log Expo's text or a token. */
export async function sendPush(
  send: Send,
  messages: PushMessage[],
  experience?: string,
): Promise<{ outcome: PushResult; foreign: string[] }> {
  const result = (outcome: PushResult, foreign: string[] = []) => ({ outcome, foreign });
  let status: number | undefined;
  try {
    const response = await send(EXPO_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        messages.map((message) => ({ ...message, channelId: "episodes", priority: "high" })),
      ),
      signal: AbortSignal.timeout(10_000),
    });
    status = response.status;
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { errors?: unknown } | null;
      const errors = Array.isArray(body?.errors) ? (body.errors as ExpoError[]) : undefined;
      console.error("Expo push failed", status, safeCode(errors?.[0]?.code));
      const refused = status >= 400 && (status < 500 || errors !== undefined);
      if (!refused) return result("failed");
      return result("refused", foreignTokens(errors?.[0], messages, experience));
    }
    const { data } = (await response.json()) as { data: Ticket[] };
    const failed = data.filter((ticket) => ticket.status !== "ok");
    for (const ticket of failed) {
      console.error("Expo push ticket failed", status, safeCode(ticket.details?.error));
    }
    return result(failed.length === 0 && data.length === messages.length ? "ok" : "failed");
  } catch {
    console.error("Expo push failed", status);
    return result("failed");
  }
}
