import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, isNull, ne } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { db, type Tx } from '@/db';
import { sessions, users } from '@/db/schema';
import { cookieOptions, SESSION_COOKIE } from '@/lib/cookies';

const LIFETIME_SECONDS = 7 * 24 * 60 * 60;
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const currentToken = async () => (await cookies()).get(SESSION_COOKIE)?.value;

export async function createSession(userId: string) {
  const token = randomBytes(32).toString('base64url');
  await db.insert(sessions).values({ userId, tokenHash: digest(token), expiresAt: new Date(Date.now() + LIFETIME_SECONDS * 1000) });
  (await cookies()).set(SESSION_COOKIE, token, cookieOptions(LIFETIME_SECONDS));
}

/** The signed-in user, only while the account is active and not deleted. Checked on every request. */
export async function sessionUser() {
  const token = await currentToken();
  if (!token) return null;
  const [row] = await db
    .select({ id: users.id, name: users.name, role: users.role, isBaseAdmin: users.isBaseAdmin, promptPasswordChange: users.promptPasswordChange })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, digest(token)), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date()), eq(users.isActive, true), isNull(users.deletedAt)));
  return row ?? null;
}

export async function endSession() {
  const token = await currentToken();
  if (token) await db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.tokenHash, digest(token)));
  (await cookies()).delete(SESSION_COOKIE);
}

/** Signs the user out everywhere, optionally keeping the browser making this request. */
export async function revokeUserSessions(userId: string, tx: Tx, keepCurrent = false) {
  const token = keepCurrent ? await currentToken() : undefined;
  await tx.update(sessions).set({ revokedAt: new Date() })
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt), token ? ne(sessions.tokenHash, digest(token)) : undefined));
}
