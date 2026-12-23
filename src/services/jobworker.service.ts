import 'server-only';
import { and, arrayContains, asc, eq, ilike, isNull } from 'drizzle-orm';
import { db, type Tx } from '@/db';
import { challans, jobOrderItems, jobOrders, jobWorkers } from '@/db/schema';
import { ApiError, assertId, uniqueViolation } from '@/lib/api';
import { isJobGroup, JOB_GROUPS, type JobGroup } from '@/lib/jobwork';
import { likeLiteral, MOBILE_MESSAGE, MOBILE_RE } from '@/lib/rules';
import { audit } from './audit.service';

export interface Jobworker {
  id: string;
  name: string;
  firm_name: string;
  mobile: string;
  /** The main steps this person can do (never Check or Delivery). */
  types: JobGroup[];
  is_active: boolean;
  created_at: string;
}

export type JobworkerInput = { name?: unknown; firmName?: unknown; mobile?: unknown; types?: unknown };

const columns = {
  id: jobWorkers.id, name: jobWorkers.name, firm_name: jobWorkers.firmName, mobile: jobWorkers.mobile,
  types: jobWorkers.departments, is_active: jobWorkers.isActive, created_at: jobWorkers.createdAt,
};
type Row = Omit<Jobworker, 'created_at'> & { created_at: Date };
const toWorker = (row: Row): Jobworker => ({ ...row, created_at: row.created_at.toISOString() });
const duplicate = (error: unknown): never => {
  throw uniqueViolation(error) === null ? error : new ApiError('This mobile number is already used by another job worker', 409);
};

function clean(input: JobworkerInput) {
  const name = String(input.name ?? '').trim().replace(/\s+/g, ' ');
  const firmName = String(input.firmName ?? '').trim().replace(/\s+/g, ' ');
  const mobile = String(input.mobile ?? '').replace(/\s+/g, '');
  if (!name) throw new ApiError('Enter the name');
  if (name.length > 100) throw new ApiError('Name is too long (100 characters at most)');
  if (!firmName) throw new ApiError('Enter the firm name');
  if (firmName.length > 150) throw new ApiError('Firm name is too long (150 characters at most)');
  if (!MOBILE_RE.test(mobile)) throw new ApiError(MOBILE_MESSAGE);
  const raw = Array.isArray(input.types) ? input.types.map(String) : [];
  const departments = JOB_GROUPS.filter((g) => raw.includes(g));
  if (departments.length === 0 || !raw.every(isJobGroup)) throw new ApiError('Choose at least one type');
  return { name, firmName, mobile, departments };
}

/** `group`: only job workers who can do that main step. */
export async function listJobworkers(activeOnly: boolean, group?: JobGroup) {
  const rows = await db.select(columns).from(jobWorkers)
    .where(and(isNull(jobWorkers.deletedAt), activeOnly ? eq(jobWorkers.isActive, true) : undefined, group ? arrayContains(jobWorkers.departments, [group]) : undefined))
    .orderBy(asc(jobWorkers.firmName), asc(jobWorkers.name));
  return { jobworkers: rows.map(toWorker) };
}

async function assertFree(tx: Tx, name: string, firm: string, exceptId?: string) {
  const rows = await tx.select({ id: jobWorkers.id }).from(jobWorkers)
    .where(and(ilike(jobWorkers.name, likeLiteral(name)), ilike(jobWorkers.firmName, likeLiteral(firm)), isNull(jobWorkers.deletedAt)));
  if (rows.some((r) => r.id !== exceptId)) throw new ApiError('This person is already added for this firm', 409);
}

export async function createJobworker(userId: string, input: JobworkerInput): Promise<Jobworker> {
  const values = clean(input);
  return db.transaction(async (tx) => {
    await assertFree(tx, values.name, values.firmName);
    const [row] = await tx.insert(jobWorkers).values(values).returning(columns);
    await audit({ userId, action: 'create', entity: 'job_workers', entityId: row.id, after: values }, tx);
    return toWorker(row);
  }).catch(duplicate);
}

const liveWorker = async (tx: Tx, id: string) => {
  const [row] = await tx.select(columns).from(jobWorkers).where(and(eq(jobWorkers.id, id), isNull(jobWorkers.deletedAt))).for('update');
  if (!row) throw new ApiError('Job worker not found', 404);
  return row;
};

async function change(userId: string, id: string, values: Partial<typeof jobWorkers.$inferInsert>): Promise<Jobworker> {
  return db.transaction(async (tx) => {
    const before = await liveWorker(tx, id);
    if (values.name && values.firmName) await assertFree(tx, values.name, values.firmName, id);
    const [row] = await tx.update(jobWorkers).set(values).where(eq(jobWorkers.id, id)).returning(columns);
    await audit({ userId, action: 'update', entity: 'job_workers', entityId: id, before, after: values }, tx);
    return toWorker(row);
  }).catch(duplicate);
}

export async function updateJobworker(userId: string, id: string, input: JobworkerInput) {
  assertId(id, 'Job worker');
  return change(userId, id, clean(input));
}

export async function setJobworkerActive(userId: string, id: string, isActive: boolean) {
  assertId(id, 'Job worker');
  return change(userId, id, { isActive });
}

export async function removeJobworker(userId: string, id: string) {
  assertId(id, 'Job worker');
  await db.transaction(async (tx) => {
    const before = await liveWorker(tx, id);
    const [used] = await tx.select({ id: jobOrderItems.id }).from(jobOrderItems)
      .innerJoin(jobOrders, eq(jobOrders.id, jobOrderItems.jobOrderId))
      .innerJoin(challans, eq(challans.id, jobOrders.challanId))
      .where(and(eq(jobOrders.jobWorkerId, id), isNull(jobOrderItems.deletedAt), isNull(jobOrders.deletedAt), isNull(challans.deletedAt))).limit(1);
    if (used) throw new ApiError('This person has job work on a challan, so they cannot be deleted. Make them inactive instead.', 409);
    await tx.update(jobWorkers).set({ deletedAt: new Date(), deletedBy: userId }).where(eq(jobWorkers.id, id));
    await audit({ userId, action: 'delete', entity: 'job_workers', entityId: id, before }, tx);
  });
}
