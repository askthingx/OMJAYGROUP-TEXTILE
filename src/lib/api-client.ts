/**
 * Tiny fetch wrapper for the work screens. Throws an Error carrying the
 * server's own message (already phrased for a person: "This mobile number is
 * already used by another party"), so callers just `toast.error(e.message)`.
 */
export async function apiFetch<T = unknown>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  let body: unknown = null;
  try { body = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    const msg = (body as { error?: string } | null)?.error;
    throw new Error(msg || `Request failed (${res.status})`);
  }
  return body as T;
}

export const errMsg = (e: unknown, fallback = 'Something went wrong') =>
  e instanceof Error && e.message ? e.message : fallback;
