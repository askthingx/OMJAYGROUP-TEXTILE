import 'server-only';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { settings } from '@/db/schema';
import { DEFAULT_NAME } from '@/lib/brand';
import type { SettingsInput } from '@/validators/settings';
import { audit } from './audit.service';

export async function readSettings() {
  const [row] = await db.select().from(settings).where(eq(settings.id, 1));
  return row ?? null;
}

/** The name shown everywhere. The default covers a database with no settings yet. */
export async function companyName() {
  return (await readSettings())?.companyName ?? DEFAULT_NAME;
}

export async function saveSettings(userId: string, input: SettingsInput) {
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(settings).where(eq(settings.id, 1)).for('update');
    await tx.insert(settings).values({ id: 1, ...input }).onConflictDoUpdate({ target: settings.id, set: { ...input, updatedAt: new Date() } });
    await audit({ userId, action: 'update', entity: 'settings', before, after: input }, tx);
  });
}
