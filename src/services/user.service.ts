import 'server-only';
import { and, asc, eq, isNotNull, isNull, ne, notInArray, sql } from 'drizzle-orm';
import { db, type Tx } from '@/db';
import { userPermissions, users } from '@/db/schema';
import { rightsOver, type Account } from '@/lib/access-rules';
import type { Permission } from '@/lib/permissions';
import type { UserInput } from '@/validators/user';
import { audit } from './audit.service';
import { duplicateField } from './errors';
import { revokeUserSessions } from './session.service';

type Result = 'ok' | 'denied' | 'passwordRequired' | 'emailUsed' | 'mobileUsed';

const summary = {
  id: users.id, name: users.name, email: users.email, mobile: users.mobile,
  role: users.role, isBaseAdmin: users.isBaseAdmin, isActive: users.isActive, createdAt: users.createdAt,
};

/** Passwords are selected only for the super admin; nobody else's browser ever receives them. */
export function listUsers(actor: Account) {
  const password = actor.role === 'super_admin' ? users.password : sql<null>`null`;
  return db.select({ ...summary, password }).from(users)
    .where(and(isNull(users.deletedAt), actor.role === 'super_admin' ? undefined : ne(users.role, 'super_admin')))
    .orderBy(asc(users.name));
}

export const listDeletedUsers = () => db.select(summary).from(users).where(isNotNull(users.deletedAt)).orderBy(asc(users.name));

export async function permissionsOf(userId: string) {
  const rows = await db.select({ permission: userPermissions.permission }).from(userPermissions)
    .where(and(eq(userPermissions.userId, userId), isNull(userPermissions.deletedAt)));
  return rows.map((r) => r.permission);
}

/** Ticked rights are added or restored; the rest are soft deleted. */
async function setPermissions(userId: string, wanted: Permission[], actorId: string, tx: Tx) {
  await tx.update(userPermissions).set({ deletedAt: new Date(), deletedBy: actorId })
    .where(and(eq(userPermissions.userId, userId), isNull(userPermissions.deletedAt), wanted.length ? notInArray(userPermissions.permission, wanted) : undefined));
  if (wanted.length) {
    await tx.insert(userPermissions).values(wanted.map((permission) => ({ userId, permission })))
      .onConflictDoUpdate({ target: [userPermissions.userId, userPermissions.permission], set: { deletedAt: null, deletedBy: null } });
  }
}

const findLive = async (id: string) => (await db.select(summary).from(users).where(and(eq(users.id, id), isNull(users.deletedAt))))[0];

async function unlessDuplicate(work: () => Promise<unknown>): Promise<Result> {
  try {
    await work();
    return 'ok';
  } catch (error) {
    const field = duplicateField(error);
    if (field) return `${field}Used`;
    throw error;
  }
}

export async function saveUser(actor: Account, input: UserInput): Promise<Result> {
  if (actor.role === 'user') return 'denied';
  const target = input.id ? await findLive(input.id) : null;
  if (input.id && !target) return 'denied';

  const rights = target ? rightsOver(actor, target) : null;
  if (rights && !rights.edit) return 'denied';
  if (rights && input.password && !rights.resetPassword) return 'denied';
  if (!target && !input.password) return 'passwordRequired';
  if (!target && !input.role) return 'denied';

  // The super admin keeps their role; the base admin stays an active admin.
  const locked = target && (target.role === 'super_admin' || target.isBaseAdmin);
  const role = locked ? target.role : (input.role ?? target?.role ?? 'user');
  const isActive = locked ? true : input.isActive;
  const account = { name: input.name, email: input.email, mobile: input.mobile, role, isActive };

  return unlessDuplicate(() => db.transaction(async (tx) => {
    // The first admin the super admin adds becomes the base admin, whom other admins cannot touch.
    const becomesBase = actor.role === 'super_admin' && role === 'admin' && isActive
      && (await tx.select({ id: users.id }).from(users).where(eq(users.isBaseAdmin, true))).length === 0;
    const base = becomesBase ? { isBaseAdmin: true } : {};
    let userId = target?.id;
    if (!userId) {
      [{ userId }] = await tx.insert(users).values({ ...account, ...base, password: input.password! }).returning({ userId: users.id });
    } else {
      // A new password from the super admin makes the base admin choose their own at next sign in.
      await tx.update(users).set({ ...account, ...base, ...(input.password ? { password: input.password, promptPasswordChange: true } : {}) }).where(eq(users.id, userId));
      if (input.password || !isActive) await revokeUserSessions(userId, tx);
    }
    const permissions = role === 'user' ? input.permissions : [];
    await setPermissions(userId, permissions, actor.id, tx);
    await audit({
      userId: actor.id, action: target ? 'update' : 'create', entity: 'users', entityId: userId,
      before: target, after: { ...account, ...base, permissions, passwordChanged: Boolean(input.password) },
    }, tx);
  }));
}

export async function removeUser(actor: Account, id: string): Promise<Result> {
  const target = await findLive(id);
  if (!target || !rightsOver(actor, target).remove) return 'denied';
  await db.transaction(async (tx) => {
    await tx.update(users).set({ deletedAt: new Date(), deletedBy: actor.id }).where(eq(users.id, id));
    await revokeUserSessions(id, tx);
    await audit({ userId: actor.id, action: 'delete', entity: 'users', entityId: id, before: target }, tx);
  });
  return 'ok';
}

export async function restoreUser(actor: Account, id: string): Promise<Result> {
  if (actor.role !== 'super_admin') return 'denied';
  return unlessDuplicate(() => db.transaction(async (tx) => {
    await tx.update(users).set({ deletedAt: null, deletedBy: null }).where(eq(users.id, id));
    await audit({ userId: actor.id, action: 'restore', entity: 'users', entityId: id }, tx);
  }));
}
