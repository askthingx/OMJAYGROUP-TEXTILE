import 'server-only';
import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, gte, ilike, inArray, isNotNull, isNull, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db, type Tx } from '@/db';
import {
  auditLog, challanItems, challanLabels, challans, clients, designs, fabrics, itemStepBalances, jobOrderItems, jobOrders, jobWorkers,
  labels, movements, refinishes, users,
} from '@/db/schema';
import type { Access } from '@/lib/access';
import { asCategory } from '@/lib/categories';
import { ApiError, assertId } from '@/lib/api';
import { istToday } from '@/lib/dates';
import { isJobGroup, type Job, type JobGroup } from '@/lib/jobwork';
import type { PermKey } from '@/lib/permissions';
import { isDate, isUuid, likeLiteral } from '@/lib/rules';
import { allStepIds, baseGroup, DEFAULT_STEP_CONFIG, flowOf, shownStepsOfSection, stageRangesFor, stepGroup, stepSection, totalSteps, undoBlockedByRefinish } from '@/lib/steps';
import { audit } from './audit.service';
import { resolveCustom } from './design.service';
import { saveChallanLabels, type Label } from './label.service';
import { cleanCustom, insertNumbered, nextNumber } from './number.service';
import { signPhoto } from './r2.service';
import { reasonId } from './reason.service';
import { readSettings } from './settings.service';

export interface ChallanItem {
  design_id: string;
  design_no: string;
  pieces: number;
  /** Per-piece rate typed on this challan; null = none entered (or the caller may not see rates). */
  rate: number | null;
  thumbUrl: string | null;
  photoUrl: string | null;
  /** Typed by name on the challan (no photo); not in the Designs tab. */
  is_custom: boolean;
  /** This line's category (1 to 4), else the design's own; null = none set. */
  category: number | null;
  /** How many steps THIS design has finished (0..10); the challan's own count is the slowest design's. */
  steps_done: number;
  /** Undo counts and step remarks of this design alone (same meaning as on the challan). */
  reverse_counts: Record<number, number>;
  remarks: Record<number, string>;
  /** How many times each step's remark was changed after it was written. */
  remark_edits: Record<number, number>;
  /** The fabric picked for this design line (null = none). */
  fabric: { id: string; name: string } | null;
  /** When each step this design has finished was done (ISO time), by step ID. */
  done_at: Record<number, string>;
  /** Main steps of this design given to a job worker, by main step key (machine, stitch, value_add). */
  jobs: Record<string, Job>;
}

export interface Challan {
  id: string;
  challan_no: string;
  challan_date: string;
  notes: string | null;
  steps_done: number;
  party: { id: string; name: string; mobile: string };
  items: ChallanItem[];
  total_pieces: number;
  /** Sum of pieces × rate over the designs that have a rate; null when no design has one. */
  total_amount: number | null;
  /** How many times each step number was undone, e.g. { 4: 2 }. */
  reverse_counts: Record<number, number>;
  /** The remark typed when each step was done (latest, only for steps still done). */
  remarks: Record<number, string>;
  remark_edits: Record<number, number>;
  /** A refinish has been raised against this challan — it can no longer be deleted or undone. */
  has_refinish: boolean;
  /** Labels put on the challan, in the order they were picked. */
  labels: Label[];
  /** A list row showing only some of the designs, because a stage card or category is picked. */
  partial?: boolean;
  /** When each step every design has finished was done (the latest design), by step ID. */
  done_at: Record<number, string>;
  /** Job work per main step (the first design that has it). */
  jobs: Record<string, Job>;
}

export interface ChallanInput {
  partyId?: unknown;
  /** `designId` for a design from the list, or `customName` for one typed by name (no photo). */
  items?: unknown;
  /** Label ids to put on the challan (replaces what it had). */
  labelIds?: unknown;
  notes?: unknown;
  challanDate?: unknown;
  /** Typed by hand; empty = automatic. */
  challanNo?: unknown;
}

type ItemInput = { designId?: unknown; customName?: unknown; pieces?: unknown; rate?: unknown; fabricId?: unknown; category?: unknown };

const CONFIG = DEFAULT_STEP_CONFIG;
const stepsDoneOf = (items: { steps_done: number }[]) => (items.length ? Math.min(...items.map((i) => i.steps_done)) : 0);

/** Where each challan line's pieces are: the lowest step still holding pieces. */
async function stepsOfItems(tx: Tx | typeof db, itemIds: string[]) {
  const rows = itemIds.length
    ? await tx.select().from(itemStepBalances).where(inArray(itemStepBalances.challanItemId, itemIds)).orderBy(asc(itemStepBalances.step))
    : [];
  const out = new Map<string, { step: number; pieces: number }>();
  for (const r of rows) if (!out.has(r.challanItemId)) out.set(r.challanItemId, { step: r.step, pieces: r.pieces });
  // Every piece lost (short / damaged): nothing is left to do.
  return (id: string) => out.get(id) ?? { step: totalSteps(CONFIG), pieces: 0 };
}

/** pieces × rate over the designs that have a rate (rounded to paise); null when none has one. */
const amountOf = (items: { pieces: number; rate: number | null }[]) => {
  const priced = items.filter((i) => i.rate !== null);
  return priced.length ? Math.round(priced.reduce((a, i) => a + i.pieces * (i.rate as number), 0) * 100) / 100 : null;
};

/** Everything the screens show about the challans matching `where`, newest first. */
async function readChallans(where: SQL | undefined): Promise<Challan[]> {
  const heads = await db.select({
    id: challans.id, challan_no: challans.challanNo, challan_date: challans.challanDate, notes: challans.notes,
    partyId: clients.id, partyName: clients.name, partyMobile: clients.mobile,
  }).from(challans).innerJoin(clients, eq(clients.id, challans.clientId))
    .where(and(isNull(challans.deletedAt), where))
    .orderBy(desc(challans.challanDate), desc(challans.createdAt));
  if (heads.length === 0) return [];
  const ids = heads.map((h) => h.id);

  const lines = await db.select({
    id: challanItems.id, challanId: challanItems.challanId, design_id: challanItems.designId, pieces: challanItems.pieces, rate: challanItems.rate,
    design_no: designs.designNo, photoKey: designs.photoKey, thumbKey: designs.thumbKey, is_custom: designs.isCustom, category: challanItems.category, designCategory: designs.category,
    fabricId: fabrics.id, fabricName: fabrics.name,
  }).from(challanItems)
    .innerJoin(designs, eq(designs.id, challanItems.designId))
    .leftJoin(fabrics, eq(fabrics.id, challanItems.fabricId))
    .where(and(inArray(challanItems.challanId, ids), isNull(challanItems.deletedAt)));
  const lineIds = lines.map((l) => l.id);

  const reversal = alias(movements, 'reversal');
  const [stepOf, moves, remarkEdits, refinished, labelRows, jobRows] = await Promise.all([
    stepsOfItems(db, lineIds),
    db.select({
      itemId: movements.challanItemId, kind: movements.kind, from: movements.fromStep, to: movements.toStep, note: movements.note,
      at: movements.createdAt, jobItemId: movements.jobOrderItemId, undone: sql<boolean>`${reversal.id} is not null`,
    }).from(movements).leftJoin(reversal, eq(reversal.reversesId, movements.id))
      .where(inArray(movements.challanItemId, lineIds)).orderBy(desc(movements.createdAt)),
    db.select({ challanId: auditLog.entityId, after: auditLog.after }).from(auditLog)
      .where(and(eq(auditLog.entity, 'challans'), eq(auditLog.action, 'edit_remark'), inArray(auditLog.entityId, ids))),
    db.select({ challanId: refinishes.challanId }).from(refinishes).where(and(inArray(refinishes.challanId, ids), isNull(refinishes.deletedAt))),
    db.select({ challanId: challanLabels.challanId, id: labels.id, name: labels.name, color: labels.color }).from(challanLabels)
      .innerJoin(labels, eq(labels.id, challanLabels.labelId))
      .where(and(inArray(challanLabels.challanId, ids), isNull(challanLabels.deletedAt), isNull(labels.deletedAt)))
      .orderBy(asc(challanLabels.position)),
    db.select({
      jobItemId: jobOrderItems.id, itemId: jobOrderItems.challanItemId, department: jobOrders.department, sentAt: jobOrders.createdAt,
      workerId: jobWorkers.id, name: jobWorkers.name, firm: jobWorkers.firmName,
    }).from(jobOrderItems)
      .innerJoin(jobOrders, eq(jobOrders.id, jobOrderItems.jobOrderId))
      .innerJoin(jobWorkers, eq(jobWorkers.id, jobOrders.jobWorkerId))
      .where(and(inArray(jobOrderItems.challanItemId, lineIds), isNull(jobOrderItems.deletedAt), isNull(jobOrders.deletedAt))),
  ]);

  // Sign each distinct design photo once, however many challans show it.
  const signed = new Map<string, Awaited<ReturnType<typeof signPhoto>>>();
  await Promise.all([...new Map(lines.map((l) => [l.design_id, l])).values()]
    .map(async (l) => signed.set(l.design_id, await signPhoto(l.photoKey, l.thumbKey))));

  const movesOf = Map.groupBy(moves, (m) => m.itemId);
  const linesOf = Map.groupBy(lines, (l) => l.challanId);
  const labelsOf = Map.groupBy(labelRows, (l) => l.challanId);
  const hasRefinish = new Set(refinished.map((r) => r.challanId));

  return heads.map((h) => {
    const edited: Record<string, Record<number, number>> = {};
    for (const e of remarkEdits) {
      if (e.challanId !== h.id) continue;
      const after = e.after as { stepNo: number; itemIds: string[] };
      for (const itemId of after.itemIds) {
        edited[itemId] ??= {};
        edited[itemId][after.stepNo] = (edited[itemId][after.stepNo] ?? 0) + 1;
      }
    }

    const items: ChallanItem[] = (linesOf.get(h.id) ?? []).map((l) => {
      const own = movesOf.get(l.id) ?? [];
      const steps_done = stepOf(l.id).step;
      const reverse_counts: Record<number, number> = {};
      const remarks: Record<number, string> = {};
      const done_at: Record<number, string> = {};
      const jobs: Record<string, Job> = {};
      for (const m of own) {
        if (m.kind === 'undo' && m.from !== null) reverse_counts[m.from] = (reverse_counts[m.from] ?? 0) + 1;
        // Only the steps that are done right now carry their date and remark.
        if (m.kind !== 'forward' || m.undone || m.to === null || m.to > steps_done) continue;
        done_at[m.to] = m.at.toISOString();
        if (m.note) remarks[m.to] = m.note;
      }
      for (const job of jobRows.filter((j) => j.itemId === l.id)) {
        const shown = shownStepsOfSection(CONFIG, job.department);
        const receive = own.find((m) => m.kind === 'forward' && !m.undone && m.jobItemId === job.jobItemId && m.to === (shown[1] ?? shown[0]));
        jobs[job.department] = { worker_id: job.workerId, name: job.name, firm: job.firm, sent_at: job.sentAt.toISOString(), received_at: receive?.at.toISOString() ?? null };
      }
      return {
        design_id: l.design_id, design_no: l.design_no, pieces: l.pieces, rate: l.rate === null ? null : Number(l.rate),
        ...signed.get(l.design_id)!, is_custom: l.is_custom, category: l.category ?? l.designCategory, steps_done, reverse_counts, remarks, remark_edits: edited[l.id] ?? {},
        fabric: l.fabricId ? { id: l.fabricId, name: l.fabricName! } : null, done_at, jobs,
      };
    }).sort((a, b) => a.design_no.localeCompare(b.design_no, undefined, { numeric: true }));

    // Challan level (the "All designs" view): an undo counts once per event (the most any design shows), a step's
    // remark is the first one found, a step's date is when the LAST design finished it.
    const steps_done = stepsDoneOf(items);
    const reverse_counts: Record<number, number> = {};
    const remarks: Record<number, string> = {};
    const remark_edits: Record<number, number> = {};
    const done_at: Record<number, string> = {};
    const jobs: Record<string, Job> = {};
    for (const i of items) {
      for (const [n, c] of Object.entries(i.reverse_counts)) reverse_counts[Number(n)] = Math.max(reverse_counts[Number(n)] ?? 0, c);
      for (const [n, c] of Object.entries(i.remark_edits)) remark_edits[Number(n)] = Math.max(remark_edits[Number(n)] ?? 0, c);
      for (const [n, text] of Object.entries(i.remarks)) if (Number(n) <= steps_done) remarks[Number(n)] ||= text;
      for (const [n, at] of Object.entries(i.done_at)) if (Number(n) <= steps_done && (!done_at[Number(n)] || at > done_at[Number(n)])) done_at[Number(n)] = at;
      for (const [g, j] of Object.entries(i.jobs)) jobs[g] ||= j;
    }
    return {
      id: h.id, challan_no: h.challan_no, challan_date: h.challan_date, notes: h.notes, steps_done,
      party: { id: h.partyId, name: h.partyName, mobile: h.partyMobile }, items,
      labels: (labelsOf.get(h.id) ?? []).map(({ id, name, color }) => ({ id, name, color })),
      done_at, jobs, total_pieces: items.reduce((a, i) => a + i.pieces, 0), total_amount: amountOf(items),
      reverse_counts, remarks, remark_edits, has_refinish: hasRefinish.has(h.id),
    };
  });
}

/** Rates are money: hide them from anyone who may not see them. */
export function withRates<T extends Challan | Challan[]>(data: T, show: boolean): T {
  if (show) return data;
  const strip = (c: Challan): Challan => ({ ...c, total_amount: null, items: c.items.map((i) => ({ ...i, rate: null })) });
  return (Array.isArray(data) ? data.map(strip) : strip(data as Challan)) as T;
}

export async function listChallans(opts: {
  search?: string; page: number; pageSize?: number; from?: string; to?: string; stage?: string; partyId?: string;
  /** Restrict to challans at these step counts (a worker who only sees their own department). */
  onlySteps?: number[] | null;
}) {
  const filters: (SQL | undefined)[] = [];
  if (opts.from && isDate(opts.from)) filters.push(gte(challans.challanDate, opts.from));
  if (opts.to && isDate(opts.to)) filters.push(lte(challans.challanDate, opts.to));
  if (opts.partyId) filters.push(isUuid(opts.partyId) ? eq(challans.clientId, opts.partyId) : sql`false`);
  if (opts.search) {
    const like = `%${likeLiteral(opts.search)}%`;
    const byDesign = db.select({ id: challanItems.challanId }).from(challanItems).innerJoin(designs, eq(designs.id, challanItems.designId))
      .where(and(ilike(designs.designNo, like), isNull(challanItems.deletedAt)));
    filters.push(or(ilike(challans.challanNo, like), ilike(clients.name, like), ilike(clients.mobile, like), inArray(challans.id, byDesign)));
  }
  let rows = await readChallans(and(...filters));

  const range = opts.stage ? stageRangesFor(CONFIG)[opts.stage] : undefined;
  const inRange = (step: number) => step >= range![0] && step <= range![1];
  if (opts.onlySteps) rows = rows.filter((c) => opts.onlySteps!.includes(c.steps_done) && (!range || inRange(c.steps_done)));
  // A challan with designs in different steps belongs to EVERY stage one of its designs is in.
  else if (range) rows = rows.filter((c) => c.items.some((i) => inRange(i.steps_done)));

  if (!opts.pageSize) return { challans: rows, total: rows.length, page: 1, pageSize: rows.length };
  const from = (opts.page - 1) * opts.pageSize;
  return { challans: rows.slice(from, from + opts.pageSize), total: rows.length, page: opts.page, pageSize: opts.pageSize };
}

export async function getChallan(id: string): Promise<Challan> {
  assertId(id, 'Challan');
  const [challan] = await readChallans(eq(challans.id, id));
  if (!challan) throw new ApiError('Challan not found', 404);
  return challan;
}

function cleanInput(input: ChallanInput) {
  const partyId = input.partyId;
  if (!partyId) throw new ApiError('Select a party');
  if (!isUuid(partyId)) throw new ApiError('Party not found', 404);
  const items = (Array.isArray(input.items) ? (input.items as ItemInput[]) : []).map((i) => ({
    designId: i.designId ? String(i.designId) : '',
    customName: i.customName === undefined || i.designId ? undefined : String(i.customName),
    pieces: Number(i.pieces),
    rate: i.rate === undefined || i.rate === null || String(i.rate).trim() === '' ? null : Math.round(Number(i.rate) * 100) / 100,
    fabricId: i.fabricId ? String(i.fabricId) : null,
    category: asCategory(i.category),
  }));
  if (items.length === 0) throw new ApiError('Add at least one design');
  for (const i of items) {
    if (i.customName === undefined) {
      if (!i.designId) throw new ApiError('Select a design in every row');
      if (!isUuid(i.designId)) throw new ApiError('A selected design was not found', 404);
    }
    if (!Number.isInteger(i.pieces) || i.pieces < 1 || i.pieces > 1_000_000) throw new ApiError('Pieces must be a whole number of 1 or more');
    if (i.rate !== null && (!Number.isFinite(i.rate) || i.rate < 0 || i.rate > 100_000_000)) throw new ApiError('Rate must be a number, 0 or more');
    if (i.fabricId && !isUuid(i.fabricId)) throw new ApiError('A selected fabric was not found', 404);
    if (i.category === null) throw new ApiError('Select a category for every design');
  }
  const labelIds = Array.from(new Set((Array.isArray(input.labelIds) ? input.labelIds : []).map(String))).slice(0, 30);
  if (labelIds.some((l) => !isUuid(l))) throw new ApiError('A selected label was not found', 404);
  const notes = String(input.notes ?? '').trim().slice(0, 1000) || null;
  if (input.challanDate && !isDate(input.challanDate)) throw new ApiError('The date is not valid');
  return { partyId, items, notes, challanDate: input.challanDate ? String(input.challanDate) : null, labelIds };
}

type Cleaned = ReturnType<typeof cleanInput>;

/** Items typed by name become hidden custom designs; the party, designs and fabrics must exist. */
async function resolveLines(tx: Tx, userId: string, c: Cleaned, requireActive: boolean) {
  const lines = [];
  for (const i of c.items) lines.push({ ...i, designId: i.customName === undefined ? i.designId : await resolveCustom(tx, userId, i.customName) });
  const designIds = lines.map((l) => l.designId);
  if (new Set(designIds).size !== designIds.length) throw new ApiError('A design is added twice');

  const [party] = await tx.select({ id: clients.id }).from(clients)
    .where(and(eq(clients.id, c.partyId), isNull(clients.deletedAt), requireActive ? eq(clients.isActive, true) : undefined));
  if (!party) throw new ApiError('Party not found', 404);
  const found = await tx.select({ id: designs.id }).from(designs)
    .where(and(inArray(designs.id, designIds), isNull(designs.deletedAt), requireActive ? eq(designs.isActive, true) : undefined));
  if (found.length !== designIds.length) throw new ApiError('A selected design was not found', 404);
  const fabricIds = [...new Set(lines.map((l) => l.fabricId).filter((f): f is string => !!f))];
  if (fabricIds.length) {
    const ok = await tx.select({ id: fabrics.id }).from(fabrics).where(and(inArray(fabrics.id, fabricIds), isNull(fabrics.deletedAt)));
    if (ok.length !== fabricIds.length) throw new ApiError('A selected fabric was not found', 404);
  }
  return lines;
}

const lineValues = (l: { pieces: number; rate: number | null; fabricId: string | null; category: number | null }, position: number) => ({
  pieces: l.pieces, rate: l.rate === null ? null : l.rate.toFixed(2), fabricId: l.fabricId, category: l.category, position,
});

export async function createChallan(access: Access, input: ChallanInput): Promise<Challan> {
  const c = cleanInput(input);
  const id = await insertNumbered('challan', cleanCustom(input.challanNo), async (tx, challanNo) => {
    const lines = await resolveLines(tx, access.userId, c, true);
    const [{ id }] = await tx.insert(challans).values({
      challanNo, clientId: c.partyId, notes: c.notes, challanDate: c.challanDate ?? istToday(), requestId: randomUUID(), createdBy: access.userId,
    }).returning({ id: challans.id });
    await tx.insert(challanItems).values(lines.map((l, position) => ({ challanId: id, designId: l.designId, ...lineValues(l, position) })));
    await saveChallanLabels(tx, access.userId, id, c.labelIds);
    await audit({ userId: access.userId, action: 'create', entity: 'challans', entityId: id, after: { challanNo, ...c } }, tx);
    return id;
  });
  return getChallan(id);
}

/** Locks the challan so two changes cannot run over each other; its live lines with their step. */
async function lockChallan(tx: Tx, id: string) {
  const [head] = await tx.select().from(challans).where(and(eq(challans.id, id), isNull(challans.deletedAt))).for('update');
  if (!head) throw new ApiError('Challan not found', 404);
  const lines = await tx.select({ id: challanItems.id, designId: challanItems.designId, pieces: challanItems.pieces, rate: challanItems.rate, designNo: designs.designNo })
    .from(challanItems).innerJoin(designs, eq(designs.id, challanItems.designId))
    .where(and(eq(challanItems.challanId, id), isNull(challanItems.deletedAt)));
  const stepOf = await stepsOfItems(tx, lines.map((l) => l.id));
  return { head, lines: lines.map((l) => ({ ...l, steps_done: stepOf(l.id).step, held: stepOf(l.id).pieces })) };
}

async function assertNoRefinish(tx: Tx, challanId: string, verb: 'deleted' | 'changed') {
  const [row] = await tx.select({ id: refinishes.id }).from(refinishes).where(and(eq(refinishes.challanId, challanId), isNull(refinishes.deletedAt))).limit(1);
  if (row) throw new ApiError(`A refinish was raised against this challan, so it cannot be ${verb}`, 409);
}

/**
 * Before any step is done the whole challan can be replaced (party, designs, pieces, rates). Once work has
 * started the number, party, date, notes and the pieces and rates of the SAME designs can change (not once a
 * refinish was raised against it); that edit is logged with the old and new numbers.
 */
export async function updateChallan(access: Access, id: string, input: ChallanInput): Promise<Challan> {
  assertId(id, 'Challan');
  const c = cleanInput(input);
  const renamed = cleanCustom(input.challanNo);
  await db.transaction(async (tx) => {
    const { head, lines: current } = await lockChallan(tx, id);
    if (renamed && renamed !== head.challanNo) {
      const [clash] = await tx.select({ id: challans.id }).from(challans).where(and(eq(challans.challanNo, renamed), ne(challans.id, id), isNull(challans.deletedAt)));
      if (clash) throw new ApiError('This number is already used. Please choose another.', 409);
    }
    const lines = await resolveLines(tx, access.userId, c, false);
    const started = current.some((l) => l.steps_done > 0);
    const byDesign = new Map(current.map((l) => [l.designId, l]));
    const changes: string[] = [];

    if (started) {
      if (current.length !== lines.length || lines.some((l) => !byDesign.has(l.designId))) {
        throw new ApiError('Work has started, so designs cannot be added or removed. Change their pieces and rates instead', 409);
      }
      await assertNoRefinish(tx, id, 'changed');
    }

    for (const [position, l] of lines.entries()) {
      const old = byDesign.get(l.designId);
      if (!old) {
        await tx.insert(challanItems).values({ challanId: id, designId: l.designId, ...lineValues(l, position) });
        continue;
      }
      if (started && old.pieces !== l.pieces) {
        if (old.steps_done >= totalSteps(CONFIG)) throw new ApiError('A design that is completed cannot have its pieces changed', 409);
        if (old.held !== old.pieces) throw new ApiError('Some pieces of this design are recorded as short, so its pieces cannot be changed', 409);
        changes.push(`${old.designNo}: ${old.pieces} → ${l.pieces} pcs`);
        // Every step moved the whole line, so the recorded moves follow the corrected count.
        await tx.update(movements).set({ pieces: l.pieces }).where(eq(movements.challanItemId, old.id));
        await tx.update(jobOrderItems).set({ piecesSent: l.pieces }).where(eq(jobOrderItems.challanItemId, old.id));
      }
      const rate = old.rate === null ? null : Number(old.rate);
      if (started && rate !== l.rate) changes.push(`${old.designNo}: rate ${rate ?? '–'} → ${l.rate ?? '–'}`);
      await tx.update(challanItems).set(lineValues(l, position)).where(eq(challanItems.id, old.id));
    }
    const kept = new Set(lines.map((l) => l.designId));
    const removed = current.filter((l) => !kept.has(l.designId)).map((l) => l.id);
    if (removed.length) {
      await tx.update(challanItems).set({ deletedAt: new Date(), deletedBy: access.userId }).where(inArray(challanItems.id, removed));
    }

    await tx.update(challans).set({
      challanNo: renamed ?? head.challanNo, clientId: c.partyId, notes: c.notes, challanDate: c.challanDate ?? head.challanDate, version: head.version + 1,
    }).where(eq(challans.id, id));
    await saveChallanLabels(tx, access.userId, id, c.labelIds);
    await audit({ userId: access.userId, action: 'update', entity: 'challans', entityId: id, before: { head, lines: current }, after: c }, tx);
    if (changes.length) {
      await audit({ userId: access.userId, action: 'edit', entity: 'challans', entityId: id, after: { stepNo: stepsDoneOf(current), note: changes.join('; ') } }, tx);
    }
  });
  return getChallan(id);
}

/** Soft delete: the history stays. A delivered challan can only be removed by an admin. */
export async function removeChallan(access: Access, id: string) {
  assertId(id, 'Challan');
  await db.transaction(async (tx) => {
    const { head, lines } = await lockChallan(tx, id);
    if (!access.isAdmin && lines.some((l) => l.steps_done >= totalSteps(CONFIG))) throw new ApiError('Only an admin can delete a delivered challan', 403);
    // An admin can delete any challan, even one a refinish was raised against.
    if (!access.isAdmin) await assertNoRefinish(tx, id, 'deleted');
    await tx.update(challans).set({ deletedAt: new Date(), deletedBy: access.userId }).where(eq(challans.id, id));
    await audit({ userId: access.userId, action: 'delete', entity: 'challans', entityId: id, before: head }, tx);
  });
}

/** Job work of one move: sending creates the order, undoing the sending takes its lines back. */
async function sendJob(tx: Tx, access: Access, challanId: string, department: JobGroup, workerId: string, lines: { id: string; held: number }[]) {
  const [worker] = await tx.select({ departments: jobWorkers.departments }).from(jobWorkers)
    .where(and(eq(jobWorkers.id, workerId), eq(jobWorkers.isActive, true), isNull(jobWorkers.deletedAt)));
  if (!worker?.departments.includes(department)) throw new ApiError('This person cannot do this step', 409);
  const dueDays = (await readSettings())?.jobWorkDueDays ?? 7;
  const sentOn = istToday();
  const dueOn = new Date(Date.parse(`${sentOn}T00:00:00Z`) + dueDays * 86_400_000).toISOString().slice(0, 10);
  const [order] = await tx.insert(jobOrders).values({
    jobNo: await nextNumber('job', tx), challanId, jobWorkerId: workerId, department, sentOn, dueOn, requestId: randomUUID(), createdBy: access.userId,
  }).returning({ id: jobOrders.id });
  const rows = await tx.insert(jobOrderItems).values(lines.map((l) => ({ jobOrderId: order.id, challanItemId: l.id, piecesSent: l.held })))
    .returning({ id: jobOrderItems.id, itemId: jobOrderItems.challanItemId });
  return new Map(rows.map((r) => [r.itemId, r.id]));
}

/** The open job lines of one main step, by challan line. */
async function jobLines(tx: Tx, itemIds: string[], department: JobGroup) {
  const rows = await tx.select({ id: jobOrderItems.id, itemId: jobOrderItems.challanItemId }).from(jobOrderItems)
    .innerJoin(jobOrders, eq(jobOrders.id, jobOrderItems.jobOrderId))
    .where(and(inArray(jobOrderItems.challanItemId, itemIds), isNull(jobOrderItems.deletedAt), eq(jobOrders.department, department)));
  return new Map(rows.map((r) => [r.itemId, r.id]));
}

/**
 * Move a design (`designId`) or, without one, every design at the slowest step ("All") one step forward or
 * back. `expected` is the step those designs were at when the caller looked.
 *   forward: needs "Do step" on the NEXT step's group (expected + 1)
 *   reverse: needs "Reverse" on the step being undone (expected), and a reason
 * If somebody else moved the challan meanwhile, `expected` no longer matches and the move is refused.
 */
export async function moveChallan(access: Access, id: string, input: {
  dir?: unknown; expected?: unknown; reason?: unknown; designId?: unknown;
  /** Doing the FIRST step of Production / Stitch / Value Add as job work: the job worker it is sent to. */
  jobWorkerId?: unknown;
}): Promise<Challan> {
  assertId(id, 'Challan');
  const { dir } = input;
  const expected = Number(input.expected);
  if (dir !== 'forward' && dir !== 'reverse') throw new ApiError('Invalid action');
  const designId = input.designId ? String(input.designId) : null;
  if (designId && !isUuid(designId)) throw new ApiError('Design not found', 404);
  const flow = flowOf(CONFIG);
  if (!Number.isInteger(expected) || expected < 0 || expected > flow.length) throw new ApiError('Invalid step');
  const stepNo = dir === 'forward' ? flow[expected] ?? 0 : flow[expected - 1] ?? 0;
  if (stepNo < 1) throw new ApiError(dir === 'forward' ? 'All steps are already done' : 'Nothing to undo');
  const key = `can_${dir === 'forward' ? 'add' : 'reverse'}_${stepGroup(CONFIG, stepNo)}` as PermKey;
  if (!access.perms[key]) throw new ApiError('You do not have permission for this step', 403);

  // Undo needs a reason; a normal step may carry a short remark.
  const reason = String(input.reason ?? '').trim().slice(0, 200);
  if (dir === 'reverse' && !reason) throw new ApiError('Tell us why you are undoing this step');

  // Job work: sending = doing the main step's FIRST step with a job worker; receiving = doing the step right after it.
  const section = stepSection(CONFIG, stepNo);
  const base = baseGroup(CONFIG, section);
  const shown = shownStepsOfSection(CONFIG, section);
  const job = isJobGroup(base) && shown.length > 0 ? { base, first: shown[0], receive: shown[1] ?? shown[0] } : null;
  const jobWorkerId = input.jobWorkerId ? String(input.jobWorkerId) : null;
  if (jobWorkerId) {
    if (dir !== 'forward' || !job || stepNo !== job.first) throw new ApiError('This step cannot be given as job work');
    assertId(jobWorkerId, 'Job worker');
  }

  await db.transaction(async (tx) => {
    const { head, lines } = await lockChallan(tx, id);
    if (dir === 'reverse' && undoBlockedByRefinish(CONFIG, true, stepNo, access.isAdmin)) await assertNoRefinish(tx, id, 'changed');
    const moving = lines.filter((l) => l.steps_done === expected && l.held > 0 && (!designId || l.designId === designId));
    if (moving.length === 0) throw new ApiError('Someone else just changed this challan. Please refresh and try again.', 409);
    const itemIds = moving.map((l) => l.id);
    const requestId = randomUUID();

    if (dir === 'forward') {
      let jobItems = new Map<string, string>();
      if (jobWorkerId && job) jobItems = await sendJob(tx, access, id, job.base, jobWorkerId, moving);
      else if (job && stepNo === job.receive && stepNo !== job.first) jobItems = await jobLines(tx, itemIds, job.base);
      await tx.insert(movements).values(moving.map((l) => ({
        challanItemId: l.id, kind: 'forward' as const, fromStep: expected, toStep: expected + 1, pieces: l.held,
        jobOrderItemId: jobItems.get(l.id) ?? null, note: reason || null, requestId, byUserId: access.userId,
      })));
    } else {
      const reversal = alias(movements, 'reversal');
      const done = await tx.select({ id: movements.id, itemId: movements.challanItemId }).from(movements)
        .leftJoin(reversal, eq(reversal.reversesId, movements.id))
        .where(and(inArray(movements.challanItemId, itemIds), eq(movements.kind, 'forward'), eq(movements.toStep, expected), isNull(reversal.id)))
        .orderBy(desc(movements.createdAt));
      const why = await reasonId(tx, 'undo', reason);
      await tx.insert(movements).values(moving.map((l) => ({
        challanItemId: l.id, kind: 'undo' as const, fromStep: expected, toStep: expected - 1, pieces: l.held,
        reversesId: done.find((d) => d.itemId === l.id)!.id, reasonId: why, note: reason, requestId, byUserId: access.userId,
      })));
      if (job && stepNo === job.first) {
        const sent = [...(await jobLines(tx, itemIds, job.base)).values()];
        if (sent.length) await tx.update(jobOrderItems).set({ deletedAt: new Date(), deletedBy: access.userId }).where(inArray(jobOrderItems.id, sent));
      }
    }

    const after = lines.map((l) => (itemIds.includes(l.id) ? expected + (dir === 'forward' ? 1 : -1) : l.steps_done));
    const complete = after.every((step) => step >= flow.length);
    await tx.update(challans).set({ completedAt: complete ? new Date() : null, version: head.version + 1 }).where(eq(challans.id, id));
  });
  return getChallan(id);
}

/**
 * Change (or clear) the remark of a step that is already done. Needs the "Edit remark" challan right.
 * No `designId` = every design that has done the step. The change is logged.
 */
export async function editRemark(access: Access, id: string, input: { stepNo?: unknown; remark?: unknown; designId?: unknown }): Promise<Challan> {
  assertId(id, 'Challan');
  const stepNo = Number(input.stepNo);
  if (!Number.isInteger(stepNo) || !allStepIds(CONFIG).includes(stepNo)) throw new ApiError('Invalid step');
  if (!access.perms.can_remark_challan) throw new ApiError('You do not have permission to edit remarks', 403);
  const designId = input.designId ? String(input.designId) : null;
  if (designId && !isUuid(designId)) throw new ApiError('Design not found', 404);
  const remark = String(input.remark ?? '').trim().slice(0, 200);

  await db.transaction(async (tx) => {
    const { lines } = await lockChallan(tx, id);
    const targets = lines.filter((l) => l.steps_done >= stepNo && (!designId || l.designId === designId));
    if (targets.length === 0) throw new ApiError('That step is not done yet', 409);
    const rows = await tx.select({ id: movements.id, itemId: movements.challanItemId, note: movements.note }).from(movements)
      .where(and(inArray(movements.challanItemId, targets.map((l) => l.id)), eq(movements.kind, 'forward'), eq(movements.toStep, stepNo)))
      .orderBy(desc(movements.createdAt));
    // The newest "do" of this step for each design.
    const latest = targets.map((l) => rows.find((r) => r.itemId === l.id)).filter((r) => r !== undefined);
    if (latest.length === 0) throw new ApiError('That step has no record to change', 404);
    await tx.update(movements).set({ note: remark || null }).where(inArray(movements.id, latest.map((r) => r.id)));
    await audit({
      userId: access.userId, action: 'edit_remark', entity: 'challans', entityId: id,
      after: { stepNo, designId, itemIds: latest.map((r) => r.itemId), note: `Remark: ${latest[0].note || '—'} → ${remark || '—'}` },
    }, tx);
  });
  return getChallan(id);
}

/** Step history, newest first, with who did it. */
export async function challanHistory(id: string, onlySteps: number[] | null, isAdmin: boolean) {
  const challan = await getChallan(id);
  if (onlySteps && !onlySteps.includes(challan.steps_done)) throw new ApiError('Challan not found', 404);
  const [moves, edits] = await Promise.all([
    db.select({
      id: movements.id, kind: movements.kind, from: movements.fromStep, to: movements.toStep, note: movements.note,
      at: movements.createdAt, by: users.name, designNo: designs.designNo,
    }).from(movements)
      .innerJoin(challanItems, eq(challanItems.id, movements.challanItemId))
      .innerJoin(designs, eq(designs.id, challanItems.designId))
      .innerJoin(users, eq(users.id, movements.byUserId))
      .where(eq(challanItems.challanId, id)),
    db.select({ id: auditLog.id, action: auditLog.action, after: auditLog.after, at: auditLog.createdAt, by: users.name }).from(auditLog)
      .innerJoin(users, eq(users.id, auditLog.userId))
      .where(and(eq(auditLog.entity, 'challans'), eq(auditLog.entityId, id), inArray(auditLog.action, ['edit', 'edit_remark']), isNotNull(auditLog.after))),
  ]);
  const designNoOf = new Map(challan.items.map((i) => [i.design_id, i.design_no]));
  return [
    ...moves.map((m) => ({
      id: m.id, action: m.kind === 'undo' ? 'reverse' as const : 'forward' as const, from_step: m.from ?? 0, to_step: m.to ?? 0,
      reason: m.note, design_no: m.designNo as string | null, created_at: m.at.toISOString(), by: m.by,
    })),
    ...edits.map((e) => {
      const after = e.after as { stepNo: number; note: string; designId?: string | null };
      return {
        id: `edit-${e.id}`, action: 'edit' as const, from_step: after.stepNo, to_step: after.stepNo,
        // A pieces / rate change note carries money, so only admins read it.
        reason: e.action === 'edit' && !isAdmin ? null : after.note,
        design_no: (after.designId ? designNoOf.get(after.designId) ?? null : null), created_at: e.at.toISOString(), by: e.by,
      };
    }),
  ].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/**
 * Numbers for a date range, grouped into the stage tiles. Counted PER DESIGN: a challan with one design
 * in checking and another in stitching adds its pieces to both tiles. A worker scoped to their own steps
 * keeps the challan-level numbers, which is what their list is filtered on.
 */
export async function challanStats(from: string, to: string, onlySteps: number[] | null) {
  type Counts = { challans: number; pieces: number };
  const total = totalSteps(CONFIG);
  const ranges = stageRangesFor(CONFIG);
  const list = await readChallans(and(gte(challans.challanDate, from), lte(challans.challanDate, to)));
  const rows = list.flatMap((c) => c.items.map((i) => ({ id: c.id, pieces: i.pieces, head: c.steps_done, step: i.steps_done })));

  const stagesOf = (src: typeof rows, by: 'step' | 'head'): Record<string, Counts> => Object.fromEntries(
    Object.entries(ranges).map(([k, [lo, hi]]) => {
      const inRange = src.filter((r) => r[by] >= lo && r[by] <= hi);
      return [k, { challans: new Set(inRange.map((r) => r.id)).size, pieces: inRange.reduce((a, r) => a + r.pieces, 0) }];
    }),
  );
  const scoped = onlySteps ? rows.filter((r) => onlySteps.includes(r.head)) : rows;
  const by = onlySteps ? 'head' : 'step';
  const stages = stagesOf(scoped, by);
  const count = (keep: (r: (typeof rows)[number]) => boolean) => new Set(scoped.filter(keep).map((r) => r.id)).size;
  const sum = (f: (r: (typeof rows)[number]) => number) => scoped.reduce((a, r) => a + f(r), 0);
  return {
    stages,
    // Counts only for the WHOLE line, so a worker can still see how much is heading toward them.
    lineStages: onlySteps ? stagesOf(rows, 'head') : stages,
    totalChallans: count(() => true),
    activeChallans: count((r) => r[by] < total),
    // Challans with at least one design still before Delivery: the "In Factory" tile's count.
    inHouseChallans: count((r) => r[by] < ranges.delivery[0]),
    totalPieces: sum((r) => r.pieces),
    deliveredPieces: stages.delivered.pieces,
    inProgressPieces: sum((r) => (r[by] < total ? r.pieces : 0)),
  };
}
