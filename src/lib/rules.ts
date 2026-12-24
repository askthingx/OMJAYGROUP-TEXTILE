/**
 * Rules shared by the forms and the server, so a screen and its API never disagree.
 * No server imports: safe in client components.
 */

/** Indian mobile number: exactly 10 digits, the first one 6-9. */
export const MOBILE_RE = /^[6-9][0-9]{9}$/;
export const MOBILE_MESSAGE = 'Mobile number must be 10 digits and start with 6, 7, 8 or 9';

/** A number typed by hand (design / challan): letters, digits and . _ - / only, up to 40 characters. */
export const CUSTOM_NO_RE = /^[A-Za-z0-9][A-Za-z0-9._\-/]{0,39}$/;
export const CUSTOM_NO_MESSAGE = 'Use letters, numbers and . _ - / only (40 characters at most)';

/** Escape the characters that act as wildcards in LIKE / ILIKE, so text is matched literally. */
export const likeLiteral = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

/** A record id from a URL or request body: anything else is "not found", never a database error. */
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);

/** yyyy-mm-dd that is a real calendar date. */
export function isDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
