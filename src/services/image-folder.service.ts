import 'server-only';
import { asc, eq, isNotNull, isNull } from 'drizzle-orm';
import { db } from '@/db';
import { oldOutlets } from '@/db/schema';
import { audit } from './audit.service';

const currentFolder = async (tx: Pick<typeof db, 'select'> = db) =>
  (await tx.select({ id: oldOutlets.outletId }).from(oldOutlets).where(eq(oldOutlets.isCurrent, true)))[0]?.id ?? null;

/** What a new upload's key starts with: "<outlet id>/", or nothing while no folder is set. */
export async function uploadPrefix() {
  const folder = await currentFolder();
  return folder ? `${folder}/` : '';
}

/** A folder in a key sent back by the browser must be one of ours: in the table, or set earlier (the audit log). */
export async function knownFolder(folder: string | null) {
  if (folder === null) return true;
  if ((await db.select({ id: oldOutlets.outletId }).from(oldOutlets).where(eq(oldOutlets.outletId, folder))).length) return true;
  const earlier = await db.$client.query(
    "SELECT 1 FROM audit_log WHERE entity = 'old_outlets' AND (before->>'imageFolder' = $1 OR after->>'imageFolder' = $1) LIMIT 1", [folder]);
  return earlier.rows.length > 0;
}

/** For the super admin's card on Users and rights. */
export async function imageFolderSettings() {
  const [current, imported] = await Promise.all([
    currentFolder(),
    db.select({ id: oldOutlets.outletId, name: oldOutlets.name }).from(oldOutlets)
      .where(isNotNull(oldOutlets.importedAt)).orderBy(asc(oldOutlets.name)),
  ]);
  return { current, imported };
}

/**
 * The super admin's choice; null means no folder. The audit entry also tells a later "Run again" of the data import
 * to keep it.
 */
export async function saveImageFolder(userId: string, folder: string | null) {
  await db.transaction(async (tx) => {
    const before = await currentFolder(tx);
    if (before === folder) return;
    // A typed value replaces the typed one before it: only imported outlets stay listed.
    await tx.delete(oldOutlets).where(isNull(oldOutlets.importedAt));
    await tx.update(oldOutlets).set({ isCurrent: false, updatedAt: new Date() }).where(eq(oldOutlets.isCurrent, true));
    if (folder) {
      await tx.insert(oldOutlets).values({ outletId: folder, name: folder, isCurrent: true })
        .onConflictDoUpdate({ target: oldOutlets.outletId, set: { isCurrent: true, updatedAt: new Date() } });
    }
    await audit({ userId, action: 'update', entity: 'old_outlets', before: { imageFolder: before }, after: { imageFolder: folder } }, tx);
  });
}
