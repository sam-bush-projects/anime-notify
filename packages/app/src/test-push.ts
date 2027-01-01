import { ApiError } from "./api";

type Register = () => Promise<"allowed" | "denied">;

export const NOTIFICATIONS_OFF = "Notifications are off. Turn them on in your phone's settings.";
const OFFLINE = "Can't reach the server. Check your connection and try again.";

export function failureMessage(error: unknown): string {
  // Fetching the push token calls Expo first, so an offline phone fails there.
  if ((error as { code?: unknown } | null)?.code === "ERR_NOTIFICATIONS_NETWORK_ERROR") {
    return OFFLINE;
  }
  if (error instanceof ApiError) {
    if (error.status === undefined) return OFFLINE;
    if (error.status === 429) return "Too many tries. Wait a minute, then try again.";
    if (error.status === 502) return "The server could not send the push. Try again.";
    if (error.status === 503) return "Search is not available right now. Try again in a minute.";
  }
  return "Something went wrong. Try again.";
}

/** Registers this phone. Returns the message to show, empty when all is well. */
export async function runRegistration(register: Register): Promise<string> {
  try {
    return (await register()) === "denied" ? NOTIFICATIONS_OFF : "";
  } catch (error) {
    return failureMessage(error);
  }
}

/** Registers this phone and asks for a test push. Returns the message to show. */
export async function runTestPush(steps: {
  register: Register;
  sendTestPush: () => Promise<void>;
}): Promise<string> {
  const problem = await runRegistration(steps.register);
  if (problem) return problem;
  try {
    await steps.sendTestPush();
    return "Sent. The push should arrive within a minute.";
  } catch (error) {
    return failureMessage(error);
  }
}
