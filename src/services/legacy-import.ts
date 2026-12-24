/**
 * THE WHOLE IMPORT FROM THE OLD APP, in one file. It runs when the super admin uses the "Export data" button.
 *
 *   1. Shapes      what the screen receives
 *   2. Read        the old database (READ ONLY, never written)
 *   3. Map         old rows -> this app's rows, what has to be adjusted, and what still stops the import
 *   4. Track       what a run added, so it can be run again without losing anyone's work
 *   5. Run         check, import, run again, mark as done
 *
 * One-time code. After "Mark as done" it can be removed: this file, src/app/api/legacy-import/,
 * src/components/legacy-import/, the button in the header (with canImport in the provider and app layout)
 * and LEGACY_DATABASE_URL in .env.
 */
import 'server-only';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Client, type PoolClient } from 'pg';
import { db } from '@/db';
import { settings as appSettings } from '@/db/schema';
import { ApiError } from '@/lib/api';
import { normalizePermissions, normalizePerms, PERMISSION_GRID } from '@/lib/permissions';

// ====================================================================================================
// 1. SHAPES
// ====================================================================================================


export interface LegacyOutlet { id: string; name: string; rows: number }
export interface LegacyReport {
  /** Outlets of the old database that have textile data. */
  outlets: LegacyOutlet[];
  outletIds: string[];
  /** Old row counts, per table. */
  counts: { table: string; old: number; adding: number }[];
  /** Anything that stops the import. */
  problems: string[];
  /** Everything that is changed on the way in, because the new app cannot hold the old value as it was. */
  adjustments: string[];
  /** Things to know before confirming. */
  notices: string[];
  /** Accounts whose old password could not be carried over, so they need one from the super admin. */
  newUsers: { name: string; login: string; role: string; isActive: boolean }[];
  /** Identifies exactly the old data that was checked; the import refuses anything else. */
  fingerprint: string | null;
}

// ====================================================================================================
// 2. READ THE OLD DATABASE
// ====================================================================================================

/**
 * Reads the old app's database (LEGACY_DATABASE_URL). Everything happens inside one READ ONLY, repeatable read
 * transaction that is rolled back at the end: nothing there can be written. Needs SELECT rights only.
 */

/** One old row with every value as the text PostgreSQL prints, so nothing is rounded or re-zoned on the way. */
export type Row = Record<string, string | null>;

/** The old tables this import understands, with every column they have. Anything else is reported, never ignored. */
export const OLD_COLUMNS = {
  textile_1_settings: 'outlet_id module_name default_language number_prefix created_at updated_at',
  textile_1_party: 'id outlet_id name mobile address gst created_at updated_at is_active',
  textile_1_design: 'id outlet_id design_no photo_key thumb_key created_at updated_at is_active is_custom',
  textile_1_number_counter: 'outlet_id kind last_no',
  textile_1_challan: 'id outlet_id challan_no party_id challan_date notes steps_done deleted_at created_by created_at updated_at',
  textile_1_challan_item: 'id challan_id design_id pieces rate steps_done fabric_id',
  textile_1_stage_log: 'id outlet_id challan_id action from_step to_step by_user_id reason created_at design_id',
  textile_1_refinish: 'id outlet_id refinish_no party_id challan_id status deleted_at created_by created_at updated_at source_refinish_id received_time reason notes',
  textile_1_refinish_item: 'id refinish_id design_id pieces status',
  textile_1_refinish_log: 'id outlet_id refinish_id action from_status to_status by_user_id reason created_at design_id',
  textile_1_fabric: 'id outlet_id name is_active created_at updated_at',
  textile_1_jobworker: 'id outlet_id name firm_name mobile types is_active created_at updated_at',
  textile_1_job_work: 'id outlet_id challan_id design_id grp jobworker_id sent_at received_at by_user_id',
  textile_1_label: 'id outlet_id name color created_at',
  textile_1_challan_label: 'challan_id label_id position',
  user_textile_1_permissions: 'user_id outlet_id updated_at',
} as const;
type Table = keyof typeof OLD_COLUMNS;

/** Rights are one boolean column per box; new ones there would be unknown rights, so they are listed by name. */
const PERMISSION_COLUMNS = [
  ...['party', 'design', 'challan'].flatMap((g) => ['view', 'add', 'edit', 'delete'].map((a) => `can_${a}_${g}`)),
  ...['raw_receive', 'raw_check', 'machine', 'stitch', 'value_add', 'delivery'].flatMap((g) => ['view', 'add', 'reverse'].map((a) => `can_${a}_${g}`)),
  ...['view', 'add', 'advance', 'edit', 'delete', 'reverse'].map((a) => `can_${a}_refinish`),
  'can_remark_challan', 'can_view_reports',
];
const columnsOf = (table: Table) => [...OLD_COLUMNS[table].split(' '), ...(table === 'user_textile_1_permissions' ? PERMISSION_COLUMNS : [])];

/** Left in some old databases and never used by the old app (a step could be done or reversed, not edited): not read. */
const LEFTOVER_COLUMNS = ['raw_receive', 'raw_check', 'machine', 'stitch', 'value_add', 'delivery'].map((g) => `user_textile_1_permissions.can_edit_${g}`);

/** Read as well, to know who had access and to carry over their sign-in. */
const PLATFORM = ['users', 'outlets', 'user_organizations', 'user_outlet_modules'];

/** Child tables reach their outlet through a parent. */
const SCOPE: Partial<Record<Table, string>> = {
  textile_1_challan_item: 'challan_id IN (SELECT id FROM public.textile_1_challan WHERE outlet_id = ANY($1::uuid[]))',
  textile_1_refinish_item: 'refinish_id IN (SELECT id FROM public.textile_1_refinish WHERE outlet_id = ANY($1::uuid[]))',
  textile_1_challan_label: 'challan_id IN (SELECT id FROM public.textile_1_challan WHERE outlet_id = ANY($1::uuid[]))',
  textile_1_stage_log: 'challan_id IN (SELECT id FROM public.textile_1_challan WHERE outlet_id = ANY($1::uuid[]))',
  // Only the rights of an outlet where the person holds the textile module.
  user_textile_1_permissions: `outlet_id = ANY($1::uuid[]) AND EXISTS (SELECT 1 FROM public.user_outlet_modules m
    WHERE m.user_id = user_textile_1_permissions.user_id AND m.outlet_id = user_textile_1_permissions.outlet_id AND m.module::text = 'TEXTILE_1')`,
  textile_1_refinish_log: 'refinish_id IN (SELECT id FROM public.textile_1_refinish WHERE outlet_id = ANY($1::uuid[]))',
};
/** Tables whose rows make an outlet "one with textile data". */
const DATA_TABLES: Table[] = ['textile_1_party', 'textile_1_design', 'textile_1_challan', 'textile_1_refinish', 'textile_1_fabric', 'textile_1_jobworker', 'textile_1_label'];

export class SourceError extends Error {}

export interface Totals {
  challanPieces: string; challanAmount: string; refinishPieces: string; deletedChallans: string; deletedRefinishes: string;
}

export interface Source {
  /** Outlets of the old database that have textile data. */
  outlets: LegacyOutlet[];
  outletIds: string[];
  tables: Record<Table, Row[]>;
  users: Row[];
  /** Users holding the textile module at the outlet. */
  moduleUsers: string[];
  /** Users who are an admin of the outlet's organisation. */
  orgAdmins: string[];
  /** Sums worked out by the old database itself, compared again after writing. */
  totals: Totals;
  /** Old data this app has no place for: not imported, only listed. */
  skipped: string[];
  problems: string[];
}

const emptyTables = () => Object.fromEntries(Object.keys(OLD_COLUMNS).map((t) => [t, [] as Row[]])) as Record<Table, Row[]>;

export async function readSource(url: string, wanted: string[]): Promise<Source> {
  const client = new Client({
    connectionString: url,
    connectionTimeoutMillis: 20_000,
    // Every value exactly as the server prints it.
    types: { getTypeParser: () => (value: string) => value },
  });
  try {
    await client.connect();
  } catch (error) {
    throw new SourceError(`Could not connect to the old database: ${(error as Error).message}`);
  }
  try {
    await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    // With row security off, a query that a policy would filter fails instead of quietly returning fewer rows.
    await client.query("SET LOCAL row_security = off; SET LOCAL timezone = 'UTC'; SET LOCAL datestyle = 'ISO, YMD'");
    return await read(client, wanted);
  } catch (error) {
    if (error instanceof SourceError) throw error;
    throw new SourceError(`Reading the old database failed: ${(error as Error).message}`);
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    await client.end().catch(() => undefined);
  }
}

async function read(client: Client, wanted: string[]): Promise<Source> {
  const query = async (text: string, values: unknown[] = []) => (await client.query(text, values)).rows as Row[];
  const problems: string[] = [];
  const out: Source = {
    outlets: [], outletIds: [], tables: emptyTables(), users: [], moduleUsers: [], orgAdmins: [], problems, skipped: [],
    totals: { challanPieces: '0', challanAmount: '0', refinishPieces: '0', deletedChallans: '0', deletedRefinishes: '0' },
  };

  // The catalogue shows every table and column, whatever this login may read.
  const catalog = await query(`
    SELECT c.relname AS name, a.attname AS col
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    WHERE c.relkind IN ('r', 'p') AND (c.relname LIKE 'textile\\_1\\_%' OR c.relname LIKE 'user\\_textile\\_1%' OR c.relname = ANY($1))`, [PLATFORM]);
  const columns = new Map<string, Set<string>>();
  for (const r of catalog) columns.set(r.name!, (columns.get(r.name!) ?? new Set()).add(r.col!));

  const needed = [...Object.keys(OLD_COLUMNS), ...PLATFORM];
  const missing = needed.filter((t) => !columns.has(t));
  if (missing.length) throw new SourceError(`The old database is missing these tables (apply all its textile SQL files first): ${missing.join(', ')}`);
  for (const t of Object.keys(OLD_COLUMNS) as Table[]) {
    const gone = columnsOf(t).filter((c) => !columns.get(t)!.has(c));
    if (gone.length) throw new SourceError(`Old table ${t} is missing columns (apply all its textile SQL files first): ${gone.join(', ')}`);
  }

  const all = [...columns.keys()];
  const access = await query(`
    SELECT t AS name, has_table_privilege(format('public.%I', t)::regclass, 'SELECT')::text AS readable,
           row_security_active(format('public.%I', t)::regclass)::text AS filtered
    FROM unnest($1::text[]) AS t`, [all]);
  const unreadable = access.filter((a) => a.readable !== 'true').map((a) => a.name);
  if (unreadable.length) throw new SourceError(`The login in LEGACY_DATABASE_URL may not read: ${unreadable.join(', ')}. Grant it SELECT.`);
  const filtered = access.filter((a) => a.filtered === 'true').map((a) => a.name);
  if (filtered.length) {
    throw new SourceError(`Row level security would hide rows of: ${filtered.join(', ')}. Use a login with BYPASSRLS (or the table owner).`);
  }

  // Only what this app's database has a place for is imported; anything else is left out and listed.
  for (const table of all.filter((t) => !PLATFORM.includes(t))) {
    if (!(table in OLD_COLUMNS)) {
      const [{ n }] = await query(`SELECT count(*) AS n FROM public."${table}"`);
      if (n !== '0') out.skipped.push(`Not imported, this app has no place for it: table ${table} (${n} rows).`);
      continue;
    }
    for (const column of [...columns.get(table)!].filter((c) => !columnsOf(table as Table).includes(c) && !LEFTOVER_COLUMNS.includes(`${table}.${c}`))) {
      const [{ n }] = await query(`SELECT count("${column.replaceAll('"', '""')}") AS n FROM public."${table}"`);
      if (n !== '0') out.skipped.push(`Not imported, this app has no place for it: ${table}.${column} (${n} values).`);
    }
  }

  const counted = DATA_TABLES.map((t) => `SELECT outlet_id FROM public.${t}`).join(' UNION ALL ');
  out.outlets = (await query(`
    SELECT x.outlet_id AS id, coalesce(o.name, x.outlet_id::text) AS name, count(*) AS rows
    FROM (${counted}) x LEFT JOIN public.outlets o ON o.id = x.outlet_id GROUP BY 1, 2 ORDER BY 2, 1`))
    .map((r) => ({ id: r.id!, name: r.name!, rows: Number(r.rows) }));
  // Never guessed: the person picks which business's data to copy.
  out.outletIds = out.outlets.filter((o) => wanted.includes(o.id)).map((o) => o.id);
  const chosen = out.outletIds;
  if (!chosen.length) return out;

  for (const table of Object.keys(OLD_COLUMNS) as Table[]) {
    const order = columnsOf(table).slice(0, table === 'textile_1_challan_label' || table === 'user_textile_1_permissions' || table === 'textile_1_number_counter' ? 2 : 1);
    out.tables[table] = await query(
      `SELECT ${columnsOf(table).map((c) => `"${c}"`).join(', ')} FROM public.${table}
       WHERE ${SCOPE[table] ?? 'outlet_id = ANY($1::uuid[])'} ORDER BY ${order.join(', ')}`, [chosen]);
  }

  out.moduleUsers = (await query("SELECT DISTINCT user_id FROM public.user_outlet_modules WHERE outlet_id = ANY($1::uuid[]) AND module::text = 'TEXTILE_1' ORDER BY 1", [chosen])).map((r) => r.user_id!);
  out.orgAdmins = (await query(`
    SELECT DISTINCT u.id FROM public.users u
    JOIN public.user_organizations m ON m.user_id = u.id
    JOIN public.outlets o ON o.organization_id = m.organization_id
    WHERE o.id = ANY($1::uuid[]) AND u.role = 'admin' ORDER BY 1`, [chosen])).map((r) => r.id!);

  const t = out.tables;
  const referenced = new Set([
    ...out.moduleUsers, ...out.orgAdmins,
    ...t.textile_1_challan.map((r) => r.created_by), ...t.textile_1_refinish.map((r) => r.created_by),
    ...t.textile_1_stage_log.map((r) => r.by_user_id), ...t.textile_1_refinish_log.map((r) => r.by_user_id),
    ...t.textile_1_job_work.map((r) => r.by_user_id),
  ].filter((v): v is string => !!v));
  out.users = await query(`
    SELECT id, name, email, mobile, password, role, is_active, created_at, updated_at FROM public.users
    WHERE id = ANY($1::uuid[]) OR role = 'super_admin' ORDER BY id`, [[...referenced]]);

  const [totals] = await query(`
    SELECT
      (SELECT coalesce(sum(i.pieces), 0) FROM public.textile_1_challan_item i JOIN public.textile_1_challan c ON c.id = i.challan_id WHERE c.outlet_id = ANY($1::uuid[])) AS "challanPieces",
      (SELECT coalesce(sum(i.pieces * i.rate), 0)::numeric(20,2) FROM public.textile_1_challan_item i JOIN public.textile_1_challan c ON c.id = i.challan_id WHERE c.outlet_id = ANY($1::uuid[])) AS "challanAmount",
      (SELECT coalesce(sum(i.pieces), 0) FROM public.textile_1_refinish_item i JOIN public.textile_1_refinish r ON r.id = i.refinish_id WHERE r.outlet_id = ANY($1::uuid[])) AS "refinishPieces",
      (SELECT count(deleted_at) FROM public.textile_1_challan WHERE outlet_id = ANY($1::uuid[])) AS "deletedChallans",
      (SELECT count(deleted_at) FROM public.textile_1_refinish WHERE outlet_id = ANY($1::uuid[])) AS "deletedRefinishes"`, [chosen]);
  out.totals = totals as unknown as Totals;
  return out;
}

// ====================================================================================================
// 3. MAP OLD ROWS TO NEW ROWS
// ====================================================================================================

/**
 * Turns the old rows into the new app's rows. Pure: no database. It only ever ADDS rows. Bad or clashing old data does not
 * stop the import: it is changed as little as the new tables need and listed for the person before they confirm. What was
 * changed is noted in the challan history or the audit log, never in a business field (address, notes, remarks, names),
 * and the old values are kept word for word in the audit log. Only what cannot be stored at all stays a problem (which
 * stops the import).
 */

export type Value = string | number | boolean | null | string[] | object;
export type NewRow = Record<string, Value>;

/** In the order they must be written (a row's parents first). */
export const TABLES = [
  'users', 'user_permissions', 'reasons', 'clients', 'designs', 'fabrics', 'job_workers', 'labels', 'challans',
  'challan_items', 'challan_labels', 'job_orders', 'job_order_items', 'movements', 'refinishes', 'refinish_items',
  'refinish_movements', 'audit_log',
] as const;
export type NewTable = (typeof TABLES)[number];

export const SEQUENCES = { design: 'design_no_seq', challan: 'challan_no_seq', refinish: 'refinish_no_seq', fromrf: 'from_refinish_no_seq', job: 'job_order_no_seq' } as const;
export type Kind = keyof typeof SEQUENCES;

/** What is already in the new database (none of it is ever changed). */
export interface Target {
  importerId: string;
  rows: Record<'users' | 'clients' | 'designs' | 'fabrics' | 'job_workers' | 'labels' | 'challans' | 'refinishes' | 'reasons' | 'job_orders', NewRow[]>;
  /** Ids already used, per table. */
  ids: Partial<Record<NewTable, Set<string>>>;
  settings: { numberPrefix: string; jobWorkDueDays: number } | null;
  /** The number each sequence would give next. */
  next: Record<Kind, number>;
}

export interface Plan {
  rows: Record<NewTable, NewRow[]>;
  problems: string[];
  adjustments: string[];
  notices: string[];
  newUsers: LegacyReport['newUsers'];
  counts: LegacyReport['counts'];
  /** The next number each sequence must give after the import. */
  next: Record<Kind, number>;
  /** Old challan line -> the step it must show in the new app. */
  itemSteps: { id: string; step: number }[];
  /** Rows the old data does not have: hidden (deleted) stand-ins for a missing challan or line, left out of the totals. */
  standIns: string[];
  /** Pieces of old refinish lines that are only kept in the audit log. */
  archivedPieces: number;
}

const STEPS = 10;
const STATUSES = ['received', 'completed', 'delivered'];
/** Main step -> the step that sends a job and the step that receives it. */
const JOB_STEPS: Record<string, [number, number]> = { machine: [4, 5], stitch: [6, 7], value_add: [8, 9] };
/** Old label colours that look exactly the same in the new app (old "black" is the new "grey"). */
const COLORS: Record<string, string> = { blue: 'blue', green: 'green', yellow: 'yellow', orange: 'orange', red: 'red', purple: 'purple', pink: 'pink', black: 'grey' };
/** Old colours the new app does not have, and the nearest one it does. */
const NEAREST: Record<string, string> = { sky: 'blue', lime: 'green' };
const NO_REASON = 'Not recorded in old app';
const MOBILE = /^[6-9][0-9]{9}$/;
const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const yes = (v: string | null) => v === 't';
/** A PostgreSQL array of plain words, e.g. {machine,stitch}. */
const words = (v: string | null) => (v ?? '{}').slice(1, -1).split(',').filter(Boolean);
const tooLong = (v: string | null, max: number) => v !== null && [...v].length > max;
const clip = (v: string, max: number) => [...v].slice(0, max).join('');
const usableMobile = (v: string) => /^[+]?[0-9]{10,14}$/.test(v);
/** A phone number as the new app wants it: no spaces or dashes, no country code or leading 0. */
const tenDigits = (v: string | null) => (v ?? '').replace(/[\s()-]/g, '').replace(/^(\+91|91(?=[0-9]{10}$)|0(?=[0-9]{10}$))/, '');
/** `value`, or the first "value (2)", "value (3)" ... that neither a stored row nor another old row holds. */
function freeName(value: string, max: number, used: Set<string>, reserved: Set<string>, norm: (v: string) => string) {
  if (!used.has(norm(value))) return value;
  for (let n = 2; ; n++) {
    const suffix = ` (${n})`;
    const next = clip(value, max - suffix.length).trimEnd() + suffix;
    if (!used.has(norm(next)) && !reserved.has(norm(next))) return next;
  }
}
const lower = (v: unknown) => String(v ?? '').toLowerCase();
/** PostgreSQL's UTC text ("2026-10-02 10:00:00.123456+00") sorts in time order once the offset is gone. */
const when = (v: string) => {
  const [main, fraction = ''] = v.replace(/\+00$/, '').split('.');
  return `${main}.${fraction.padEnd(6, '0')}`;
};
const byTime = (a: Row, b: Row) => when(a.created_at!).localeCompare(when(b.created_at!)) || a.id!.localeCompare(b.id!);
const istDay = (v: string) => new Date(Date.parse(v.replace(' ', 'T').replace(/\+00$/, 'Z')) + 5.5 * 3600_000).toISOString().slice(0, 10);
const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const group = <T,>(list: T[], key: (x: T) => string) => {
  const out = new Map<string, T[]>();
  for (const x of list) {
    const k = key(x);
    const bucket = out.get(k);
    if (bucket) bucket.push(x); else out.set(k, [x]);
  }
  return out;
};

export function buildPlan(source: Source, target: Target): Plan {
  const old = source.tables;
  const rows = Object.fromEntries(TABLES.map((t) => [t, [] as NewRow[]])) as Plan['rows'];
  const problems = [...source.problems];
  const adjustments: string[] = [];
  const notices: string[] = [...source.skipped];
  const newUsers: Plan['newUsers'] = [];
  const itemSteps: Plan['itemSteps'] = [];
  const standIns: string[] = [];
  let archivedPieces = 0;
  const me = target.importerId;
  const note = (n: number, text: string) => { if (n > 0) notices.push(`${n} ${text}`); };

  /** Old history that has no place of its own in the new app is kept, word for word, in the audit log. */
  const kept = new Set<Row>();
  const keep = (table: string, row: Row, entityId: string | null) => {
    if (kept.has(row)) return;
    kept.add(row);
    rows.audit_log.push({ user_id: me, action: 'legacy_row', entity: table.slice(0, 40), entity_id: entityId, before: row, after: null, created_at: 'now' });
  };
  /** Something that cannot come over as it was: told to the person, and the old row kept as it was. */
  const adjust = (what: string, change: string, table?: string, row?: Row, entityId?: string | null) => {
    adjustments.push(`${what}: ${change}`);
    if (table && row) keep(table, row, entityId === undefined ? row.id : entityId);
  };
  /** What was changed about a record, in its audit log. */
  const auditNote = (entity: NewTable, entityId: string, text: string) => {
    rows.audit_log.push({ user_id: me, action: 'legacy_note', entity, entity_id: entityId, before: null, after: { note: `Imported from the old app: ${text}` }, created_at: 'now' });
  };
  /** A line in the challan's own history, which everyone who may see the challan can read. */
  const challanNote = (challanId: string, text: string) => {
    rows.audit_log.push({
      user_id: me, action: 'edit_remark', entity: 'challans', entity_id: challanId, before: null,
      after: { stepNo: 0, note: `Imported from the old app: ${text}`, designId: null, itemIds: [] }, created_at: 'now',
    });
  };
  const taken = (table: NewTable, id: string, what: string) => {
    if (target.ids[table]?.has(id)) problems.push(`${what}: its id ${id} is already used in the new database (${table}).`);
  };

  // ---- users -------------------------------------------------------------------------------------------
  const live = (table: keyof Target['rows']) => target.rows[table].filter((r) => r.deleted_at === null);
  const existingUsers = live('users');
  const userId = new Map<string, string>();
  const access = new Set([...source.moduleUsers, ...source.orgAdmins]);
  const emails = new Map<string, string>(existingUsers.filter((x) => x.email).map((x) => [lower(x.email), `"${x.name}" in the new app`]));
  const mobiles = new Map<string, string>(existingUsers.filter((x) => x.mobile).map((x) => [String(x.mobile), `"${x.name}" in the new app`]));
  const standInLogins = new Set(emails.keys());
  let inactiveHistory = 0;
  let utcTimes = 0;
  const works = (u: Row) => (yes(u.is_active) && (access.has(u.id!) || u.role === 'super_admin') ? 0 : 1);
  // A login two old accounts share stays with the one that can sign in, then with the older one.
  const userList = source.users.slice().sort((a, b) => works(a) - works(b) || when(a.created_at!).localeCompare(when(b.created_at!)) || a.id!.localeCompare(b.id!));
  for (const u of userList) {
    const id = u.id!;
    const label = `User "${u.name}" (${u.email || u.mobile || id})`;
    const oldEmail = u.email || null;
    const oldMobile = u.mobile || null;
    const byEmail = oldEmail ? existingUsers.find((x) => lower(x.email) === lower(oldEmail)) : undefined;
    const byMobile = oldMobile ? existingUsers.find((x) => x.mobile === oldMobile) : undefined;
    const sameSuper = [byEmail, byMobile].find((x) => x?.role === 'super_admin');
    // The super admin's own old account: history points at the existing account, which stays as it is.
    if (sameSuper && (byEmail?.role === 'super_admin' || u.role === 'super_admin')
      && (!byEmail || byEmail.id === sameSuper.id) && (!byMobile || byMobile.id === sameSuper.id)) {
      userId.set(id, sameSuper.id as string);
      notices.push(`${label} is the super admin already here (same ${byEmail ? 'email' : 'mobile'}); the old history is recorded under the existing account, which is not changed.`);
      continue;
    }
    taken('users', id, label);
    userId.set(id, id);
    // No password here: the hash is copied to the account itself and nowhere else.
    const saved: Row = { id, name: u.name, email: u.email, mobile: u.mobile };
    const change = (text: string) => {
      adjust(label, text, 'users', saved);
      auditNote('users', id, text);
    };

    let email = oldEmail;
    let mobile = oldMobile;
    if (email && tooLong(email, 150)) { email = null; change('the email is longer than 150 characters, so it is left out.'); }
    if (mobile && !usableMobile(mobile)) {
      const fixed = tenDigits(mobile);
      mobile = usableMobile(fixed) ? fixed : null;
      change(mobile ? `mobile "${u.mobile}" is stored as ${mobile}.` : `mobile "${u.mobile}" is not a valid number, so it is left empty. Type the right one in Users and rights.`);
    }
    if (email && emails.has(lower(email))) {
      change(`the email is already used by ${emails.get(lower(email))}, so it is left out.`);
      email = null;
    }
    if (mobile && mobiles.has(mobile)) {
      change(`the mobile number ${mobile} is already used by ${mobiles.get(mobile)}, so it is left out.`);
      mobile = null;
    }
    let noLogin = false;
    if (!email && !mobile) {
      noLogin = true;
      // The table needs a login: a stand-in on a domain that can never exist, and the account is switched off.
      for (let n = 1; !email || standInLogins.has(email); n++) email = `no-login-${id.slice(0, 8)}${n > 1 ? `-${n}` : ''}@old-app.invalid`;
      standInLogins.add(email);
      change(`no email or mobile of its own is left, so it is added switched off with the stand-in email ${email}. Type a real email and mobile in Users and rights, then switch it on.`);
    }
    if (email) emails.set(lower(email), label);
    if (mobile) mobiles.set(mobile, label);
    let name = u.name ?? '';
    if (tooLong(name, 100)) { name = clip(name, 100); change('the name is longer than 100 characters and is shortened.'); }

    const hashed = /^\$2[aby]\$\d{2}\$.{53}$/.test(u.password ?? '');
    const hasAccess = access.has(id) || u.role === 'super_admin';
    const role = u.role === 'super_admin' || source.orgAdmins.includes(id) ? 'admin' : 'user';
    const isActive = hasAccess && yes(u.is_active) && !noLogin;
    if (!hasAccess) inactiveHistory++;
    utcTimes++;
    rows.users.push({
      id, name, email, mobile,
      // The old app's own hash, so the person signs in with the same password.
      password: hashed ? u.password : randomBytes(24).toString('base64url'),
      role, is_base_admin: false, prompt_password_change: !hashed, is_active: isActive,
      created_at: `${u.created_at}+00`, updated_at: `${u.updated_at}+00`, deleted_at: null, deleted_by: null,
    });
    if (!hashed) newUsers.push({ name: u.name!, login: email ?? mobile ?? '', role, isActive });
  }
  note(inactiveHistory, 'old user(s) appear only in history (no textile access now): added switched off, with no rights.');
  note(utcTimes, 'user account date(s) had no time zone in the old database and are read as UTC.');
  const unknownUsers = new Map<string, Row>();
  const who = (id: string | null, what: string): string => {
    if (!id) return me;
    const mapped = userId.get(id);
    if (mapped) return mapped;
    const unknown = unknownUsers.get(id) ?? { id };
    unknownUsers.set(id, unknown);
    adjust(what, `done by user ${id}, who is not in the old users table: recorded under you.`, 'users', unknown, null);
    return me;
  };

  // ---- rights ------------------------------------------------------------------------------------------
  const rights = PERMISSION_GRID.flatMap((g) => g.rights);
  let viewOnly = 0;
  /** A person with rights at several outlets gets each right once. */
  const given = new Set<string>();
  notices.push('The unused "edit step" columns of the old rights table are not imported: the old app never used them.');
  for (const p of old.user_textile_1_permissions) {
    const row = rows.users.find((u) => u.id === p.user_id);
    if (!row || row.role !== 'user' || !source.moduleUsers.includes(p.user_id!)) continue;
    const flags: Record<string, boolean> = {};
    for (const [column, value] of Object.entries(p)) if (column.startsWith('can_')) flags[column] = yes(value);
    // The separate Raw Check boxes of the old app count as Raw Receive, as the old app itself did.
    for (const a of ['view', 'add', 'reverse']) if (flags[`can_${a}_raw_check`]) flags[`can_${a}_raw_receive`] = true;
    const effective = normalizePerms(flags);
    if (['raw_receive', 'machine', 'stitch', 'value_add', 'delivery'].some((g) => effective[`can_view_${g}` as keyof typeof effective] && !effective[`can_add_${g}` as keyof typeof effective])) viewOnly++;
    const granted = rights.filter((r) => effective[r.key]).map((r) => r.permission);
    for (const permission of normalizePermissions(granted)) {
      if (given.has(`${p.user_id}:${permission}`)) continue;
      given.add(`${p.user_id}:${permission}`);
      rows.user_permissions.push({ user_id: p.user_id, permission, deleted_at: null, deleted_by: null });
    }
  }
  note(viewOnly, 'user(s) had "view only" on a step. The new app has no such box: they keep challan view, without that step\'s own tab.');

  // ---- names, reasons, numbers that may already exist --------------------------------------------------
  const alive = { deleted_at: null, deleted_by: null };
  type MasterTable = 'clients' | 'designs' | 'fabrics' | 'job_workers' | 'labels';
  /** One old record on its way in, and what had to be changed about it. */
  interface Entry { row: NewRow; old: Row; label: string; changes: string[] }
  /** A value only one live record may hold. `change` gives the row another one and says what it did. */
  interface Unique { key: (r: NewRow) => string; change: (entry: Entry, used: Set<string>, reserved: Set<string>) => string }

  const suffixed = (column: string, what: string, max: number, key: (r: NewRow) => string = (r) => lower(r[column])): Unique => ({
    key,
    change: ({ row }, used, reserved) => {
      const before = row[column] as string;
      const norm = (v: string) => key({ ...row, [column]: v });
      row[column] = freeName(before, max, used, reserved, norm);
      return `another record already has the ${what} "${before}", so this one is stored as "${row[column]}".`;
    },
  });
  /**
   * A mobile is required and only one live record may hold it. When the old one cannot be used, the record gets a number
   * that is plainly a stand-in (60000000..), and says so.
   */
  const standInMobiles = (table: 'clients' | 'job_workers', listed: (string | null)[]) => {
    const used = new Set([...live(table).map((r) => String(r.mobile)), ...listed.map(tenDigits)]);
    let n = 0;
    return () => {
      let mobile = '';
      do mobile = `60000000${String(++n).padStart(2, '0')}`; while (used.has(mobile));
      used.add(mobile);
      return mobile;
    };
  };
  const uniqueMobile = (next: () => string): Unique => ({
    key: (r) => String(r.mobile),
    change: ({ row }) => {
      const before = row.mobile;
      row.mobile = next();
      return `another record already has the mobile ${before}, so this one gets the stand-in ${row.mobile}. Type the right number.`;
    },
  });
  const shorten = (entry: Entry, column: string, what: string, max: number) => {
    const value = entry.row[column] as string | null;
    if (!tooLong(value, max)) return;
    entry.row[column] = clip(value!, max).trimEnd();
    entry.changes.push(`the ${what} is longer than ${max} characters and is shortened.`);
  };

  /**
   * A master record the new database already holds with exactly the same content is used as it is (one old record each).
   * The same name or number with anything different stays a record of its own, under a value nobody else has: the first
   * old record keeps the old one. Returns old id -> id to use.
   */
  function masters(table: MasterTable, oldTable: string, list: Entry[], uniques: Unique[], same: string[]) {
    const ids = new Map<string, string>();
    const reused = new Set<NewRow>();
    const report = (entry: Entry, id: string) => {
      for (const change of entry.changes) {
        adjust(entry.label, change, oldTable, entry.old);
        auditNote(table, id, change);
      }
    };
    list.sort((a, b) => when(a.old.created_at!).localeCompare(when(b.old.created_at!)) || a.old.id!.localeCompare(b.old.id!));
    const rest = list.filter((entry) => {
      const hits = live(table).filter((e) => uniques.some(({ key }) => key(e) === key(entry.row)));
      const [hit] = hits;
      if (hits.length !== 1 || reused.has(hit) || !same.every((c) => JSON.stringify(hit[c]) === JSON.stringify(entry.row[c]))) return true;
      reused.add(hit);
      ids.set(entry.row.id as string, hit.id as string);
      notices.push(`${entry.label} already exists in the new app with the same details: the old records use the existing one (not changed, no second copy).`);
      report(entry, hit.id as string);
      return false;
    });
    const used = uniques.map(({ key }) => new Set(live(table).map(key)));
    const reserved = uniques.map(({ key }) => new Set(list.map((e) => key(e.row))));
    for (const entry of rest) {
      uniques.forEach(({ key, change }, i) => {
        if (used[i].has(key(entry.row))) entry.changes.push(change(entry, used[i], reserved[i]));
      });
      uniques.forEach(({ key }, i) => used[i].add(key(entry.row)));
      taken(table, entry.row.id as string, entry.label);
      ids.set(entry.row.id as string, entry.row.id as string);
      report(entry, entry.row.id as string);
      rows[table].push(entry.row);
    }
    return ids;
  }

  const clientMobile = standInMobiles('clients', old.textile_1_party.map((p) => p.mobile));
  const clientList = old.textile_1_party.map((p): Entry => {
    const changes: string[] = [];
    let mobile = p.mobile ?? '';
    if (!MOBILE.test(mobile)) {
      const fixed = tenDigits(p.mobile);
      mobile = MOBILE.test(fixed) ? fixed : clientMobile();
      changes.push(MOBILE.test(fixed)
        ? `mobile "${p.mobile}" is stored as ${mobile}.`
        : `mobile "${p.mobile ?? ''}" is not a valid 10 digit mobile; ${mobile} is a stand-in, type the real number.`);
    }
    let gstin = p.gst;
    if (gstin !== null && !GSTIN.test(gstin)) {
      const fixed = gstin.replace(/\s/g, '').toUpperCase();
      gstin = GSTIN.test(fixed) ? fixed : null;
      changes.push(gstin ? `GST number "${p.gst}" is stored as ${gstin}.` : `GST number "${p.gst}" is not valid, so it is left empty.`);
    }
    const entry: Entry = {
      row: { id: p.id, name: p.name, mobile, address: p.address, gstin, is_active: yes(p.is_active), created_by: me, created_at: p.created_at, updated_at: p.updated_at, ...alive },
      old: p, label: `Client "${p.name}"`, changes,
    };
    shorten(entry, 'name', 'name', 150);
    return entry;
  });
  const clientId = masters('clients', 'textile_1_party', clientList, [suffixed('name', 'name', 150), uniqueMobile(clientMobile)], ['name', 'mobile', 'address', 'gstin', 'is_active']);

  const designList = old.textile_1_design.map((d): Entry => {
    const entry: Entry = {
      row: {
        id: d.id, design_no: d.design_no, is_custom: yes(d.is_custom), photo_key: d.photo_key || null, thumb_key: d.thumb_key || null,
        is_active: yes(d.is_active), created_by: me, created_at: d.created_at, updated_at: d.updated_at, ...alive,
      },
      old: d, label: `Design "${d.design_no}"`, changes: [],
    };
    shorten(entry, 'design_no', 'number', 40);
    return entry;
  });
  const designId = masters('designs', 'textile_1_design', designList, [suffixed('design_no', 'number', 40)], ['design_no', 'is_custom', 'photo_key', 'thumb_key', 'is_active']);
  note(old.textile_1_party.length + old.textile_1_design.length, 'client(s) and design(s): the old app did not record who added them, so "added by" is you.');

  const fabricList = old.textile_1_fabric.map((f): Entry => {
    const entry: Entry = { row: { id: f.id, name: f.name, is_active: yes(f.is_active), created_at: f.created_at, updated_at: f.updated_at, ...alive }, old: f, label: `Fabric "${f.name}"`, changes: [] };
    shorten(entry, 'name', 'name', 80);
    return entry;
  });
  const fabricId = masters('fabrics', 'textile_1_fabric', fabricList, [suffixed('name', 'name', 80)], ['name', 'is_active']);

  const workerMobile = standInMobiles('job_workers', old.textile_1_jobworker.map((w) => w.mobile));
  const workerList = old.textile_1_jobworker.map((w): Entry => {
    const changes: string[] = [];
    let departments = words(w.types).filter((d) => d in JOB_STEPS);
    let active = yes(w.is_active);
    if (!departments.length || departments.length !== words(w.types).length) {
      if (!departments.length) {
        departments = [...new Set(old.textile_1_job_work.filter((j) => j.jobworker_id === w.id && j.grp! in JOB_STEPS).map((j) => j.grp!))];
        if (!departments.length) { departments = Object.keys(JOB_STEPS); active = false; }
      }
      changes.push(`work type ${w.types ?? '(none)'} is not one the new app knows; stored as ${departments.join(', ')}${active ? '' : ' and switched off'}. Check the types.`);
    }
    let mobile = w.mobile ?? '';
    if (!MOBILE.test(mobile)) {
      const fixed = tenDigits(w.mobile);
      const standIn = !MOBILE.test(fixed);
      mobile = standIn ? workerMobile() : fixed;
      changes.push(standIn ? `mobile "${w.mobile ?? ''}" is not valid; ${mobile} is a stand-in, type the real number.` : `mobile "${w.mobile}" is stored as ${mobile}.`);
    }
    const entry: Entry = {
      row: { id: w.id, name: w.name, firm_name: w.firm_name, mobile, departments, is_active: active, created_at: w.created_at, updated_at: w.updated_at, ...alive },
      old: w, label: `Job worker "${w.name}" (${w.firm_name})`, changes,
    };
    shorten(entry, 'name', 'name', 100);
    shorten(entry, 'firm_name', 'firm name', 150);
    return entry;
  });
  // The app allows one live person per name and firm, so a second one could not be edited.
  const workerKey = (r: NewRow) => `${lower(r.name)}|${lower(r.firm_name)}`;
  const workerId = masters('job_workers', 'textile_1_jobworker', workerList, [uniqueMobile(workerMobile), suffixed('name', 'name and firm', 100, workerKey)],
    ['name', 'firm_name', 'mobile', 'departments', 'is_active']);

  const labelList = old.textile_1_label.map((l): Entry => {
    const exact = COLORS[l.color ?? ''];
    const color = exact ?? NEAREST[l.color ?? ''] ?? 'grey';
    const entry: Entry = {
      row: { id: l.id, name: l.name, color, created_at: l.created_at, ...alive }, old: l, label: `Label "${l.name}"`,
      changes: exact ? [] : [`colour "${l.color}" does not exist in the new app, so it becomes ${color}.`],
    };
    shorten(entry, 'name', 'name', 40);
    return entry;
  });
  const labelId = masters('labels', 'textile_1_label', labelList, [suffixed('name', 'name', 40)], ['name', 'color']);

  /** The stored row for some words. A refinish shows the row's own text, so different capitals get their own (hidden) row. */
  const reasonRows = new Map<string, { id: string; label: string }[]>();
  for (const r of live('reasons')) {
    const k = `${r.kind}:${lower(r.label)}`;
    reasonRows.set(k, [...(reasonRows.get(k) ?? []), { id: r.id as string, label: r.label as string }]);
  }
  const reasonId = (kind: 'undo' | 'refinish', text: string) => {
    const label = clip(text, 80);
    const k = `${kind}:${lower(label)}`;
    const known = reasonRows.get(k) ?? [];
    // Undo keeps the full words on the step itself, so any capitals will do.
    const hit = kind === 'undo' ? known[0] : known.find((r) => r.label === label);
    if (hit) return hit.id;
    const id = randomUUID();
    rows.reasons.push({ id, kind, label, is_active: true, created_at: 'now', deleted_at: known.length ? 'now' : null, deleted_by: known.length ? me : null });
    reasonRows.set(k, [...known, { id, label }]);
    return id;
  };

  // ---- records the old data points at but does not have ------------------------------------------------
  const usedNames = (table: MasterTable, column: string, list: Entry[]) => new Set([...live(table).map((r) => lower(r[column])), ...list.map((e) => lower(e.row[column]))]);
  const standIn = (table: 'clients' | 'designs' | 'job_workers', column: string, list: Entry[], name: string, max: number, make: (id: string, name: string) => NewRow) => {
    const names = usedNames(table, column, list);
    const made = new Map<string, string>();
    return (oldId: string) => {
      let id = made.get(oldId);
      if (id) return id;
      id = randomUUID();
      made.set(oldId, id);
      const free = freeName(name, max, names, new Set(), lower);
      names.add(lower(free));
      rows[table].push(make(id, free));
      auditNote(table, id, `stands in for a record (${oldId}) that is not in the selected outlet. Type the right details.`);
      return id;
    };
  };
  const now = new Date().toISOString();
  const stamps = { created_at: now, updated_at: now, ...alive };
  const missingClient = standIn('clients', 'name', clientList, 'Unknown client (old app)', 150, (id, name) => ({
    id, name, mobile: clientMobile(), address: null,
    gstin: null, is_active: true, created_by: me, ...stamps,
  }));
  const missingDesign = standIn('designs', 'design_no', designList, 'Unknown design (old app)', 40, (id, name) => ({
    id, design_no: name, is_custom: true, photo_key: null, thumb_key: null, is_active: true, created_by: me, ...stamps,
  }));
  const missingWorker = standIn('job_workers', 'name', workerList, 'Unknown job worker (old app)', 100, (id, name) => ({
    id, name, firm_name: 'Unknown', mobile: workerMobile(), departments: Object.keys(JOB_STEPS), is_active: false, ...stamps,
  }));
  const clientFor = (oldId: string | null, what: string) => {
    const found = clientId.get(oldId!);
    if (found) return found;
    const id = missingClient(oldId ?? '');
    adjust(what, `its client (${oldId}) is not in the selected outlet: put under a stand-in client "Unknown client (old app)".`);
    return id;
  };
  const designFor = (oldId: string | null, what: string) => {
    const found = designId.get(oldId!);
    if (found) return found;
    const id = missingDesign(oldId ?? '');
    adjust(what, `a design (${oldId}) is not in the selected outlet: put under a stand-in "Unknown design (old app)".`);
    return id;
  };

  // ---- numbers -----------------------------------------------------------------------------------------
  /**
   * Challan and refinish numbers: only live records hold one. The first (oldest) keeps the old number, later ones and
   * ones the new app already uses get " (2)". Returns old id -> number to store.
   */
  const numbers = (table: 'challans' | 'refinishes', column: 'challan_no' | 'refinish_no', what: string, list: Row[]) => {
    const exact = (v: string) => v;
    const used = new Set(live(table).map((r) => r[column] as string));
    const reserved = new Set(list.filter((r) => !r.deleted_at).map((r) => clip(r[column]!, 40)));
    const out = new Map<string, { no: string; changes: string[] }>();
    for (const r of list.slice().sort(byTime)) {
      const changes: string[] = [];
      let no = r[column]!;
      if (tooLong(no, 40)) { no = clip(no, 40).trimEnd(); changes.push(`the number "${r[column]}" is longer than 40 characters; stored as "${no}".`); }
      if (!r.deleted_at) {
        const free = freeName(no, 40, used, reserved, exact);
        if (free !== no) changes.push(`another ${what} already has the number "${no}", so this one is stored as "${free}".`);
        no = free;
        used.add(no);
      }
      out.set(r.id!, { no, changes });
    }
    return out;
  };

  // ---- history -----------------------------------------------------------------------------------------
  /**
   * Replays one line's old history as single steps and makes it end at `goal`, the step the old app stored. A line that does
   * not connect is bridged or passed over; steps still standing above the goal are taken out again (never invented as undos).
   */
  interface Line { log: Row; forward: boolean; from: number; to: number }
  function replay(lines: Line[], goal: number, top: number, add: (from: number, to: number, line: Line | undefined, exact: boolean, undone?: NewRow) => NewRow, out: NewRow[]) {
    let at = 0;
    let broken = false;
    let filled = false;
    const stack: NewRow[] = [];
    for (const line of lines) {
      const { from, to, forward } = line;
      if (from !== at) broken = true;
      if (to < 0 || to > top || (forward ? to <= at : to >= at)) { broken = true; continue; }
      if (Math.abs(to - at) > 1) filled = true;
      const single = Math.abs(to - from) === 1 && from === at;
      while (at !== to) {
        const next = at + (forward ? 1 : -1);
        const move = add(at, next, line, single, forward ? undefined : stack.pop()!);
        if (forward) stack.push(move);
        out.push(move);
        at = next;
      }
    }
    if (at !== goal) broken = true;
    // Taking a standing move out leaves nothing pointing at it: an undo only points at a move that was popped.
    const surplus = new Set(stack.splice(goal));
    for (let i = out.length - 1; surplus.size && i >= 0; i--) if (surplus.delete(out[i])) out.splice(i, 1);
    at = Math.min(at, goal);
    while (at !== goal) {
      // The person and time of the old line that last reached this step, else of the last old line.
      const line = lines.findLast((l) => l.forward && l.to === at + 1) ?? lines.at(-1);
      const move = add(at, at + 1, line, false);
      stack.push(move);
      out.push(move);
      at++;
    }
    return { broken, filled, stack };
  }
  /** Never earlier than the line before it, so the history reads in order. */
  const notBefore = (at: string, earlier: string) => (earlier && when(at) < when(earlier) ? earlier : at);

  // ---- challans ----------------------------------------------------------------------------------------
  const challanById = new Map(old.textile_1_challan.map((c) => [c.id!, c]));
  const itemsOf = group(old.textile_1_challan_item, (i) => i.challan_id!);
  const logsOf = group(old.textile_1_stage_log, (l) => l.challan_id!);
  const challanNumbers = numbers('challans', 'challan_no', 'challan', old.textile_1_challan);
  /** challan:design -> old item, and its forward moves still standing (step -> new row). */
  const itemAt = new Map<string, { row: Row; standing: Map<number, NewRow> }>();
  const usedLogs = new Set<string>();
  let filled = 0;

  const stepIds = new Set<string>();
  const freshId = (wanted: string) => {
    if (stepIds.has(wanted)) return randomUUID();
    stepIds.add(wanted);
    return wanted;
  };
  const clamp = (step: number) => Math.min(Math.max(step || 0, 0), STEPS);

  for (const c of old.textile_1_challan) {
    const number = challanNumbers.get(c.id!)!;
    const label = `Challan "${c.challan_no}"${c.deleted_at ? ' (deleted)' : ''}`;
    taken('challans', c.id!, label);
    const changed = (text: string, table = 'textile_1_challan', row: Row = c) => {
      adjust(label, text, table, row, c.id);
      challanNote(c.id!, text);
    };
    for (const text of number.changes) changed(text);
    const client = clientFor(c.party_id, label);
    if (!clientId.has(c.party_id!)) challanNote(c.id!, 'its client was not found; it is under a stand-in client.');

    const items = itemsOf.get(c.id!) ?? [];
    const logs = (logsOf.get(c.id!) ?? []).slice().sort(byTime);
    let completedAt = '';
    let brokenHistory = false;
    const stored = new Map(items.map((i) => [i.id!, Number(i.steps_done ?? c.steps_done)]));
    for (const i of items) {
      const design = designFor(i.design_id, label);
      if (!designId.has(i.design_id!)) challanNote(c.id!, 'one of its designs was not found; it shows as a stand-in design.');
      if (i.fabric_id && !fabricId.has(i.fabric_id)) changed('a design line points at a fabric that is not in the selected outlet, so no fabric is set.', 'textile_1_challan_item', i);
      taken('challan_items', i.id!, `${label} line`);
      const goal = clamp(stored.get(i.id!)!);
      if (goal !== stored.get(i.id!)) changed(`a design is stored at step ${stored.get(i.id!)}; the new app has steps 0 to ${STEPS}, so it is at step ${goal}.`, 'textile_1_challan_item', i);
      const own = logs.filter((l) => l.action !== 'edit' && (l.design_id === null || l.design_id === i.design_id));
      let previous = '';
      const lines = own.map((log): Line => {
        usedLogs.add(log.id!);
        return { log, forward: log.action === 'forward', from: Number(log.from_step), to: Number(log.to_step) };
      });
      const moves: NewRow[] = [];
      const result = replay(lines, goal, STEPS, (from, to, line, exact, undone) => {
        const log = line?.log;
        const at = notBefore(log?.created_at ?? c.created_at!, previous);
        previous = at;
        const reached = !!log && to === line.to;
        const move: NewRow = {
          id: exact && log?.design_id !== null ? freshId(log!.id!) : randomUUID(), challan_item_id: i.id, kind: undone ? 'undo' : 'forward', from_step: from, to_step: to,
          pieces: Number(i.pieces), loss_type: null, job_order_item_id: null, reason_id: null, note: null, reverses_id: null,
          request_id: reached && line.forward !== !!undone ? log.id! : randomUUID(), by_user_id: who(log?.by_user_id ?? c.created_by, label), created_at: at,
        };
        if (undone) {
          const reason = log!.reason || NO_REASON;
          if (!log!.reason) adjust(label, `an undo had no reason (${log!.created_at}): stored as "${NO_REASON}".`);
          move.reverses_id = undone.id as string;
          move.reason_id = reasonId('undo', reason);
          move.note = reason;
        } else if (reached && line.forward) {
          move.note = log.reason;
        }
        return move;
      }, moves);
      // One line can stand for several designs; the request key is per line, so this stays unique.
      const requests = new Set<unknown>();
      for (const move of moves) {
        if (requests.has(move.request_id)) move.request_id = randomUUID();
        requests.add(move.request_id);
        rows.movements.push(move);
      }
      if (result.filled) filled++;
      if (result.broken) brokenHistory = true;
      const standing = new Map(result.stack.map((m) => [m.to_step as number, m]));
      itemAt.set(`${c.id}:${i.design_id}`, { row: i, standing });
      itemSteps.push({ id: i.id!, step: goal });
      const last = standing.get(STEPS);
      if (last && when(last.created_at as string) > when(completedAt || '0')) completedAt = last.created_at as string;
      rows.challan_items.push({
        id: i.id, challan_id: c.id, design_id: design, fabric_id: i.fabric_id ? fabricId.get(i.fabric_id) ?? null : null,
        pieces: Number(i.pieces), rate: i.rate, position: 0, deleted_at: null, deleted_by: null,
      });
    }
    if (brokenHistory) {
      for (const log of logs) keep('textile_1_stage_log', log, c.id);
      changed('the old step history did not add up. The designs are at the step the old app stored; every old history line is kept in the audit log.');
    }
    const slowest = items.length ? Math.min(...items.map((i) => clamp(stored.get(i.id!)!))) : 0;
    if (items.length && slowest !== Number(c.steps_done)) changed(`it was stored at step ${c.steps_done} but its slowest design is at step ${slowest}: the designs are followed.`);
    rows.challans.push({
      id: c.id, challan_no: number.no, client_id: client, challan_date: c.challan_date, notes: c.notes,
      status: 'active', status_reason_id: null, completed_at: items.length && slowest === STEPS ? completedAt || null : null,
      version: 1, request_id: c.id, created_by: who(c.created_by, label), created_at: c.created_at, updated_at: c.updated_at,
      deleted_at: c.deleted_at, deleted_by: null,
    });

    // Edits and remark changes are what the new app keeps in its audit log, and shows in the challan history.
    for (const log of logs.filter((l) => l.action === 'edit')) {
      const remark = !!log.reason?.startsWith('Remark:');
      const lines = items.filter((i) => log.design_id === null || i.design_id === log.design_id);
      usedLogs.add(log.id!);
      rows.audit_log.push({
        user_id: who(log.by_user_id, label), action: remark ? 'edit_remark' : 'edit', entity: 'challans', entity_id: c.id, before: null,
        after: { stepNo: Number(log.from_step), note: log.reason ?? '', designId: log.design_id ? designId.get(log.design_id) ?? log.design_id : null, itemIds: lines.map((i) => i.id) },
        created_at: log.created_at,
      });
    }
  }
  note(filled, 'design line(s) had a jump over a step in the old history. The new app records every step, so the in-between one gets the same time and person.');
  const orphanSteps = old.textile_1_stage_log.filter((l) => !usedLogs.has(l.id!));
  for (const l of orphanSteps) keep('textile_1_stage_log', l, l.challan_id);
  note(orphanSteps.length, 'old history line(s) are about designs that are no longer on their challan: kept word for word in the audit log, not shown on screen.');

  const placed = new Set<string>();
  for (const l of old.textile_1_challan_label) {
    const label = labelId.get(l.label_id!);
    if (!label || placed.has(`${l.challan_id}|${label}`)) {
      const what = `Challan "${challanById.get(l.challan_id!)?.challan_no ?? l.challan_id}"`;
      const text = 'one of its labels is not in the selected outlet, so it is not put on the challan.';
      adjust(what, text, 'textile_1_challan_label', l, l.challan_id);
      challanNote(l.challan_id!, text);
      continue;
    }
    placed.add(`${l.challan_id}|${label}`);
    rows.challan_labels.push({ challan_id: l.challan_id, label_id: label, position: Number(l.position), deleted_at: null, deleted_by: null });
  }

  // ---- job work ----------------------------------------------------------------------------------------
  const prefix = target.settings?.numberPrefix ?? String(appSettings.numberPrefix.default);
  const dueDays = target.settings?.jobWorkDueDays ?? 7;
  const jobNumbers = new Set(target.rows.job_orders.map((o) => o.job_no));
  let jobNext = target.next.job;
  const orders = group(old.textile_1_job_work.slice().sort((a, b) => when(a.sent_at!).localeCompare(when(b.sent_at!)) || a.id!.localeCompare(b.id!)),
    (j) => [j.challan_id, j.grp, j.jobworker_id, j.sent_at, j.by_user_id].join('|'));
  for (const lines of orders.values()) {
    const first = lines[0];
    const challan = challanById.get(first.challan_id!);
    const label = `Job work on challan "${challan?.challan_no ?? first.challan_id}"`;
    const steps = JOB_STEPS[first.grp!];
    for (const j of lines) keep('textile_1_job_work', j, j.challan_id);
    if (!steps || !challan) {
      const text = `a job work entry has ${challan ? `the unknown work type "${first.grp}"` : 'no challan in the selected outlet'}, so it cannot be shown. It is kept in the audit log.`;
      adjust(label, text);
      if (challan) challanNote(first.challan_id!, text);
      continue;
    }
    const usable = lines.filter((j) => {
      const found = itemAt.has(`${j.challan_id}:${j.design_id}`);
      if (!found) {
        const text = 'a job work entry is for a design that is not on the challan, so it cannot be shown. It is kept in the audit log.';
        adjust(label, text);
        challanNote(first.challan_id!, text);
      }
      return found;
    });
    if (!usable.length) continue;
    let worker = workerId.get(first.jobworker_id!);
    if (!worker) {
      worker = missingWorker(first.jobworker_id ?? '');
      const text = 'its job worker is not in the selected outlet: put under a stand-in "Unknown job worker (old app)".';
      adjust(label, text);
      challanNote(first.challan_id!, text);
    }
    const orderId = randomUUID();
    const sent = istDay(first.sent_at!);
    const [y, m, d] = sent.split('-');
    let jobNo = '';
    do jobNo = `${prefix}-JW-${d}${m}${y.slice(2)}-${String(jobNext++).padStart(6, '0')}`; while (jobNumbers.has(jobNo));
    rows.job_orders.push({
      id: orderId, job_no: jobNo, challan_id: first.challan_id,
      job_worker_id: worker, department: first.grp, sent_on: sent, due_on: addDays(sent, dueDays), cancelled_at: null,
      request_id: randomUUID(), created_by: who(first.by_user_id, label), created_at: first.sent_at, deleted_at: null, deleted_by: null,
    });
    for (const j of usable) {
      const item = itemAt.get(`${j.challan_id}:${j.design_id}`)!;
      const sendMove = item.standing.get(steps[0]);
      const receiveMove = item.standing.get(steps[1]);
      rows.job_order_items.push({ id: j.id, job_order_id: orderId, challan_item_id: item.row.id, pieces_sent: Number(item.row.pieces), rate: null, deleted_at: null, deleted_by: null });
      if (sendMove) sendMove.job_order_item_id = j.id;
      if (receiveMove) receiveMove.job_order_item_id = j.id;
      if (!sendMove || Boolean(j.received_at) !== Boolean(receiveMove)) {
        const text = `job work (${j.grp}) said ${j.received_at ? 'received' : 'sent, not received'}, which does not agree with the steps done. `
          + `The steps are followed: it shows as ${receiveMove ? 'received' : 'sent, not received'}.`;
        adjust(label, text);
        challanNote(first.challan_id!, text);
      }
    }
  }
  note(rows.job_orders.length, `job work entr(ies) get a job number and a due date (sent date + ${dueDays} days), which the old app did not have.`);

  // ---- refinish ----------------------------------------------------------------------------------------
  const refinishById = new Map(old.textile_1_refinish.map((r) => [r.id!, r]));
  const refinishItemsOf = group(old.textile_1_refinish_item, (i) => i.refinish_id!);
  const refinishLogsOf = group(old.textile_1_refinish_log, (l) => l.refinish_id!);
  const refinishNumbers = numbers('refinishes', 'refinish_no', 'refinish', old.textile_1_refinish);
  const inserted = new Map<string, string>(); // refinish:design -> new item id
  const usedRefinishLogs = new Set<string>();
  const moveIds = new Set<string>();
  const missingChallans = new Map<string, string>();
  /** challan:design -> a deleted line that only a refinish points at. */
  const hiddenLines = new Map<string, NewRow>();
  const hiddenChallanNumbers = new Set<string>();
  let skipped = 0;
  let times = 0;
  // An earlier refinish first, so the one made from it can point at its lines.
  const ordered: Row[] = [];
  const seen = new Set<string>();
  const visit = (r: Row) => {
    if (seen.has(r.id!)) return;
    seen.add(r.id!);
    const parent = r.source_refinish_id ? refinishById.get(r.source_refinish_id) : undefined;
    if (parent) visit(parent);
    ordered.push(r);
  };
  old.textile_1_refinish.forEach(visit);

  for (const r of ordered) {
    const number = refinishNumbers.get(r.id!)!;
    const label = `Refinish "${r.refinish_no}"${r.deleted_at ? ' (deleted)' : ''}`;
    const deleted = !!r.deleted_at;
    const challan = challanById.get(r.challan_id!);
    taken('refinishes', r.id!, label);
    /** Goes to the refinish's audit log: its notes stay exactly the old ones. */
    const marks: string[] = [];
    const changed = (text: string, table = 'textile_1_refinish', row: Row = r) => {
      adjust(label, text, table, row, r.id);
      marks.push(text);
    };
    for (const text of number.changes) changed(text);

    let challanId = r.challan_id!;
    if (!challan) {
      // A refinish must hang on a challan: a deleted one, which no list shows, stands in.
      let made = missingChallans.get(`${r.challan_id}:${r.party_id}`);
      if (!made) {
        made = randomUUID();
        missingChallans.set(`${r.challan_id}:${r.party_id}`, made);
        standIns.push(made);
        const no = freeName('Missing challan (old app)', 40, hiddenChallanNumbers, new Set(), (v) => v);
        hiddenChallanNumbers.add(no);
        rows.challans.push({
          id: made, challan_no: no, client_id: clientFor(r.party_id, label), challan_date: istDay(r.created_at!), notes: null,
          status: 'active', status_reason_id: null, completed_at: null, version: 1, request_id: randomUUID(), created_by: me,
          created_at: r.created_at, updated_at: r.updated_at, deleted_at: r.created_at, deleted_by: me,
        });
      }
      challanId = made;
      changed(`its challan (${r.challan_id}) is not in the selected outlet: it is kept on a hidden stand-in challan.`);
    } else if (challan.party_id !== r.party_id) {
      if (deleted) keep('textile_1_refinish', r, r.id);
      else changed("its client differed from the challan's client; the new app shows the challan's client.");
    }
    let parentId = r.source_refinish_id;
    if (parentId && !refinishById.has(parentId)) {
      parentId = null;
      changed(`the refinish it was made from (${r.source_refinish_id}) is not in the selected outlet, so the link is left out.`);
    }
    let reason = r.reason || NO_REASON;
    if (!r.reason) changed(`it had no reason: stored as "${NO_REASON}".`);
    else if (tooLong(r.reason, 80)) {
      reason = clip(r.reason, 80).trimEnd();
      changed('the reason is longer than 80 characters and is shortened; the full words are kept in the audit log.');
    }
    if (r.received_time) { times++; keep('textile_1_refinish', r, r.id); }

    const items = refinishItemsOf.get(r.id!) ?? [];
    const logs = (refinishLogsOf.get(r.id!) ?? []).slice().sort(byTime);
    let brokenHistory = false;
    for (const i of items) {
      let line: string | undefined = itemAt.get(`${challanId}:${i.design_id}`)?.row.id ?? undefined;
      const parent = parentId ? inserted.get(`${parentId}:${i.design_id}`) ?? null : null;
      if (deleted && (!line || (parentId && !parent))) {
        keep('textile_1_refinish_item', i, r.id);
        archivedPieces += Number(i.pieces);
        skipped++;
        continue;
      }
      if (!line) {
        const key = `${challanId}:${i.design_id}`;
        let hidden = hiddenLines.get(key);
        if (!hidden) {
          hidden = {
            id: randomUUID(), challan_id: challanId, design_id: designFor(i.design_id, label), fabric_id: null, pieces: Number(i.pieces), rate: null,
            position: 0, deleted_at: r.created_at, deleted_by: me,
          };
          hiddenLines.set(key, hidden);
          standIns.push(hidden.id as string);
          rows.challan_items.push(hidden);
        }
        line = hidden.id as string;
        if (challan) changed('a design is not on its challan: it is kept on a hidden line of that challan.', 'textile_1_refinish_item', i);
      }
      if (parentId && !parent) changed('a design is not on the refinish it was made from, so that line has no link back.', 'textile_1_refinish_item', i);
      taken('refinish_items', i.id!, `${label} line`);
      const goal = Math.max(STATUSES.indexOf(i.status!), 0);
      if (STATUSES.indexOf(i.status!) < 0) changed(`a design has the unknown status "${i.status}": stored as "${STATUSES[0]}".`, 'textile_1_refinish_item', i);
      const pieces = Number(i.pieces);
      let previous = '';
      const lines = logs.filter((l) => l.design_id === null || l.design_id === i.design_id).map((log): Line => {
        usedRefinishLogs.add(log.id!);
        return { log, forward: log.action === 'forward', from: STATUSES.indexOf(log.from_status!), to: STATUSES.indexOf(log.to_status!) };
      });
      const moves: NewRow[] = [];
      const result = replay(lines, goal, STATUSES.length - 1, (from, to, entry, single, undone) => {
        const log = entry?.log;
        const at = notBefore(log?.created_at ?? r.created_at!, previous);
        previous = at;
        const exact = single && log?.design_id !== null && !moveIds.has(log!.id!);
        if (exact) moveIds.add(log!.id!);
        const move: NewRow = {
          id: exact ? log!.id : randomUUID(), refinish_item_id: i.id, kind: undone ? 'undo' : 'forward', to_status: STATUSES[undone ? from : to],
          pieces, reason_id: null, note: log?.reason ?? null, reverses_id: null, request_id: log && to === entry.to && entry.forward !== !!undone ? log.id : randomUUID(),
          by_user_id: who(log?.by_user_id ?? r.created_by, label), created_at: at,
        };
        if (undone) {
          if (!log!.reason) { adjust(label, `an undo had no reason (${log!.created_at}): stored as "${NO_REASON}".`); move.note = NO_REASON; }
          move.reverses_id = undone.id as string;
          move.reason_id = reasonId('undo', log!.reason || NO_REASON);
        }
        return move;
      }, moves);
      const requests = new Set<string>();
      for (const move of moves) {
        if (requests.has(`${move.request_id}|${move.to_status}`)) move.request_id = randomUUID();
        requests.add(`${move.request_id}|${move.to_status}`);
        rows.refinish_movements.push(move);
      }
      if (result.broken) brokenHistory = true;
      inserted.set(`${r.id}:${i.design_id}`, i.id!);
      rows.refinish_items.push({
        id: i.id, refinish_id: r.id, challan_item_id: line, parent_item_id: parent, pieces,
        completed_pieces: goal >= 1 ? pieces : 0, delivered_pieces: goal === 2 ? pieces : 0, deleted_at: null, deleted_by: null,
      });
    }
    if (brokenHistory) {
      for (const log of logs) keep('textile_1_refinish_log', log, r.id);
      changed('the old status history did not add up. The designs have the status the old app stored; the old history is kept in the audit log.');
    }
    const slowest = items.length ? Math.min(...items.map((i) => Math.max(STATUSES.indexOf(i.status!), 0))) : 0;
    if (!deleted && items.length && STATUSES[slowest] !== r.status) changed(`it was stored as "${r.status}" but its designs say "${STATUSES[slowest]}": the designs are followed.`);
    for (const text of new Set(marks)) auditNote('refinishes', r.id!, text);
    rows.refinishes.push({
      id: r.id, refinish_no: number.no, challan_id: challanId, parent_id: parentId,
      reason_id: reasonId('refinish', reason), notes: r.notes, version: 1, request_id: r.id,
      created_by: who(r.created_by, label), created_at: r.created_at, updated_at: r.updated_at, deleted_at: r.deleted_at, deleted_by: null,
    });
  }
  note(skipped, 'design line(s) of deleted refinishes cannot be linked to a challan line: kept word for word in the audit log.');
  note(times, 'refinish(es) have a "time received", which the new app has no field for: kept in the audit log, not shown on screen.');
  const orphanMoves = old.textile_1_refinish_log.filter((l) => !usedRefinishLogs.has(l.id!));
  for (const l of orphanMoves) keep('textile_1_refinish_log', l, l.refinish_id);
  note(orphanMoves.length, 'old refinish history line(s) are about designs no longer on it: kept word for word in the audit log.');

  // ---- job numbers, sequences, settings ----------------------------------------------------------------
  const next = { ...target.next, job: jobNext };
  for (const c of old.textile_1_number_counter) {
    const kind = c.kind as Kind;
    if (!(kind in SEQUENCES) || kind === 'job') {
      keep('textile_1_number_counter', c, null);
      adjust(`Number counter "${c.kind}"`, 'the new app has no such counter; it is kept in the audit log.');
      continue;
    }
    next[kind] = Math.max(next[kind], Number(c.last_no) + 1);
  }

  for (const s of old.textile_1_settings) {
    keep('textile_1_settings', s, null);
    if (s.number_prefix && s.number_prefix.toUpperCase() !== prefix) {
      notices.push(`Number prefix: the old app used "${s.number_prefix}", this app uses "${prefix}". This app's setting is kept; old numbers stay as they are.`);
    }
    if (s.module_name && s.module_name !== 'Textile 1') notices.push(`The old module name "${s.module_name}" is not used here (kept in the audit log).`);
    if (s.default_language && s.default_language !== 'en') notices.push(`The old default language "${s.default_language}" is not used here: each person picks their language.`);
  }
  if (old.textile_1_settings.length && !target.settings) notices.push('This app has no settings saved yet; save them on the Settings screen. Old settings are not applied.');
  if (next.design + next.challan + next.refinish + next.fromrf > 4) {
    notices.push(`Next numbers after import: design ${next.design}, challan ${next.challan}, refinish ${next.refinish}, from refinish ${next.fromrf}.`);
  }

  const count = (table: string, n: number, adding: number) => ({ table, old: n, adding });
  const counts = [
    count('Users', rows.users.length, rows.users.length), count('Clients', old.textile_1_party.length, rows.clients.length),
    count('Designs', old.textile_1_design.length, rows.designs.length), count('Fabrics', old.textile_1_fabric.length, rows.fabrics.length),
    count('Job workers', old.textile_1_jobworker.length, rows.job_workers.length), count('Labels', old.textile_1_label.length, rows.labels.length),
    count('Challans', old.textile_1_challan.length, rows.challans.length), count('Challan design lines', old.textile_1_challan_item.length, rows.challan_items.length),
    count('Challan labels', old.textile_1_challan_label.length, rows.challan_labels.length), count('Step history (one line per step)', old.textile_1_stage_log.length, rows.movements.length),
    count('Job work', old.textile_1_job_work.length, rows.job_order_items.length), count('Refinishes', old.textile_1_refinish.length, rows.refinishes.length),
    count('Refinish design lines', old.textile_1_refinish_item.length, rows.refinish_items.length), count('Refinish history lines', old.textile_1_refinish_log.length, rows.refinish_movements.length),
  ];
  return { rows, problems, adjustments, notices, newUsers, counts, next, itemSteps, standIns, archivedPieces };
}

// ====================================================================================================
// 4. TRACK WHAT WAS ADDED
// ====================================================================================================

/**
 * What an import wrote, so that it can be run again: every row it added, with a fingerprint of its content.
 * A run is saved as one audit log entry; the newest one describes what is in the database now.
 */
export interface Run {
  outletIds: string[];
  at: string;
  /** table -> [key, fingerprint] of every row the import added. */
  rows: Partial<Record<NewTable, [string, string][]>>;
  /** The job number sequence before and after, so a re-run gives the same job numbers when nobody used one. */
  jobs: { start: number; end: number };
}

/** How each table's rows are told apart. */
const KEYS: Partial<Record<NewTable, string[]>> = { user_permissions: ['user_id', 'permission'], challan_labels: ['challan_id', 'label_id'] };
export const keyOf = (table: NewTable) => KEYS[table] ?? ['id'];
export const keySql = (table: NewTable, alias: string) => `concat_ws('|', ${keyOf(table).map((k) => `${alias}.${k}::text`).join(', ')})`;
export const rowKey = (table: NewTable, row: NewRow) => keyOf(table).map((k) => row[k]).join('|');
const IN_LIST = '(SELECT value FROM json_array_elements_text($1::json))';

export async function lastRun(client: PoolClient): Promise<Run | null> {
  const { rows } = await client.query("SELECT after FROM audit_log WHERE entity = 'legacy_import' AND action = 'legacy_import_run' ORDER BY id DESC LIMIT 1");
  return (rows[0]?.after as Run | undefined) ?? null;
}

/** A users row prints without password_readable (the last column), which signing in fills: not a change, and runs saved before the column still match. */
const printed = (table: string) => (table === 'users' ? `left(json_populate_record(t, '{"password_readable": null}')::text, -2) || ')'` : 't::text');

/** The content of the given rows now, key -> fingerprint. Timestamps print the same because the session is UTC, ISO. */
export async function printsOf(client: PoolClient, table: NewTable, keys: string[]) {
  const { rows } = await client.query(`SELECT ${keySql(table, 't')} AS key, md5(${printed(table)}) AS print FROM ${table} t WHERE ${keySql(table, 't')} IN ${IN_LIST}`, [JSON.stringify(keys)]);
  return new Map(rows.map((r) => [r.key as string, r.print as string]));
}

/** A readable name for a row of an imported table (p). */
const NAMES: Partial<Record<NewTable, string>> = {
  users: "'user ' || p.name", clients: "'client ' || p.name", designs: "'design ' || p.design_no", fabrics: "'fabric ' || p.name",
  job_workers: "'job worker ' || p.name", labels: "'label ' || p.name", reasons: "'reason ' || p.label", challans: "'challan ' || p.challan_no",
  refinishes: "'refinish ' || p.refinish_no", job_orders: "'job ' || p.job_no",
  challan_items: "'a design line of challan ' || (SELECT c.challan_no FROM challans c WHERE c.id = p.challan_id)",
  refinish_items: "'a design line of refinish ' || (SELECT r.refinish_no FROM refinishes r WHERE r.id = p.refinish_id)",
  movements: "'a step of challan ' || (SELECT c.challan_no FROM challan_items i JOIN challans c ON c.id = i.challan_id WHERE i.id = p.challan_item_id)",
};
const nameSql = (table: NewTable) => NAMES[table] ?? `'${table} row ' || p.id::text`;

/**
 * Everything that happened to the imported rows since the run: changed, gone, or used by something new.
 * `retain` are imported reasons that newer work also uses: they stay, they are only words.
 */
export async function changesSince(client: PoolClient, run: Run) {
  const changed: string[] = [];
  const retain = new Set<string>();
  const tracked = new Map<NewTable, Map<string, string>>(TABLES.map((t) => [t, new Map(run.rows[t] ?? [])]));
  for (const [table, rows] of tracked) {
    if (!rows.size) continue;
    const now = await printsOf(client, table, [...rows.keys()]);
    const touched = [...rows].filter(([key, print]) => now.get(key) !== print).map(([key]) => key);
    if (!touched.length) continue;
    const present = touched.filter((k) => now.has(k));
    if (present.length && keyOf(table).length === 1) {
      const { rows: named } = await client.query(`SELECT ${nameSql(table)} AS name FROM ${table} p WHERE p.id::text IN ${IN_LIST}`, [JSON.stringify(present)]);
      for (const r of named) changed.push(`Changed since the import: ${r.name}.`);
    } else if (present.length) {
      changed.push(`Changed since the import: ${present.length} row(s) of ${table}.`);
    }
    if (present.length < touched.length) changed.push(`Removed since the import: ${touched.length - present.length} row(s) of ${table}.`);
  }

  // Every foreign key that points at an imported table: is there a row using an imported one that the import did not add?
  const { rows: links } = await client.query(
    `SELECT c.conrelid::regclass::text AS child, a.attname AS col, c.confrelid::regclass::text AS parent
     FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
     WHERE c.contype = 'f' AND c.confrelid = ANY($1::regclass[])`, [[...TABLES]]);
  for (const link of links as { child: NewTable; col: string; parent: NewTable }[]) {
    const parents = [...tracked.get(link.parent)!.keys()];
    if (!parents.length) continue;
    const mine = [...(tracked.get(link.child)?.keys() ?? [])];
    const own = mine.length ? `AND ${keySql(link.child, 't')} NOT IN (SELECT value FROM json_array_elements_text($2::json))` : '';
    const { rows: used } = await client.query(
      `SELECT p.id::text AS id, ${nameSql(link.parent)} AS name, count(*)::int AS n FROM ${link.child} t JOIN ${link.parent} p ON p.id = t.${link.col}
       WHERE t.${link.col}::text IN ${IN_LIST} ${own} GROUP BY p.id`, mine.length ? [JSON.stringify(parents), JSON.stringify(mine)] : [JSON.stringify(parents)]);
    for (const r of used) {
      if (link.parent === 'reasons') retain.add(r.id as string);
      else changed.push(`New since the import: ${r.n} ${link.child} row(s) use the imported ${r.name}.`);
    }
  }
  return { changed: [...new Set(changed)], retain };
}

/** Removes exactly the rows the run added (never anything else), children first. */
export async function removeRun(client: PoolClient, run: Run, retain: Set<string>) {
  for (const table of [...TABLES].reverse()) {
    const keys = (run.rows[table] ?? []).map(([k]) => k).filter((k) => !(table === 'reasons' && retain.has(k)));
    if (!keys.length) continue;
    const { rowCount } = await client.query(`DELETE FROM ${table} t WHERE ${keySql(table, 't')} IN ${IN_LIST}`, [JSON.stringify(keys)]);
    if (rowCount !== keys.length) throw new Error(`${table}: expected to replace ${keys.length} rows, found ${rowCount}`);
  }
}

// ====================================================================================================
// 5. RUN
// ====================================================================================================

/**
 * The import from the old app's database, run by the super admin until they mark it done. It only ever adds rows,
 * or, when run again, replaces exactly the rows an earlier run added. Nothing else is updated, deleted or renamed.
 * A run is one transaction; the check is that same transaction, rolled back.
 */

const MARK = "SELECT 1 FROM audit_log WHERE entity = 'legacy_import' AND action = 'legacy_import' LIMIT 1";
const sourceUrl = () => process.env.LEGACY_DATABASE_URL?.trim() || null;

/** The button is there until the super admin marks the import done. */
export async function importAvailable() {
  if (!sourceUrl()) return false;
  const { rowCount } = await db.$client.query(MARK);
  return rowCount === 0;
}

/** Nobody is signed in on the login screen, so imported records without a creator belong to the seeded super admin. */
export async function importerId() {
  const { rows } = await db.$client.query<{ id: string }>("SELECT id FROM users WHERE role = 'super_admin' AND deleted_at IS NULL");
  if (!rows[0]) throw new ApiError('No super admin yet. Set the SUPER_ADMIN_* values and restart the app.', 409);
  return rows[0].id;
}

const CHUNK = 2000;

/** Writes the rows; for the audit log (numbered by the database) returns the new ids. */
async function insert(client: PoolClient, table: NewTable, rows: NewRow[]) {
  const ids: string[] = [];
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    const columns = Object.keys(chunk[0]).map((c) => `"${c}"`).join(', ');
    const { rows: added, rowCount } = await client.query(
      `INSERT INTO ${table} (${columns}) SELECT ${columns} FROM json_populate_recordset(NULL::${table}, $1::json)${table === 'audit_log' ? ' RETURNING id::text AS id' : ''}`,
      [JSON.stringify(chunk)]);
    if (rowCount !== chunk.length) throw new ApiError(`Not every row of ${table} was written. Nothing was saved.`, 409);
    ids.push(...added.map((r) => r.id as string));
  }
  return ids;
}

/** One fingerprint per table of everything in it, so "nothing that was here changed" can be proved. */
async function fingerprints(client: PoolClient, skip: Partial<Record<NewTable, string[]>>) {
  const out: string[] = [];
  for (const table of [...TABLES.filter((t) => t !== 'audit_log'), 'settings']) {
    const key = table === 'settings' ? 't.id::text' : keySql(table as NewTable, 't');
    const added = skip[table as NewTable] ?? [];
    const { rows } = await client.query(
      `SELECT count(*) || ':' || coalesce(md5(string_agg(md5(t::text), '' ORDER BY md5(t::text))), '') AS print
       FROM ${table} t WHERE ${key} NOT IN (SELECT value FROM json_array_elements_text($1::json))`,
      [JSON.stringify(added)]);
    out.push(`${table}=${rows[0].print}`);
  }
  return out.join(';');
}

async function readTarget(client: PoolClient, importerId: string, source: Source): Promise<Target> {
  const all = async (text: string) => (await client.query(text)).rows as NewRow[];
  const rows: Target['rows'] = {
    users: await all('SELECT id, name, email, mobile, role, deleted_at FROM users'),
    clients: await all('SELECT id, name, mobile, address, gstin, is_active, deleted_at FROM clients'),
    designs: await all('SELECT id, design_no, is_custom, photo_key, thumb_key, is_active, deleted_at FROM designs'),
    fabrics: await all('SELECT id, name, is_active, deleted_at FROM fabrics'),
    job_workers: await all('SELECT id, name, firm_name, mobile, departments::text[] AS departments, is_active, deleted_at FROM job_workers'),
    labels: await all('SELECT id, name, color, deleted_at FROM labels'),
    challans: await all('SELECT id, challan_no, deleted_at FROM challans'),
    refinishes: await all('SELECT id, refinish_no, deleted_at FROM refinishes'),
    reasons: await all('SELECT id, kind, label, deleted_at FROM reasons ORDER BY created_at, id'),
    job_orders: await all('SELECT id, job_no, deleted_at FROM job_orders'),
  };
  const ids: Target['ids'] = {};
  const old = source.tables;
  const wanted: [NewTable, (string | null)[]][] = [
    ['users', source.users.map((r) => r.id)], ['clients', old.textile_1_party.map((r) => r.id)], ['designs', old.textile_1_design.map((r) => r.id)],
    ['fabrics', old.textile_1_fabric.map((r) => r.id)], ['job_workers', old.textile_1_jobworker.map((r) => r.id)], ['labels', old.textile_1_label.map((r) => r.id)],
    ['challans', old.textile_1_challan.map((r) => r.id)], ['challan_items', old.textile_1_challan_item.map((r) => r.id)],
    ['refinishes', old.textile_1_refinish.map((r) => r.id)], ['refinish_items', old.textile_1_refinish_item.map((r) => r.id)],
  ];
  for (const [table, list] of wanted) {
    const { rows: found } = await client.query(`SELECT id FROM ${table} WHERE id IN (SELECT value::uuid FROM json_array_elements_text($1::json))`, [JSON.stringify(list)]);
    ids[table] = new Set(found.map((r) => r.id as string));
  }
  const [settings] = await all('SELECT number_prefix, job_work_due_days FROM settings WHERE id = 1');
  const next = {} as Target['next'];
  for (const [kind, sequence] of Object.entries(SEQUENCES)) {
    const [row] = await all(`SELECT last_value, is_called FROM ${sequence}`);
    next[kind as Kind] = Number(row.last_value) + (row.is_called ? 1 : 0);
  }
  return {
    importerId, rows, ids, next,
    settings: settings ? { numberPrefix: settings.number_prefix as string, jobWorkDueDays: Number(settings.job_work_due_days) } : null,
  };
}

/** After writing: every column of every new row, then the totals the old database worked out itself. */
async function verify(client: PoolClient, source: Source, plan: Plan) {
  const fail = (what: string): never => { throw new ApiError(`The check after writing failed (${what}). Nothing was saved.`, 409); };
  for (const table of TABLES) {
    const rows = plan.rows[table];
    if (!rows.length || table === 'audit_log') continue;
    // 'now' stands for the database's own clock: there is nothing to compare it with.
    const columns = Object.keys(rows[0]).filter((c) => !(c.endsWith('_at') && rows.some((r) => r[c] === 'now')));
    const list = (alias: string) => columns.map((c) => `${alias}."${c}"`).join(', ');
    const { rows: [{ n }] } = await client.query(
      `SELECT count(*)::int AS n FROM json_populate_recordset(NULL::${table}, $1::json) x
       JOIN ${table} t ON ${keyOf(table).map((k) => `t.${k} = x.${k}`).join(' AND ')}
       WHERE ROW(${list('t')}) IS NOT DISTINCT FROM ROW(${list('x')})`, [JSON.stringify(rows)]);
    if (n !== rows.length) fail(`${table}: ${n} of ${rows.length} rows match`);
  }

  // Stand-ins are not old data, so they are not part of what the old database counted.
  const standIns = new Set(plan.standIns);
  const ids = (rows: NewRow[]) => JSON.stringify(rows.map((r) => r.id as string).filter((id) => !standIns.has(id)));
  const within = (column: string, n: number) => `${column} IN (SELECT value::uuid FROM json_array_elements_text($${n}::json))`;
  const { rows: [totals] } = await client.query(
    `SELECT
       (SELECT coalesce(sum(pieces), 0)::text FROM challan_items WHERE ${within('id', 1)}) AS "challanPieces",
       (SELECT coalesce(sum(pieces * rate), 0)::numeric(20,2)::text FROM challan_items WHERE ${within('id', 1)}) AS "challanAmount",
       (SELECT coalesce(sum(pieces), 0)::text FROM refinish_items WHERE ${within('id', 2)}) AS "refinishPieces",
       (SELECT count(deleted_at)::text FROM challans WHERE ${within('id', 3)}) AS "deletedChallans",
       (SELECT count(deleted_at)::text FROM refinishes WHERE ${within('id', 4)}) AS "deletedRefinishes"`,
    [ids(plan.rows.challan_items), ids(plan.rows.refinish_items), ids(plan.rows.challans), ids(plan.rows.refinishes)]);
  // Lines of deleted refinishes that are only kept in the audit log still count as pieces.
  totals.refinishPieces = String(Number(totals.refinishPieces) + plan.archivedPieces);
  for (const [name, value] of Object.entries(source.totals)) if (totals[name] !== value) fail(`${name}: old ${value}, new ${totals[name]}`);

  // Every line must sit, whole, at exactly the step it had.
  const { rows: [{ n }] } = await client.query(
    `SELECT count(*)::int AS n FROM json_to_recordset($1::json) AS x(id uuid, step int)
     JOIN challan_items i ON i.id = x.id
     WHERE (SELECT count(*) = 1 AND bool_and(b.step = x.step AND b.pieces = i.pieces) FROM item_step_balances b WHERE b.challan_item_id = x.id)`,
    [JSON.stringify(plan.itemSteps)]);
  if (n !== plan.itemSteps.length) fail(`steps: ${n} of ${plan.itemSteps.length} design lines at their old step`);
}

const stable = (source: Source) => createHash('sha256').update(JSON.stringify([source.outletIds, source.tables, source.users, source.moduleUsers, source.orgAdmins])).digest('hex');

const emptyReport = (source: Source): LegacyReport => ({
  outlets: source.outlets, outletIds: source.outletIds, counts: [], problems: [...source.problems], adjustments: [], notices: [], newUsers: [], fingerprint: null,
});

/** One transaction on the new database, one import at a time. `work` returns true to keep what it did. */
async function inTransaction(work: (client: PoolClient) => Promise<boolean>) {
  const client = await db.$client.connect();
  let committing = false;
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL timezone = 'UTC'; SET LOCAL datestyle = 'ISO, YMD'");
    const { rows: [lock] } = await client.query("SELECT pg_try_advisory_xact_lock(hashtext('legacy_import')) AS ok");
    if (!lock.ok) throw new ApiError('An import is already running', 409);
    if ((await client.query(MARK)).rowCount) throw new ApiError('The import has been marked as done', 409);
    // Others may read while this runs, but nobody may write until it ends.
    await client.query(`LOCK TABLE ${[...TABLES.filter((t) => t !== 'audit_log'), 'settings', 'old_outlets'].join(', ')} IN SHARE ROW EXCLUSIVE MODE`);
    if (!(await work(client))) return;
    committing = true;
    await client.query('COMMIT');
  } catch (error) {
    if (error instanceof ApiError) throw error;
    console.error(error);
    const outcome = committing ? 'Reload the page and look at the data before doing anything else.' : 'Nothing was saved.';
    throw new ApiError(`The import failed: ${(error as Error).message}. ${outcome}`, 409);
  } finally {
    // Does nothing after a COMMIT; otherwise undoes everything.
    await client.query('ROLLBACK').catch(() => undefined);
    client.release();
  }
}

/** Whether an import is in place and not yet marked done. */
export async function importStatus() {
  const client = await db.$client.connect();
  try {
    const run = await lastRun(client);
    return { imported: run ? { at: run.at } : null };
  } finally {
    client.release();
  }
}

/** Ends it for good: no button, no further run. */
export async function markDone(userId: string) {
  if (!(await importAvailable())) throw new ApiError('The import is not open', 409);
  await inTransaction(async (client) => {
    if (!(await lastRun(client))) throw new ApiError('Nothing has been imported yet', 409);
    await client.query("INSERT INTO audit_log (user_id, action, entity) VALUES ($1, 'legacy_import', 'legacy_import')", [userId]);
    return true;
  });
  return { success: true };
}

/**
 * Remembers the ticked outlets for the image folder of new uploads; the first ticked one becomes current, unless the
 * super admin has set the folder, which then stays. Rows are never removed: stored files may sit under their ids.
 */
async function recordOutlets(client: PoolClient, outlets: LegacyOutlet[], ticked: string[]) {
  const { rowCount } = await client.query("SELECT 1 FROM audit_log WHERE entity = 'old_outlets' LIMIT 1");
  const edited = Boolean(rowCount);
  await client.query('UPDATE old_outlets SET imported_at = NULL, is_current = is_current AND $1::boolean, updated_at = now() WHERE imported_at IS NOT NULL', [edited]);
  const chosen = ticked.flatMap((id) => outlets.filter((o) => o.id === id));
  await client.query(
    `INSERT INTO old_outlets (outlet_id, name, imported_at) SELECT id, name, now() FROM json_to_recordset($1::json) AS x(id text, name text)
     ON CONFLICT (outlet_id) DO UPDATE SET name = excluded.name, imported_at = now(), updated_at = now()`,
    [JSON.stringify(chosen.map(({ id, name }) => ({ id, name })))]);
  if (!edited) await client.query('UPDATE old_outlets SET is_current = true WHERE outlet_id = $1', [chosen[0].id]);
}

/**
 * `commit` false: does the whole import, verifies it and rolls it back (the check). `commit` true: needs the
 * fingerprint of the check, so what is saved is what was shown. A second run first removes the first one's rows.
 */
export async function runImport(importerId: string, outletIds: string[], commit: boolean, fingerprint?: string): Promise<LegacyReport> {
  const url = sourceUrl();
  if (!url) throw new ApiError('The old database is not set up', 404);
  if (!(await importAvailable())) throw new ApiError('The import has been marked as done', 409);

  let source: Source;
  try {
    source = await readSource(url, outletIds);
  } catch (error) {
    if (error instanceof SourceError) throw new ApiError(error.message, 409);
    throw error;
  }
  const report = emptyReport(source);
  if (!source.outlets.length) report.problems.push('The old database has no textile data.');
  if (!source.outletIds.length) return report;
  if (commit && fingerprint !== stable(source)) throw new ApiError('The old data changed since it was checked. Check again.', 409);

  await inTransaction(async (client) => {
    const previous = await lastRun(client);
    // Rows that were here before the import, or added by people since, must come out exactly as they are now.
    const replaced: Partial<Record<NewTable, string[]>> = {};
    for (const table of TABLES) replaced[table] = (previous?.rows[table] ?? []).map(([key]) => key);
    const before = await fingerprints(client, replaced);
    let retain = new Set<string>();
    if (previous) {
      const since = await changesSince(client, previous);
      if (since.changed.length) {
        report.problems.push(...since.changed, 'Running again would lose this work, so it is refused. The earlier import stays as it is.');
        return false;
      }
      retain = since.retain;
      await removeRun(client, previous, retain);
    }

    const target = await readTarget(client, importerId, source);
    // Nobody has taken a job number since the last run: give the same ones again.
    const sequenceNow = target.next.job;
    if (previous && sequenceNow === previous.jobs.end) target.next.job = previous.jobs.start;
    const jobStart = target.next.job;
    const plan = buildPlan(source, target);
    report.counts = plan.counts;
    report.problems = [...new Set(plan.problems)];
    report.newUsers = plan.newUsers;
    report.notices = plan.notices;
    report.adjustments = [...new Set(plan.adjustments)];
    if (source.outletIds.length > 1) {
      report.notices.unshift(`The data of ${source.outletIds.length} outlets becomes one list that cannot be separated later: every user sees all of it, and an admin of one outlet is an admin of all.`);
    }
    if (previous) report.notices.unshift('This replaces the rows of the earlier import. Passwords of imported accounts are taken from the old app again.');
    if (report.problems.length) return false;

    let auditIds: string[] = [];
    try {
      for (const table of TABLES) {
        if (!plan.rows[table].length) continue;
        const ids = await insert(client, table, plan.rows[table]);
        if (table === 'audit_log') auditIds = ids;
      }
    } catch (error) {
      if (error instanceof ApiError) throw error;
      const e = error as { message: string; detail?: string };
      report.problems.push(`The database refused a row: ${e.message}${e.detail ? ` (${e.detail})` : ''}`);
      return false;
    }
    await verify(client, source, plan);

    const added: Partial<Record<NewTable, string[]>> = {};
    for (const table of TABLES) added[table] = table === 'audit_log' ? auditIds : plan.rows[table].map((r) => rowKey(table, r));
    added.reasons = [...added.reasons!, ...retain];
    if ((await fingerprints(client, added)) !== before) throw new ApiError('Something that is not part of the import would have changed. Nothing was saved.', 409);
    report.fingerprint = stable(source);
    if (!commit) return false;

    await recordOutlets(client, source.outlets, outletIds);
    const run: Run = { outletIds: source.outletIds, at: new Date().toISOString(), rows: {}, jobs: { start: jobStart, end: Math.max(sequenceNow, plan.next.job) } };
    for (const table of TABLES) if (added[table]!.length) run.rows[table] = [...(await printsOf(client, table, added[table]!))];
    await client.query("INSERT INTO audit_log (user_id, action, entity, after) VALUES ($1, 'legacy_import_run', 'legacy_import', $2::jsonb)", [importerId, JSON.stringify(run)]);
    // Last, because a sequence change is not undone by a rollback. A sequence only ever moves forward.
    for (const [kind, sequence] of Object.entries(SEQUENCES)) {
      const { rows: [s] } = await client.query(`SELECT last_value, is_called FROM ${sequence}`);
      const next = plan.next[kind as Kind];
      if (next > Number(s.last_value) + (s.is_called ? 1 : 0)) await client.query('SELECT setval($1::regclass, $2, true)', [sequence, next - 1]);
    }
    return true;
  });
  return report;
}
