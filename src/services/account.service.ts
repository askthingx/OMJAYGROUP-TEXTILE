import 'server-only';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { users } from '@/db/schema';
import { hashPassword, samePassword } from '@/lib/password';
import { sealPassword } from '@/lib/password-view';
import { audit } from './audit.service';
import { revokeUserSessions } from './session.service';

async function passwordMatches(userId: string, given: string) {
  const [row] = await db.select({ password: users.password }).from(users).where(eq(users.id, userId));
  return Boolean(row) && samePassword(given, row.password);
}

export async function changeFirstPassword(userId: string, currentPassword: string, newPassword: string): Promise<'ok' | 'wrongPassword'> {
  if (!(await passwordMatches(userId, currentPassword))) return 'wrongPassword';
  await db.transaction(async (tx) => {
    await tx.update(users).set({ password: await hashPassword(newPassword), passwordReadable: sealPassword(newPassword), promptPasswordChange: false }).where(eq(users.id, userId));
    await revokeUserSessions(userId, tx, true);
    await audit({ userId, action: 'update', entity: 'users', entityId: userId, after: { passwordChanged: true } }, tx);
  });
  return 'ok';
}

export async function keepPassword(userId: string) {
  await db.update(users).set({ promptPasswordChange: false }).where(eq(users.id, userId));
}
