import 'server-only';
import { eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { loginImage } from '@/db/schema';
import { audit } from './audit.service';

export async function readLoginImage() {
  const [row] = await db.select().from(loginImage).where(eq(loginImage.id, 1));
  return row?.data && row.mime ? { data: row.data, mime: row.mime } : null;
}

/** Changes whenever the picture does, so browsers fetch the new one. */
export async function loginImageVersion() {
  const [row] = await db.select({ at: loginImage.updatedAt }).from(loginImage).where(eq(loginImage.id, 1));
  return row ? row.at.getTime() : 0;
}

/** null goes back to the built-in picture. */
export async function saveLoginImage(userId: string, image: { data: Buffer; mime: string } | null) {
  const values = { data: image?.data ?? null, mime: image?.mime ?? null };
  await db.transaction(async (tx) => {
    await tx.insert(loginImage).values({ id: 1, ...values }).onConflictDoUpdate({ target: loginImage.id, set: { ...values, updatedAt: sql`now()` } });
    await audit({ userId, action: 'update', entity: 'login_image', after: { mime: values.mime, bytes: image?.data.length ?? 0 } }, tx);
  });
}
