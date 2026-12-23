import 'server-only';
import { sql } from 'drizzle-orm';
import { db, type Tx } from '@/db';
import { ApiError, uniqueViolation } from '@/lib/api';
import { istToday } from '@/lib/dates';
import { CUSTOM_NO_MESSAGE, CUSTOM_NO_RE } from '@/lib/rules';
import { readSettings } from './settings.service';

export type NumberKind = 'design' | 'challan' | 'refinish' | 'fromrf' | 'job';

/** A short code in every number so the documents can never be mistaken for each other. */
const KINDS: Record<NumberKind, { code: string; sequence: string }> = {
  design: { code: 'DS', sequence: 'design_no_seq' },
  challan: { code: 'CH', sequence: 'challan_no_seq' },
  refinish: { code: 'RF', sequence: 'refinish_no_seq' },
  fromrf: { code: 'FR', sequence: 'from_refinish_no_seq' },
  job: { code: 'JW', sequence: 'job_order_no_seq' },
};

/** `PREFIX-CH-DDMMYY-000001`. The date is today in India; the sequence never restarts. */
async function format(kind: NumberKind, value: number) {
  const [year, month, day] = istToday().split('-');
  const prefix = (await readSettings())?.numberPrefix ?? 'OJC';
  return `${prefix}-${KINDS[kind].code}-${day}${month}${year.slice(2)}-${String(value).padStart(6, '0')}`;
}

export async function nextNumber(kind: NumberKind, tx: Tx) {
  const { rows } = await tx.execute<{ value: string }>(sql`SELECT nextval(${KINDS[kind].sequence}) AS value`);
  return format(kind, Number(rows[0].value));
}

/** The number the next create will get, without using it up (shown in the form). */
export async function peekNumber(kind: NumberKind) {
  const { rows } = await db.execute<{ last_value: string; is_called: boolean }>(sql`SELECT last_value, is_called FROM ${sql.identifier(KINDS[kind].sequence)}`);
  return format(kind, Number(rows[0].last_value) + (rows[0].is_called ? 1 : 0));
}

/** A hand-typed number: trimmed and checked; undefined when the caller wants an automatic one. */
export function cleanCustom(raw: unknown): string | undefined {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value) return undefined;
  if (!CUSTOM_NO_RE.test(value)) throw new ApiError(CUSTOM_NO_MESSAGE);
  return value;
}

/**
 * Saves a record under a number, inside one transaction. A typed number that is already used is the
 * caller's mistake; an automatic one that collides with a typed one simply takes the next.
 */
export async function insertNumbered<T>(kind: NumberKind, custom: string | undefined, save: (tx: Tx, no: string) => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await db.transaction(async (tx) => save(tx, custom ?? (await nextNumber(kind, tx))));
    } catch (error) {
      if (!uniqueViolation(error)?.includes('_no')) throw error;
      if (custom) throw new ApiError('This number is already used. Please choose another.', 409);
    }
  }
  throw new ApiError('Could not generate a free number. Please try again.', 409);
}
