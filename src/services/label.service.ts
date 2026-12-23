import 'server-only';
import { and, asc, eq, ilike, inArray, isNull, ne } from 'drizzle-orm';
import { db, type Tx } from '@/db';
import { challanLabels, labels } from '@/db/schema';
import { ApiError, assertId, uniqueViolation } from '@/lib/api';
import { isLabelColor, type LabelKey } from '@/lib/label-colors';
import { likeLiteral } from '@/lib/rules';
import { audit } from './audit.service';

/** A coloured label put on challans. */
export interface Label {
  id: string;
  name: string;
  color: string;
}

const columns = { id: labels.id, name: labels.name, color: labels.color };
const live = (name: string) => and(ilike(labels.name, likeLiteral(name)), isNull(labels.deletedAt));

function cleanName(raw: unknown) {
  const name = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (!name) throw new ApiError('Enter the label name');
  if (name.length > 40) throw new ApiError('Label is too long (40 characters at most)');
  return name;
}

export async function listLabels() {
  return { labels: await db.select(columns).from(labels).where(isNull(labels.deletedAt)).orderBy(asc(labels.name)) };
}

/** Makes a label; the same name (ignoring capitals) gives back the one that exists. */
export async function createLabel(userId: string, input: { name?: unknown; color?: unknown }): Promise<Label> {
  const name = cleanName(input.name);
  const color: LabelKey = isLabelColor(input.color) ? input.color : 'blue';
  return db.transaction(async (tx) => {
    const [same] = await tx.select(columns).from(labels).where(live(name));
    if (same) return same;
    const [row] = await tx.insert(labels).values({ name, color }).returning(columns);
    await audit({ userId, action: 'create', entity: 'labels', entityId: row.id, after: row }, tx);
    return row;
  });
}

const liveLabel = async (tx: Tx, id: string) => {
  const [row] = await tx.select(columns).from(labels).where(and(eq(labels.id, id), isNull(labels.deletedAt))).for('update');
  if (!row) throw new ApiError('Label not found', 404);
  return row;
};

/** Rename and / or recolour; it changes on every challan that has it. */
export async function updateLabel(userId: string, id: string, input: { name?: unknown; color?: unknown }): Promise<Label> {
  assertId(id, 'Label');
  const name = cleanName(input.name);
  const color = input.color;
  if (!isLabelColor(color)) throw new ApiError('Choose a colour');
  const taken = () => new ApiError('A label with this name already exists', 409);
  return db.transaction(async (tx) => {
    const before = await liveLabel(tx, id);
    const [same] = await tx.select({ id: labels.id }).from(labels).where(and(live(name), ne(labels.id, id)));
    if (same) throw taken();
    const [row] = await tx.update(labels).set({ name, color }).where(eq(labels.id, id)).returning(columns);
    await audit({ userId, action: 'update', entity: 'labels', entityId: id, before, after: row }, tx);
    return row;
  }).catch((error) => { throw uniqueViolation(error) === null ? error : taken(); });
}

/** Deletes the label and takes it off every challan. */
export async function removeLabel(userId: string, id: string) {
  assertId(id, 'Label');
  await db.transaction(async (tx) => {
    const before = await liveLabel(tx, id);
    const gone = { deletedAt: new Date(), deletedBy: userId };
    await tx.update(labels).set(gone).where(eq(labels.id, id));
    await tx.update(challanLabels).set(gone).where(and(eq(challanLabels.labelId, id), isNull(challanLabels.deletedAt)));
    await audit({ userId, action: 'delete', entity: 'labels', entityId: id, before }, tx);
  });
}

/** The challan's labels, replaced by `ids` in that order. */
export async function saveChallanLabels(tx: Tx, userId: string, challanId: string, ids: string[]) {
  if (ids.length) {
    const found = await tx.select({ id: labels.id }).from(labels).where(and(inArray(labels.id, ids), isNull(labels.deletedAt)));
    if (found.length !== ids.length) throw new ApiError('A selected label was not found', 404);
  }
  await tx.update(challanLabels).set({ deletedAt: new Date(), deletedBy: userId })
    .where(and(eq(challanLabels.challanId, challanId), isNull(challanLabels.deletedAt)));
  for (const [position, labelId] of ids.entries()) {
    await tx.insert(challanLabels).values({ challanId, labelId, position })
      .onConflictDoUpdate({ target: [challanLabels.challanId, challanLabels.labelId], set: { position, deletedAt: null, deletedBy: null } });
  }
}
