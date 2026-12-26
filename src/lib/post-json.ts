export type Posted<T> = { data: T; error?: undefined } | { data?: undefined; error: string };

const UNREACHABLE = "We could not reach the server. Try again.";
const FAILED = "Something went wrong. Try again.";

type Refusal = { error?: string; details?: { message: string }[] };

/** Sends a form to one of our own routes. Never throws: a failure comes back as a sentence to show. */
export async function postJson<T = unknown>(url: string, body: unknown): Promise<Posted<T>> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const answer = await response.json().catch(() => null);
    if (response.ok && answer) return { data: answer as T };
    const { error, details } = (answer ?? {}) as Refusal;
    return { error: details?.map(({ message }) => message).join(" ") || error || FAILED };
  } catch {
    return { error: UNREACHABLE };
  }
}
