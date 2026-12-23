import 'server-only';
import { and, asc, eq, ilike, isNull } from 'drizzle-orm';
import { db, type Tx } from '@/db';
import { challanItems, challans, fabrics } from '@/db/schema';
import { ApiError, assertId, uniqueViolation } from '@/lib/api';
import { likeLiteral } from '@/lib/rules';
import { audit } from './audit.service';

export interface Fabric {
  id: string;
  name: string;
  is_active: boolean;
  created_at: string;
}

const columns = { id: fabrics.id, name: fabrics.name, is_active: fabrics.isActive, created_at: fabrics.createdAt };
type Row = Omit<Fabric, 'created_at'> & { created_at: Date };
const toFabric = (row: Row): Fabric => ({ ...row, created_at: row.created_at.toISOString() });
const exists = () => new ApiError('A fabric with this name already exists', 409);
const duplicate = (error: unknown): never => { throw uniqueViolation(error) === null ? error : exists(); };

function cleanName(raw: unknown) {
  const name = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (!name) throw new ApiError('Enter the fabric name');
  if (name.length > 80) throw new ApiError('Name is too long (80 characters at most)');
  return name;
}

export async function listFabrics(activeOnly: boolean) {
  const rows = await db.select(columns).from(fabrics)
    .where(and(isNull(fabrics.deletedAt), activeOnly ? eq(fabrics.isActive, true) : undefined)).orderBy(asc(fabrics.name));
  return { fabrics: rows.map(toFabric) };
}

async function assertNameFree(tx: Tx, name: string, exceptId?: string) {
  const rows = await tx.select({ id: fabrics.id }).from(fabrics).where(and(ilike(fabrics.name, likeLiteral(name)), isNull(fabrics.deletedAt)));
  if (rows.some((r) => r.id !== exceptId)) throw exists();
}

export async function createFabric(userId: string, rawName: unknown): Promise<Fabric> {
  const name = cleanName(rawName);
  return db.transaction(async (tx) => {
    await assertNameFree(tx, name);
    const [row] = await tx.insert(fabrics).values({ name }).returning(columns);
    await audit({ userId, action: 'create', entity: 'fabrics', entityId: row.id, after: { name } }, tx);
    return toFabric(row);
  }).catch(duplicate);
}

const liveFabric = async (tx: Tx, id: string) => {
  const [row] = await tx.select(columns).from(fabrics).where(and(eq(fabrics.id, id), isNull(fabrics.deletedAt))).for('update');
  if (!row) throw new ApiError('Fabric not found', 404);
  return row;
};

async function change(userId: string, id: string, values: { name?: string; isActive?: boolean }): Promise<Fabric> {
  return db.transaction(async (tx) => {
    const before = await liveFabric(tx, id);
    if (values.name) await assertNameFree(tx, values.name, id);
    const [row] = await tx.update(fabrics).set(values).where(eq(fabrics.id, id)).returning(columns);
    await audit({ userId, action: 'update', entity: 'fabrics', entityId: id, before, after: values }, tx);
    return toFabric(row);
  }).catch(duplicate);
}

export async function updateFabric(userId: string, id: string, rawName: unknown) {
  assertId(id, 'Fabric');
  return change(userId, id, { name: cleanName(rawName) });
}

export async function setFabricActive(userId: string, id: string, isActive: boolean) {
  assertId(id, 'Fabric');
  return change(userId, id, { isActive });
}

export async function removeFabric(userId: string, id: string) {
  assertId(id, 'Fabric');
  await db.transaction(async (tx) => {
    const before = await liveFabric(tx, id);
    const [used] = await tx.select({ id: challanItems.id }).from(challanItems)
      .innerJoin(challans, eq(challans.id, challanItems.challanId))
      .where(and(eq(challanItems.fabricId, id), isNull(challanItems.deletedAt), isNull(challans.deletedAt))).limit(1);
    if (used) throw new ApiError('This fabric is used on a challan, so it cannot be deleted. Make it inactive instead.', 409);
    await tx.update(fabrics).set({ deletedAt: new Date(), deletedBy: userId }).where(eq(fabrics.id, id));
    await audit({ userId, action: 'delete', entity: 'fabrics', entityId: id, before }, tx);
  });
}
