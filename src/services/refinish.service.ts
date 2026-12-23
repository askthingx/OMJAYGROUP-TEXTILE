import 'server-only';
import { randomUUID } from 'node:crypto';
import { and, desc, eq, gte, ilike, inArray, isNull, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db, type Tx } from '@/db';
import { challanItems, challans, clients, designs, reasons, refinishes, refinishItems, refinishMovements, users } from '@/db/schema';
import type { Access } from '@/lib/access';
import { ApiError, assertId } from '@/lib/api';
import { dayEnd, dayStart } from '@/lib/dates';
import { REFINISH_STATUSES, type RefinishStatus } from '@/lib/permissions';
import { isDate, isUuid, likeLiteral } from '@/lib/rules';
import { audit } from './audit.service';
import { cleanCustom, insertNumbered } from './number.service';
import { signPhoto } from './r2.service';
import { reasonId } from './reason.service';

export interface Refinish {
  id: string;
  refinish_no: string;
  status: RefinishStatus;
  created_at: string;
  party: { id: string; name: string; mobile: string };
  challan: { id: string; challan_no: string };
  /** Set when this refinish was started from an earlier refinish rather than straight from the challan. */
  source: { id: string; refinish_no: string } | null;
  /** Another refinish was created using this one as ITS source — this one is now locked. */
  used_as_source: boolean;
  /** `status` is THIS design's own; the refinish's status is the slowest design's. */
  items: { design_id: string; design_no: string; pieces: number; status: RefinishStatus; thumbUrl: string | null; photoUrl: string | null }[];
  total_pieces: number;
  /** How many times a status was undone. */
  reverse_count: number;
  /** Why the pieces came back. */
  reason: string | null;
  /** A free note typed when it was created. */
  notes: string | null;
}

export interface RefinishInput {
  partyId?: unknown;
  /** Start from the party's challan... */
  challanId?: unknown;
  /** ...or from one of the party's earlier refinishes (then the challan is taken from it). */
  sourceRefinishId?: unknown;
  /** Typed by hand; empty = automatic. */
  refinishNo?: unknown;
  /** Why the pieces came back (required when creating). */
  reason?: unknown;
  notes?: unknown;
  items?: unknown;
}

const statusOf = (i: { pieces: number; completed: number; delivered: number }): RefinishStatus =>
  i.delivered >= i.pieces ? 'delivered' : i.completed >= i.pieces ? 'completed' : 'received';
const slowest = (list: RefinishStatus[]) => REFINISH_STATUSES[Math.min(...list.map((s) => REFINISH_STATUSES.indexOf(s)))] ?? 'received';

/** Everything the screens show about the refinishes matching `where`, newest first. */
async function readRefinishes(where: SQL | undefined): Promise<Refinish[]> {
  const parent = alias(refinishes, 'parent');
  const heads = await db.select({
    id: refinishes.id, refinish_no: refinishes.refinishNo, createdAt: refinishes.createdAt, notes: refinishes.notes, reason: reasons.label,
    partyId: clients.id, partyName: clients.name, partyMobile: clients.mobile, challanId: challans.id, challanNo: challans.challanNo,
    parentId: parent.id, parentNo: parent.refinishNo,
  }).from(refinishes)
    .innerJoin(challans, eq(challans.id, refinishes.challanId))
    .innerJoin(clients, eq(clients.id, challans.clientId))
    .innerJoin(reasons, eq(reasons.id, refinishes.reasonId))
    .leftJoin(parent, eq(parent.id, refinishes.parentId))
    .where(and(isNull(refinishes.deletedAt), where))
    .orderBy(desc(refinishes.createdAt));
  if (heads.length === 0) return [];
  const ids = heads.map((h) => h.id);

  const [lines, undos, children] = await Promise.all([
    db.select({
      refinishId: refinishItems.refinishId, pieces: refinishItems.pieces, completed: refinishItems.completedPieces, delivered: refinishItems.deliveredPieces,
      design_id: designs.id, design_no: designs.designNo, photoKey: designs.photoKey, thumbKey: designs.thumbKey,
    }).from(refinishItems)
      .innerJoin(challanItems, eq(challanItems.id, refinishItems.challanItemId))
      .innerJoin(designs, eq(designs.id, challanItems.designId))
      .where(and(inArray(refinishItems.refinishId, ids), isNull(refinishItems.deletedAt))),
    db.select({ refinishId: refinishItems.refinishId }).from(refinishMovements)
      .innerJoin(refinishItems, eq(refinishItems.id, refinishMovements.refinishItemId))
      .where(and(inArray(refinishItems.refinishId, ids), eq(refinishMovements.kind, 'undo'))),
    db.select({ parentId: refinishes.parentId }).from(refinishes).where(and(inArray(refinishes.parentId, ids), isNull(refinishes.deletedAt))),
  ]);
  const signed = new Map<string, Awaited<ReturnType<typeof signPhoto>>>();
  await Promise.all([...new Map(lines.map((l) => [l.design_id, l])).values()]
    .map(async (l) => signed.set(l.design_id, await signPhoto(l.photoKey, l.thumbKey))));
  const linesOf = Map.groupBy(lines, (l) => l.refinishId);
  const used = new Set(children.map((c) => c.parentId));

  return heads.map((h) => {
    const items = (linesOf.get(h.id) ?? []).map((l) => ({
      design_id: l.design_id, design_no: l.design_no, pieces: l.pieces, status: statusOf(l), ...signed.get(l.design_id)!,
    })).sort((a, b) => a.design_no.localeCompare(b.design_no, undefined, { numeric: true }));
    return {
      id: h.id, refinish_no: h.refinish_no, status: slowest(items.map((i) => i.status)), created_at: h.createdAt.toISOString(),
      party: { id: h.partyId, name: h.partyName, mobile: h.partyMobile }, challan: { id: h.challanId, challan_no: h.challanNo },
      source: h.parentId ? { id: h.parentId, refinish_no: h.parentNo! } : null, used_as_source: used.has(h.id),
      items, total_pieces: items.reduce((a, i) => a + i.pieces, 0),
      reverse_count: undos.filter((u) => u.refinishId === h.id).length, reason: h.reason, notes: h.notes,
    };
  });
}

export async function listRefinishes(opts: {
  search?: string; page: number; pageSize?: number; from?: string; to?: string; status?: string; partyId?: string;
  /** 'none' = started from a challan, 'refinish' = started from an earlier refinish. */
  source?: string;
  challanIds?: string[];
}) {
  const filters: (SQL | undefined)[] = [];
  if (opts.partyId && isUuid(opts.partyId)) filters.push(eq(challans.clientId, opts.partyId));
  if (opts.challanIds) filters.push(opts.challanIds.length ? inArray(refinishes.challanId, opts.challanIds) : sql`false`);
  if (opts.source === 'none') filters.push(isNull(refinishes.parentId));
  if (opts.source === 'refinish') filters.push(sql`${refinishes.parentId} is not null`);
  if (opts.from && isDate(opts.from)) filters.push(gte(refinishes.createdAt, dayStart(opts.from)));
  if (opts.to && isDate(opts.to)) filters.push(lte(refinishes.createdAt, dayEnd(opts.to)));
  if (opts.search) {
    const like = `%${likeLiteral(opts.search)}%`;
    filters.push(or(ilike(refinishes.refinishNo, like), ilike(challans.challanNo, like), ilike(clients.name, like), ilike(clients.mobile, like)));
  }
  let rows = await readRefinishes(and(...filters));
  if (opts.status) rows = rows.filter((r) => r.status === opts.status);

  if (!opts.pageSize) return { refinish: rows, total: rows.length, page: 1, pageSize: rows.length };
  const from = (opts.page - 1) * opts.pageSize;
  return { refinish: rows.slice(from, from + opts.pageSize), total: rows.length, page: opts.page, pageSize: opts.pageSize };
}

async function getRefinish(id: string): Promise<Refinish> {
  const [row] = await readRefinishes(eq(refinishes.id, id));
  if (!row) throw new ApiError('Refinish not found', 404);
  return row;
}

/**
 * A refinish starts from a party's challan or an earlier refinish of that party. Each design and quantity
 * must fit inside what that source held. A new one can only start from a finished challan or a delivered
 * refinish (`finishedOnly`).
 */
async function cleanLines(tx: Tx, input: RefinishInput, finishedOnly: boolean) {
  const partyId = input.partyId;
  if (!partyId) throw new ApiError('Select a party');
  if (!isUuid(partyId)) throw new ApiError('Party not found', 404);
  const items = (Array.isArray(input.items) ? (input.items as { designId?: unknown; pieces?: unknown }[]) : [])
    .map((i) => ({ designId: String(i.designId ?? ''), pieces: Number(i.pieces) }));
  if (items.some((i) => !isUuid(i.designId))) throw new ApiError('A selected design is not in this challan');
  if (items.length === 0) throw new ApiError('Select at least one design');
  if (new Set(items.map((i) => i.designId)).size !== items.length) throw new ApiError('A design is added twice');

  let challanId: string;
  let parentId: string | null = null;
  let cap: Map<string, { max: number; challanItemId: string; parentItemId: string | null }>;
  if (input.sourceRefinishId) {
    const id = input.sourceRefinishId;
    const notFound = () => new ApiError('Refinish not found for this party', 404);
    if (!isUuid(id)) throw notFound();
    const [source] = await tx.select({ challanId: refinishes.challanId, clientId: challans.clientId }).from(refinishes)
      .innerJoin(challans, eq(challans.id, refinishes.challanId))
      .where(and(eq(refinishes.id, id), isNull(refinishes.deletedAt))).for('update');
    if (!source || source.clientId !== partyId) throw notFound();
    const lines = await tx.select({
      id: refinishItems.id, pieces: refinishItems.pieces, delivered: refinishItems.deliveredPieces, challanItemId: refinishItems.challanItemId, designId: challanItems.designId,
    }).from(refinishItems).innerJoin(challanItems, eq(challanItems.id, refinishItems.challanItemId))
      .where(and(eq(refinishItems.refinishId, id), isNull(refinishItems.deletedAt)));
    if (finishedOnly && lines.some((l) => l.delivered < l.pieces)) throw new ApiError('Pick a refinish that is already delivered');
    cap = new Map(lines.map((l) => [l.designId, { max: l.pieces, challanItemId: l.challanItemId, parentItemId: l.id }]));
    challanId = source.challanId;
    parentId = id;
  } else {
    const id = input.challanId;
    const notFound = () => new ApiError('Challan not found for this party', 404);
    if (!id) throw new ApiError('Select a challan');
    if (!isUuid(id)) throw notFound();
    const [challan] = await tx.select({ clientId: challans.clientId, completedAt: challans.completedAt }).from(challans)
      .where(and(eq(challans.id, id), isNull(challans.deletedAt))).for('update');
    if (!challan || challan.clientId !== partyId) throw notFound();
    if (finishedOnly && !challan.completedAt) throw new ApiError('Pick a challan that has finished every step');
    const lines = await tx.select({ id: challanItems.id, pieces: challanItems.pieces, designId: challanItems.designId }).from(challanItems)
      .where(and(eq(challanItems.challanId, id), isNull(challanItems.deletedAt)));
    cap = new Map(lines.map((l) => [l.designId, { max: l.pieces, challanItemId: l.id, parentItemId: null }]));
    challanId = id;
  }

  const from = parentId ? 'refinish' : 'challan';
  const lines = items.map((i) => {
    const line = cap.get(i.designId);
    if (!line) throw new ApiError(`A selected design is not in this ${from}`);
    if (!Number.isInteger(i.pieces) || i.pieces < 1) throw new ApiError('Pieces must be a whole number of 1 or more');
    if (i.pieces > line.max) throw new ApiError(`This design had only ${line.max} pieces in the ${from}`);
    return { challanItemId: line.challanItemId, parentItemId: line.parentItemId, pieces: i.pieces };
  });
  return { lines, challanId, parentId };
}

const cleanReason = (raw: unknown) => {
  const reason = String(raw ?? '').trim().slice(0, 80);
  if (!reason) throw new ApiError('Select why the pieces came back');
  return reason;
};
const cleanNotes = (raw: unknown) => String(raw ?? '').trim().slice(0, 1000) || null;

export async function createRefinish(access: Access, input: RefinishInput): Promise<Refinish> {
  const reason = cleanReason(input.reason);
  const kind = input.sourceRefinishId ? 'fromrf' : 'refinish';
  const id = await insertNumbered(kind, cleanCustom(input.refinishNo), async (tx, refinishNo) => {
    const { lines, challanId, parentId } = await cleanLines(tx, input, true);
    const [{ id }] = await tx.insert(refinishes).values({
      refinishNo, challanId, parentId, reasonId: await reasonId(tx, 'refinish', reason), notes: cleanNotes(input.notes),
      requestId: randomUUID(), createdBy: access.userId,
    }).returning({ id: refinishes.id });
    await tx.insert(refinishItems).values(lines.map((l) => ({ refinishId: id, ...l })));
    await audit({ userId: access.userId, action: 'create', entity: 'refinishes', entityId: id, after: { refinishNo, reason, lines } }, tx);
    return id;
  });
  return getRefinish(id);
}

/** Locks the refinish; its live lines with their status. */
async function lockRefinish(tx: Tx, id: string) {
  const [head] = await tx.select().from(refinishes).where(and(eq(refinishes.id, id), isNull(refinishes.deletedAt))).for('update');
  if (!head) throw new ApiError('Refinish not found', 404);
  const lines = await tx.select({
    id: refinishItems.id, pieces: refinishItems.pieces, completed: refinishItems.completedPieces, delivered: refinishItems.deliveredPieces, designId: challanItems.designId,
  }).from(refinishItems).innerJoin(challanItems, eq(challanItems.id, refinishItems.challanItemId))
    .where(and(eq(refinishItems.refinishId, id), isNull(refinishItems.deletedAt)));
  return { head, lines: lines.map((l) => ({ ...l, status: statusOf(l) })) };
}

/** While it is still "received" the number, the reason, the notes and the designs with their quantities can change. */
export async function updateRefinish(access: Access, id: string, input: RefinishInput): Promise<Refinish> {
  assertId(id, 'Refinish');
  const newNo = cleanCustom(input.refinishNo);
  const taken = () => new ApiError('This number is already used. Please choose another.', 409);
  await db.transaction(async (tx) => {
    const { head, lines: current } = await lockRefinish(tx, id);
    if (current.some((l) => l.status !== 'received')) throw new ApiError('This refinish is already in progress, so it cannot be changed', 409);
    const [challan] = await tx.select({ clientId: challans.clientId }).from(challans).where(eq(challans.id, head.challanId));
    const { lines } = await cleanLines(tx, { partyId: challan.clientId, challanId: head.challanId, sourceRefinishId: head.parentId, items: input.items }, false);
    if (newNo && newNo !== head.refinishNo) {
      const [clash] = await tx.select({ id: refinishes.id }).from(refinishes).where(and(eq(refinishes.refinishNo, newNo), ne(refinishes.id, id), isNull(refinishes.deletedAt)));
      if (clash) throw taken();
    }
    // A reason and notes that were not sent stay as they are; a sent reason cannot be blank.
    await tx.update(refinishes).set({
      refinishNo: newNo ?? head.refinishNo,
      reasonId: input.reason === undefined ? head.reasonId : await reasonId(tx, 'refinish', cleanReason(input.reason)),
      notes: input.notes === undefined ? head.notes : cleanNotes(input.notes),
      version: head.version + 1,
    }).where(eq(refinishes.id, id));
    await tx.update(refinishItems).set({ deletedAt: new Date(), deletedBy: access.userId }).where(and(eq(refinishItems.refinishId, id), isNull(refinishItems.deletedAt)));
    await tx.insert(refinishItems).values(lines.map((l) => ({ refinishId: id, ...l })));
    await audit({ userId: access.userId, action: 'update', entity: 'refinishes', entityId: id, before: { head, lines: current }, after: { lines } }, tx);
  });
  return getRefinish(id);
}

/** Another refinish was built from THIS one — it must stay exactly as delivered. */
async function assertNotUsedAsSource(tx: Tx, id: string, verb: 'deleted' | 'changed') {
  const [row] = await tx.select({ id: refinishes.id }).from(refinishes).where(and(eq(refinishes.parentId, id), isNull(refinishes.deletedAt))).limit(1);
  if (row) throw new ApiError(`Another refinish was created from this one, so it cannot be ${verb}`, 409);
}

/**
 * Soft delete. An admin can delete any refinish. Others: not one made from an earlier refinish once it is
 * completed, not one something else was built from, and not a delivered one.
 */
export async function removeRefinish(access: Access, id: string) {
  assertId(id, 'Refinish');
  await db.transaction(async (tx) => {
    const { head, lines } = await lockRefinish(tx, id);
    if (!access.isAdmin) {
      if (head.parentId && lines.some((l) => l.status !== 'received')) {
        throw new ApiError('This refinish was created from an earlier refinish and is already completed, so it cannot be deleted', 409);
      }
      await assertNotUsedAsSource(tx, id, 'deleted');
      if (lines.some((l) => l.status === 'delivered')) throw new ApiError('Only an admin can delete a delivered refinish', 403);
    }
    await tx.update(refinishes).set({ deletedAt: new Date(), deletedBy: access.userId }).where(eq(refinishes.id, id));
    await audit({ userId: access.userId, action: 'delete', entity: 'refinishes', entityId: id, before: head }, tx);
  });
}

/**
 * received -> completed -> delivered, and back, for one design (`designId`) or, without one, every design at
 * the slowest status ("All"). Same rules as a challan step: permission, reason to undo, optional remark.
 */
export async function moveRefinish(access: Access, id: string, input: { dir?: unknown; expected?: unknown; reason?: unknown; designId?: unknown }): Promise<Refinish> {
  assertId(id, 'Refinish');
  const { dir } = input;
  const expected = input.expected as RefinishStatus;
  if (dir !== 'forward' && dir !== 'reverse') throw new ApiError('Invalid action');
  if (!REFINISH_STATUSES.includes(expected)) throw new ApiError('Invalid status');
  const designId = input.designId ? String(input.designId) : null;
  if (designId && !isUuid(designId)) throw new ApiError('Design not found', 404);
  if (!access.perms[dir === 'forward' ? 'can_advance_refinish' : 'can_reverse_refinish']) throw new ApiError('You do not have permission for this', 403);
  const reason = String(input.reason ?? '').trim().slice(0, 200);
  if (dir === 'reverse' && !reason) throw new ApiError('Tell us why you are undoing this');
  const to = REFINISH_STATUSES[REFINISH_STATUSES.indexOf(expected) + (dir === 'forward' ? 1 : -1)];
  if (!to) throw new ApiError(dir === 'forward' ? 'Already delivered' : 'Nothing to undo', 409);

  await db.transaction(async (tx) => {
    const { head, lines } = await lockRefinish(tx, id);
    if (dir === 'reverse') await assertNotUsedAsSource(tx, id, 'changed');
    const moving = lines.filter((l) => l.status === expected && (!designId || l.designId === designId));
    if (moving.length === 0) throw new ApiError('Someone else just changed this. Please refresh and try again.', 409);
    const itemIds = moving.map((l) => l.id);
    const requestId = randomUUID();

    // A movement is recorded against the status that was done (forward) or taken back (undo).
    const done = dir === 'forward' ? to : expected;
    const values = dir === 'forward' ? { reasonId: null, reversesId: new Map<string, string>() } : await (async () => {
      const reversal = alias(refinishMovements, 'reversal');
      const rows = await tx.select({ id: refinishMovements.id, itemId: refinishMovements.refinishItemId }).from(refinishMovements)
        .leftJoin(reversal, eq(reversal.reversesId, refinishMovements.id))
        .where(and(inArray(refinishMovements.refinishItemId, itemIds), eq(refinishMovements.kind, 'forward'), eq(refinishMovements.toStatus, done as 'completed' | 'delivered'), isNull(reversal.id)));
      return { reasonId: await reasonId(tx, 'undo', reason), reversesId: new Map(rows.map((r) => [r.itemId, r.id])) };
    })();
    await tx.insert(refinishMovements).values(moving.map((l) => ({
      refinishItemId: l.id, kind: dir === 'forward' ? 'forward' as const : 'undo' as const, toStatus: done as 'completed' | 'delivered', pieces: l.pieces,
      reasonId: values.reasonId, reversesId: values.reversesId.get(l.id) ?? null, note: reason || null, requestId, byUserId: access.userId,
    })));
    for (const l of moving) {
      await tx.update(refinishItems).set({ completedPieces: to === 'received' ? 0 : l.pieces, deliveredPieces: to === 'delivered' ? l.pieces : 0 })
        .where(eq(refinishItems.id, l.id));
    }
    await tx.update(refinishes).set({ version: head.version + 1 }).where(eq(refinishes.id, id));
  });
  return getRefinish(id);
}

export async function refinishHistory(id: string) {
  assertId(id, 'Refinish');
  const rows = await db.select({
    id: refinishMovements.id, kind: refinishMovements.kind, status: refinishMovements.toStatus, note: refinishMovements.note,
    at: refinishMovements.createdAt, by: users.name, designNo: designs.designNo,
  }).from(refinishMovements)
    .innerJoin(refinishItems, eq(refinishItems.id, refinishMovements.refinishItemId))
    .innerJoin(challanItems, eq(challanItems.id, refinishItems.challanItemId))
    .innerJoin(designs, eq(designs.id, challanItems.designId))
    .innerJoin(users, eq(users.id, refinishMovements.byUserId))
    .where(eq(refinishItems.refinishId, id))
    .orderBy(desc(refinishMovements.createdAt));
  return rows.map((r) => {
    const before = REFINISH_STATUSES[REFINISH_STATUSES.indexOf(r.status) - 1];
    const forward = r.kind === 'forward';
    return {
      id: r.id, action: forward ? 'forward' as const : 'reverse' as const, from_status: forward ? before : r.status,
      to_status: forward ? r.status : before, reason: r.note, created_at: r.at.toISOString(), design_no: r.designNo as string | null, by: r.by,
    };
  });
}

/** Pieces still pending: every refinish design not delivered yet, whichever day it came in. */
export async function pendingPieces() {
  const rows = await readRefinishes(undefined);
  return rows.reduce((a, r) => a + r.items.filter((i) => i.status !== 'delivered').reduce((b, i) => b + i.pieces, 0), 0);
}

export async function refinishStats(from: string, to: string, source?: 'none' | 'refinish') {
  const { refinish } = await listRefinishes({ page: 1, from, to, source });
  const out: Record<RefinishStatus, number> = { received: 0, completed: 0, delivered: 0 };
  for (const r of refinish) out[r.status] += 1;
  return out;
}

/** Days from raising each delivered refinish to its last delivery, for the Dashboard. */
export async function deliveryDays(ids: string[]) {
  if (ids.length === 0) return [];
  const rows = await db.select({
    created: refinishes.createdAt, done: sql<string>`max(${refinishMovements.createdAt})`,
  }).from(refinishMovements)
    .innerJoin(refinishItems, eq(refinishItems.id, refinishMovements.refinishItemId))
    .innerJoin(refinishes, eq(refinishes.id, refinishItems.refinishId))
    .where(and(inArray(refinishes.id, ids), eq(refinishMovements.toStatus, 'delivered'), eq(refinishMovements.kind, 'forward')))
    .groupBy(refinishes.id);
  return rows.map((r) => Math.max(0, (new Date(r.done).getTime() - r.created.getTime()) / 86_400_000));
}

