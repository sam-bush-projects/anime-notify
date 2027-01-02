/** `fetch`, passed in so tests can record what would be sent. */
export type Send = (url: string, init: RequestInit) => Promise<Response>;

export type PushMessage = { to: string; title: string; body: string };

type Ticket = { status?: string; details?: { error?: string } };

const EXPO_URL = "https://exp.host/--/api/v2/push/send";

/**
 * `refused`: Expo accepted nothing, so sending again repeats nothing. `failed`: anything else that
 * isn't `ok`, where it may have accepted something.
 */
export type PushResult = "ok" | "refused" | "failed";

/** One Expo request. Never log Expo's text or a token. */
export async function sendPush(send: Send, messages: PushMessage[]): Promise<PushResult> {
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
      console.error("Expo push failed", status);
      if (status < 500) return status >= 400 ? "refused" : "failed";
      const body = (await response.json().catch(() => null)) as { errors?: unknown } | null;
      return Array.isArray(body?.errors) ? "refused" : "failed";
    }
    const { data } = (await response.json()) as { data: Ticket[] };
    const failed = data.filter((ticket) => ticket.status !== "ok");
    for (const ticket of failed) {
      console.error("Expo push ticket failed", status, ticket.details?.error);
    }
    return failed.length === 0 && data.length === messages.length ? "ok" : "failed";
  } catch {
    console.error("Expo push failed", status);
    return "failed";
  }
}
