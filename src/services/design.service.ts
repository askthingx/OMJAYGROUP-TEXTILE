import 'server-only';
import { randomUUID } from 'node:crypto';
import { and, count, desc, eq, gte, ilike, isNull, lte, ne, type SQL } from 'drizzle-orm';
import { db, type Tx } from '@/db';
import { challanItems, challans, designs } from '@/db/schema';
import { ApiError, assertId, uniqueViolation } from '@/lib/api';
import { asCategory } from '@/lib/categories';
import { dayEnd, dayStart } from '@/lib/dates';
import type { PageParams } from '@/lib/pagination';
import { likeLiteral } from '@/lib/rules';
import { audit } from './audit.service';
import { cleanCustom, insertNumbered } from './number.service';
import { presignPut, signPhoto } from './r2.service';

export interface Design {
  id: string;
  design_no: string;
  photo_key: string | null;
  thumb_key: string | null;
  is_active: boolean;
  /** 1 to 4, or null. */
  category: number | null;
  created_at: string;
  /** Signed view links, made at read time (the database only stores keys). */
  photoUrl: string | null;
  thumbUrl: string | null;
}

export interface DesignPhotoInput {
  photoKey?: unknown;
  thumbKey?: unknown;
}

const columns = {
  id: designs.id, design_no: designs.designNo, photo_key: designs.photoKey, thumb_key: designs.thumbKey,
  is_active: designs.isActive, category: designs.category, created_at: designs.createdAt,
};
type Row = Omit<Design, 'created_at' | 'photoUrl' | 'thumbUrl'> & { created_at: Date };
const withUrls = async (row: Row): Promise<Design> => ({ ...row, created_at: row.created_at.toISOString(), ...(await signPhoto(row.photo_key, row.thumb_key)) });

const taken = () => new ApiError('This number is already used. Please choose another.', 409);
const liveNumber = (no: string) => and(ilike(designs.designNo, likeLiteral(no)), isNull(designs.deletedAt));

export async function listDesigns(opts: PageParams & { from?: string; to?: string; activeOnly?: boolean }) {
  // A custom (typed-name) design never shows in the Designs tab or the pickers.
  const filters: (SQL | undefined)[] = [isNull(designs.deletedAt), eq(designs.isCustom, false)];
  if (opts.search) filters.push(ilike(designs.designNo, `%${likeLiteral(opts.search)}%`));
  if (opts.activeOnly) filters.push(eq(designs.isActive, true));
  if (opts.from) filters.push(gte(designs.createdAt, dayStart(opts.from)));
  if (opts.to) filters.push(lte(designs.createdAt, dayEnd(opts.to)));
  const where = and(...filters);

  const query = db.select(columns).from(designs).where(where).orderBy(desc(designs.createdAt));
  if (!opts.pageSize) {
    const all = await Promise.all((await query).map(withUrls));
    return { designs: all, total: all.length, page: 1, pageSize: all.length };
  }
  const [rows, [{ total }]] = await Promise.all([
    query.limit(opts.pageSize).offset((opts.page - 1) * opts.pageSize),
    db.select({ total: count() }).from(designs).where(where),
  ]);
  return { designs: await Promise.all(rows.map(withUrls)), total, page: opts.page, pageSize: opts.pageSize };
}

/** Upload links under a fresh folder, so a replaced photo never serves a stale cached picture. */
export async function createUploadUrls(contentType: string) {
  if (!contentType.startsWith('image/')) throw new ApiError('Invalid photo');
  const folder = `designs/${randomUUID()}/`;
  const photoKey = `${folder}photo.jpg`;
  const thumbKey = `${folder}thumb.jpg`;
  const [photoUploadUrl, thumbUploadUrl] = await Promise.all([presignPut(photoKey, contentType), presignPut(thumbKey, 'image/jpeg')]);
  return { photoKey, thumbKey, photoUploadUrl, thumbUploadUrl };
}

/** Older files may sit under one folder in front of `designs/`; their keys stay valid. */
const KEY_RE = /^((?:[A-Za-z0-9_-]{1,64}\/)?designs\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/)(photo|thumb)\.jpg$/i;

/** The keys must be what the upload step handed out, in a folder no other design uses. */
async function cleanPhoto(input: DesignPhotoInput, exceptId?: string) {
  const photoKey = String(input.photoKey ?? '');
  const thumbKey = String(input.thumbKey ?? '');
  const folder = KEY_RE.exec(photoKey)?.[1];
  if (!folder || KEY_RE.exec(thumbKey)?.[1] !== folder) throw new ApiError('Invalid photo');
  const [used] = await db.select({ id: designs.id }).from(designs)
    .where(and(ilike(designs.photoKey, `${likeLiteral(folder)}%`), exceptId ? ne(designs.id, exceptId) : undefined)).limit(1);
  if (used) throw new ApiError('This photo is already used by another design');
  return { photoKey, thumbKey };
}

/** Design numbers already stored, lowercased, so an import can refuse duplicates before it writes. */
export async function takenNumbers() {
  const rows = await db.select({ no: designs.designNo }).from(designs).where(isNull(designs.deletedAt));
  return new Set(rows.map((r) => r.no.trim().toLowerCase()));
}

/** Design numbers with no photo yet (the list shows a placeholder until one is added). */
export async function insertNumbers(userId: string, numbers: string[]) {
  return db.transaction(async (tx) => {
    const rows = await tx.insert(designs).values(numbers.map((designNo) => ({ designNo, createdBy: userId })))
      .onConflictDoNothing().returning({ id: designs.id, designNo: designs.designNo });
    await audit({ userId, action: 'import', entity: 'designs', after: rows.map((r) => r.designNo) }, tx);
    return { imported: rows.length, skipped: numbers.length - rows.length };
  });
}

/**
 * A design typed by name on a challan ("custom", no photo): the same name is the same custom design
 * every time, so reports add it up. A name that is already a real design's number is refused.
 */
export async function resolveCustom(tx: Tx, userId: string, rawName: unknown): Promise<string> {
  const name = String(rawName ?? '').replace(/\s+/g, ' ').trim();
  if (!name) throw new ApiError('Type the design name');
  if (name.includes('*')) throw new ApiError('The design name cannot contain *');
  if (name.length > 40) throw new ApiError('The design name can be 40 characters at most');
  await tx.insert(designs).values({ designNo: name, isCustom: true, createdBy: userId }).onConflictDoNothing();
  const [row] = await tx.select({ id: designs.id, isCustom: designs.isCustom }).from(designs).where(liveNumber(name));
  if (!row.isCustom) throw new ApiError(`"${name}" is already a design number. Pick it from the list`);
  return row.id;
}

/** The number is automatic unless the caller typed one; either way it is unique. */
export async function createDesign(userId: string, input: DesignPhotoInput & { designNo?: unknown; category?: unknown }): Promise<Design> {
  if (!input.photoKey) throw new ApiError('Add a photo for the design');
  const photo = await cleanPhoto(input);
  const typed = cleanCustom(input.designNo);
  const category = asCategory(input.category);

  // A typed number an earlier challan used as a custom design: that hidden design becomes this real one.
  const [custom] = typed ? await db.select({ id: designs.id }).from(designs).where(and(liveNumber(typed), eq(designs.isCustom, true))) : [];
  const row = await insertNumbered('design', typed, async (tx, designNo) => {
    const [saved] = custom
      ? await tx.update(designs).set({ ...photo, category, isCustom: false }).where(eq(designs.id, custom.id)).returning(columns)
      : await tx.insert(designs).values({ ...photo, designNo, category, createdBy: userId }).returning(columns);
    await audit({ userId, action: 'create', entity: 'designs', entityId: saved.id, after: { designNo: saved.design_no, category, ...photo } }, tx);
    return saved;
  });
  return withUrls(row);
}

const liveDesign = async (tx: Tx, id: string) => {
  const [row] = await tx.select(columns).from(designs).where(and(eq(designs.id, id), isNull(designs.deletedAt))).for('update');
  if (!row) throw new ApiError('Design not found', 404);
  return row;
};

async function change(userId: string, id: string, values: Partial<typeof designs.$inferInsert>): Promise<Design> {
  const row = await db.transaction(async (tx) => {
    const before = await liveDesign(tx, id);
    if (values.designNo) {
      const [clash] = await tx.select({ id: designs.id }).from(designs).where(and(liveNumber(values.designNo), ne(designs.id, id)));
      if (clash) throw taken();
    }
    const [saved] = await tx.update(designs).set(values).where(eq(designs.id, id)).returning(columns);
    await audit({ userId, action: 'update', entity: 'designs', entityId: id, before, after: values }, tx);
    return saved;
  }).catch((error) => { throw uniqueViolation(error) === null ? error : taken(); });
  return withUrls(row);
}

/** A new number, photo or category. Challans point at the design by id, so they follow at once. */
export async function updateDesign(userId: string, id: string, input: DesignPhotoInput & { designNo?: unknown; category?: unknown }) {
  assertId(id, 'Design');
  const photo = input.photoKey ? await cleanPhoto(input, id) : null;
  const designNo = cleanCustom(input.designNo);
  const category = input.category === undefined ? undefined : asCategory(input.category);
  if (!photo && !designNo && category === undefined) throw new ApiError('Change the number, photo or category');
  if (designNo?.includes('*')) throw new ApiError('The design number cannot contain *');
  return change(userId, id, { ...photo, ...(designNo ? { designNo } : {}), ...(category === undefined ? {} : { category }) });
}

export async function setDesignActive(userId: string, id: string, isActive: boolean) {
  assertId(id, 'Design');
  return change(userId, id, { isActive });
}

export async function removeDesign(userId: string, id: string) {
  assertId(id, 'Design');
  await db.transaction(async (tx) => {
    const before = await liveDesign(tx, id);
    const [used] = await tx.select({ id: challanItems.id }).from(challanItems)
      .innerJoin(challans, eq(challans.id, challanItems.challanId))
      .where(and(eq(challanItems.designId, id), isNull(challanItems.deletedAt), isNull(challans.deletedAt))).limit(1);
    if (used) throw new ApiError('This design is used in a challan, so it cannot be deleted', 409);
    await tx.update(designs).set({ deletedAt: new Date(), deletedBy: userId }).where(eq(designs.id, id));
    await audit({ userId, action: 'delete', entity: 'designs', entityId: id, before }, tx);
  });
}
