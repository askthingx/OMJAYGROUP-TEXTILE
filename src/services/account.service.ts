import 'server-only';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { users } from '@/db/schema';
import { hashPassword, samePassword } from '@/lib/password';
import type { AccountInput } from '@/validators/account';
import { audit } from './audit.service';
import { duplicateField } from './errors';
import { revokeUserSessions } from './session.service';

export async function accountOf(userId: string) {
  const [row] = await db.select({ name: users.name, email: users.email, mobile: users.mobile }).from(users).where(eq(users.id, userId));
  return row;
}

async function passwordMatches(userId: string, given: string) {
  const [row] = await db.select({ password: users.password }).from(users).where(eq(users.id, userId));
  return Boolean(row) && samePassword(given, row.password);
}

/** Changes to your own account always need the current password. */
export async function updateAccount(userId: string, input: AccountInput): Promise<'ok' | 'wrongPassword' | 'emailUsed' | 'mobileUsed'> {
  if (!(await passwordMatches(userId, input.currentPassword))) return 'wrongPassword';
  const { name, email, mobile, newPassword } = input;
  try {
    await db.transaction(async (tx) => {
      await tx.update(users).set({ name, email, mobile, ...(newPassword ? { password: await hashPassword(newPassword), promptPasswordChange: false } : {}) }).where(eq(users.id, userId));
      if (newPassword) await revokeUserSessions(userId, tx, true);
      await audit({ userId, action: 'update', entity: 'users', entityId: userId, after: { name, email, mobile, passwordChanged: Boolean(newPassword) } }, tx);
    });
  } catch (error) {
    const field = duplicateField(error);
    if (field) return `${field}Used`;
    throw error;
  }
  return 'ok';
}

export async function changeFirstPassword(userId: string, currentPassword: string, newPassword: string): Promise<'ok' | 'wrongPassword'> {
  if (!(await passwordMatches(userId, currentPassword))) return 'wrongPassword';
  await db.transaction(async (tx) => {
    await tx.update(users).set({ password: await hashPassword(newPassword), promptPasswordChange: false }).where(eq(users.id, userId));
    await revokeUserSessions(userId, tx, true);
    await audit({ userId, action: 'update', entity: 'users', entityId: userId, after: { passwordChanged: true } }, tx);
  });
  return 'ok';
}

export async function keepPassword(userId: string) {
  await db.update(users).set({ promptPasswordChange: false }).where(eq(users.id, userId));
}
