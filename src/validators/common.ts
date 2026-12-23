import { z } from 'zod';
import { isTextKey, type TextKey } from '../lib/i18n';
import { MIN_PASSWORD_LENGTH } from '../lib/password';

/** Messages travel as text keys and are translated where they are shown. */
export type FormState = { ok?: boolean; error?: TextKey; fields?: Partial<Record<string, TextKey>> } | null;

// A field that is blank, or not on the form at all, means "no value".
const blankToNull = (value: unknown) => (value === undefined || (typeof value === 'string' && value.trim() === '') ? null : value);

export const name = z.string().trim().min(2, 'badName').max(100, 'badName');
export const email = z.string().trim().toLowerCase().max(150, 'badEmail').pipe(z.email('badEmail'));
/** Indian mobile number, for business contacts. */
export const mobile = z.string().trim().regex(/^[6-9][0-9]{9}$/, 'badMobile');
/** A sign-in number: exactly 10 digits. */
export const loginMobile = z.string().trim().regex(/^[0-9]{10}$/, 'badMobile');
export const password = z.string().min(MIN_PASSWORD_LENGTH, 'shortPassword').max(72, 'shortPassword');
export const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blankToNull, schema.nullable());

/** One message per wrong field, for showing under it. */
export function invalid(error: z.ZodError): FormState {
  const fields: Record<string, TextKey> = {};
  for (const issue of error.issues) fields[String(issue.path[0])] ??= isTextKey(issue.message) ? issue.message : 'required';
  return { error: 'invalid', fields };
}
