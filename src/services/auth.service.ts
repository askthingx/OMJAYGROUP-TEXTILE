import 'server-only';
import { and, eq, isNull, or, sql } from 'drizzle-orm';
import { db } from '@/db';
import { loginAttempts, users } from '@/db/schema';
import { samePassword } from '@/lib/password';
import { openPassword, sealPassword } from '@/lib/password-view';
import { audit, clientIp } from './audit.service';
import { createSession } from './session.service';

/**
 * Counts an attempt before the password is checked, in one statement per key, so parallel
 * guesses cannot slip past. Returns false once the key is over its limit for 15 minutes.
 */
async function takeAttempt(key: string, limit: number) {
  const expired = sql`${loginAttempts.windowStartedAt} < now() - interval '15 minutes' AND coalesce(${loginAttempts.lockedUntil}, now()) <= now()`;
  const [row] = await db
    .insert(loginAttempts)
    .values({ key: key.slice(0, 200), failedCount: 1 })
    .onConflictDoUpdate({
      target: loginAttempts.key,
      set: {
        failedCount: sql`CASE WHEN ${expired} THEN 1 ELSE least(${loginAttempts.failedCount} + 1, 32000) END`,
        windowStartedAt: sql`CASE WHEN ${expired} THEN now() ELSE ${loginAttempts.windowStartedAt} END`,
        lockedUntil: sql`CASE WHEN ${expired} THEN NULL WHEN ${loginAttempts.failedCount} >= ${limit} THEN coalesce(${loginAttempts.lockedUntil}, now() + interval '15 minutes') ELSE ${loginAttempts.lockedUntil} END`,
      },
    })
    .returning({ count: loginAttempts.failedCount });
  return row.count <= limit;
}

export async function signInWithPassword(loginId: string, password: string): Promise<'ok' | 'locked' | 'badLogin'> {
  const keys = [`id:${loginId}`, `ip:${(await clientIp()) ?? 'unknown'}`];
  const allowed = await Promise.all([takeAttempt(keys[0], 5), takeAttempt(keys[1], 30)]);
  if (allowed.includes(false)) return 'locked';

  const [user] = await db.select({ id: users.id, password: users.password, passwordReadable: users.passwordReadable, isActive: users.isActive })
    .from(users).where(and(isNull(users.deletedAt), or(eq(users.mobile, loginId), eq(sql`lower(${users.email})`, loginId)))).limit(1);
  const matches = await samePassword(password, user?.password);
  if (!user?.isActive || !matches) return 'badLogin';

  await db.update(loginAttempts).set({ failedCount: 0, lockedUntil: null }).where(eq(loginAttempts.key, keys[0]));
  // Keeps the copy that can be seen for a password set before there was one, without counting as a change.
  if (openPassword(user.passwordReadable) !== password) {
    const sealed = sealPassword(password);
    if (sealed) await db.update(users).set({ passwordReadable: sealed, updatedAt: sql`${users.updatedAt}` }).where(eq(users.id, user.id));
  }
  await createSession(user.id);
  await audit({ userId: user.id, action: 'login', entity: 'users', entityId: user.id });
  return 'ok';
}
