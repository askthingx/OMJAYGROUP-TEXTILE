import 'server-only';
import { and, asc, count, eq, exists, gte, ilike, isNotNull, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import { db, type Tx } from '@/db';
import { challanItems, challans, clients, refinishes, refinishItems } from '@/db/schema';
import { ApiError, assertId, uniqueViolation } from '@/lib/api';
import { dayEnd, dayStart } from '@/lib/dates';
import type { PageParams } from '@/lib/pagination';
import { likeLiteral, MOBILE_MESSAGE, MOBILE_RE } from '@/lib/rules';
import { audit } from './audit.service';

export interface Party {
  id: string;
  name: string;
  mobile: string;
  address: string | null;
  gst: string | null;
  is_active: boolean;
  created_at: string;
}

export type PartyInput = { name?: unknown; mobile?: unknown; address?: unknown; gst?: unknown };

const GST_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const columns = {
  id: clients.id, name: clients.name, mobile: clients.mobile, address: clients.address,
  gst: clients.gstin, is_active: clients.isActive, created_at: clients.createdAt,
};
type Row = Omit<Party, 'created_at'> & { created_at: Date };
const toParty = (row: Row): Party => ({ ...row, created_at: row.created_at.toISOString() });

function clean(input: PartyInput) {
  const name = String(input.name ?? '').trim();
  const mobile = String(input.mobile ?? '').replace(/\s+/g, '');
  const address = String(input.address ?? '').trim() || null;
  const gstin = String(input.gst ?? '').trim().toUpperCase() || null;
  if (!name) throw new ApiError('Enter the party name');
  if (name.length > 150) throw new ApiError('Name is too long (150 characters at most)');
  if (!MOBILE_RE.test(mobile)) throw new ApiError(MOBILE_MESSAGE);
  if (gstin && !GST_RE.test(gstin)) throw new ApiError('GST number is not valid (15 characters, like 24ABCDE1234F1Z5)');
  return { name, mobile, address, gstin };
}

/** Clients with a source for a new refinish: a finished challan, or a refinish fully delivered. */
function readyFilter(readyFor: 'challan' | 'refinish') {
  if (readyFor === 'challan') {
    return exists(db.select({ one: sql`1` }).from(challans)
      .where(and(eq(challans.clientId, clients.id), isNull(challans.deletedAt), isNotNull(challans.completedAt))));
  }
  return exists(db.select({ one: sql`1` }).from(refinishes)
    .innerJoin(challans, eq(challans.id, refinishes.challanId))
    .innerJoin(refinishItems, and(eq(refinishItems.refinishId, refinishes.id), isNull(refinishItems.deletedAt)))
    .innerJoin(challanItems, eq(challanItems.id, refinishItems.challanItemId))
    .where(and(eq(challans.clientId, clients.id), isNull(refinishes.deletedAt), eq(refinishItems.deliveredPieces, refinishItems.pieces))));
}

export async function listParties(opts: PageParams & { from?: string; to?: string; activeOnly?: boolean; readyFor?: 'challan' | 'refinish' }) {
  const filters: (SQL | undefined)[] = [isNull(clients.deletedAt)];
  if (opts.search) {
    const like = `%${likeLiteral(opts.search)}%`;
    filters.push(or(ilike(clients.name, like), ilike(clients.mobile, like)));
  }
  if (opts.activeOnly) filters.push(eq(clients.isActive, true));
  if (opts.readyFor) filters.push(readyFilter(opts.readyFor));
  if (opts.from) filters.push(gte(clients.createdAt, dayStart(opts.from)));
  if (opts.to) filters.push(lte(clients.createdAt, dayEnd(opts.to)));
  const where = and(...filters);

  const query = db.select(columns).from(clients).where(where).orderBy(asc(clients.name));
  if (!opts.pageSize) {
    const all = (await query).map(toParty);
    return { parties: all, total: all.length, page: 1, pageSize: all.length };
  }
  const [rows, [{ total }]] = await Promise.all([
    query.limit(opts.pageSize).offset((opts.page - 1) * opts.pageSize),
    db.select({ total: count() }).from(clients).where(where),
  ]);
  return { parties: rows.map(toParty), total, page: opts.page, pageSize: opts.pageSize };
}

/** Names (lowercased) and mobiles already stored, so an import can refuse duplicates before it writes. */
export async function takenParties() {
  const rows = await db.select({ name: clients.name, mobile: clients.mobile }).from(clients).where(isNull(clients.deletedAt));
  return { names: new Set(rows.map((r) => r.name.trim().toLowerCase())), mobiles: new Set(rows.map((r) => r.mobile)) };
}

async function assertNameFree(tx: Tx, name: string, exceptId?: string) {
  const rows = await tx.select({ id: clients.id }).from(clients).where(and(ilike(clients.name, likeLiteral(name)), isNull(clients.deletedAt)));
  if (rows.some((r) => r.id !== exceptId)) throw new ApiError('A party with this name already exists', 409);
}

function duplicate(error: unknown): never {
  const constraint = uniqueViolation(error);
  if (constraint?.includes('mobile')) throw new ApiError('This mobile number is already used by another party', 409);
  if (constraint !== null) throw new ApiError('A party with this name already exists', 409);
  throw error;
}

export async function createParty(userId: string, input: PartyInput): Promise<Party> {
  const values = clean(input);
  return db.transaction(async (tx) => {
    await assertNameFree(tx, values.name);
    const [row] = await tx.insert(clients).values({ ...values, createdBy: userId }).returning(columns);
    await audit({ userId, action: 'create', entity: 'clients', entityId: row.id, after: values }, tx);
    return toParty(row);
  }).catch(duplicate);
}

const liveParty = async (tx: Tx, id: string) => {
  const [row] = await tx.select(columns).from(clients).where(and(eq(clients.id, id), isNull(clients.deletedAt))).for('update');
  if (!row) throw new ApiError('Party not found', 404);
  return row;
};

async function change(userId: string, id: string, values: Partial<typeof clients.$inferInsert>): Promise<Party> {
  return db.transaction(async (tx) => {
    const before = await liveParty(tx, id);
    if (values.name) await assertNameFree(tx, values.name, id);
    const [row] = await tx.update(clients).set(values).where(eq(clients.id, id)).returning(columns);
    await audit({ userId, action: 'update', entity: 'clients', entityId: id, before, after: values }, tx);
    return toParty(row);
  }).catch(duplicate);
}

export async function updateParty(userId: string, id: string, input: PartyInput) {
  assertId(id, 'Party');
  return change(userId, id, clean(input));
}

/** Off = it stays wherever it already is, but cannot be picked for something new. */
export async function setPartyActive(userId: string, id: string, isActive: boolean) {
  assertId(id, 'Party');
  return change(userId, id, { isActive });
}

export async function removeParty(userId: string, id: string) {
  assertId(id, 'Party');
  await db.transaction(async (tx) => {
    const before = await liveParty(tx, id);
    const [used] = await tx.select({ id: challans.id }).from(challans).where(and(eq(challans.clientId, id), isNull(challans.deletedAt))).limit(1);
    if (used) throw new ApiError('This party has challans, so it cannot be deleted', 409);
    await tx.update(clients).set({ deletedAt: new Date(), deletedBy: userId }).where(eq(clients.id, id));
    await audit({ userId, action: 'delete', entity: 'clients', entityId: id, before }, tx);
  });
}
