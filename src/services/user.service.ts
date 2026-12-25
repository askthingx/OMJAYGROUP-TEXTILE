import 'server-only';
import { and, asc, desc, eq, isNull, ne, notInArray, sql } from 'drizzle-orm';
import { db, type Tx } from '@/db';
import { userPermissions, users } from '@/db/schema';
import { hashPassword, samePassword } from '@/lib/password';
import { openPassword, passwordViewOn, sealPassword } from '@/lib/password-view';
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

/** The super admin's own account is shown only to the super admin. */
export function listUsers(actor: Account) {
  return db.select(summary).from(users)
    .where(and(isNull(users.deletedAt), actor.role === 'super_admin' ? undefined : ne(users.role, 'super_admin')))
    .orderBy(desc(eq(users.id, actor.id)), desc(eq(users.role, 'super_admin')), asc(users.name));
}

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

/** For the edit form, only to someone who may reset it: null when not known, undefined when nothing is to be shown. */
export async function viewablePassword(actor: Account, target: Account) {
  if (!passwordViewOn() || !rightsOver(actor, target).resetPassword) return undefined;
  const [row] = await db.select({ password: users.password, passwordReadable: users.passwordReadable }).from(users).where(eq(users.id, target.id));
  const readable = openPassword(row?.passwordReadable);
  // Never one that no longer signs in.
  return readable && (await samePassword(readable, row.password)) ? readable : null;
}

/** A new password as it is stored: the hash to sign in with, and the copy that can be seen. */
const stored = async (password: string) => ({ password: await hashPassword(password), passwordReadable: sealPassword(password) });

/** Whether the form only sent back the password that is already set. */
async function unchanged(userId: string, password: string) {
  const [row] = await db.select({ password: users.password }).from(users).where(eq(users.id, userId));
  return samePassword(password, row?.password);
}

/** The super admin changes only their own password: name, email and mobile are fixed. */
export async function saveOwnPassword(actor: Account, password: string | null): Promise<Result> {
  if (actor.role !== 'super_admin') return 'denied';
  if (!password) return 'ok';
  const same = await unchanged(actor.id, password);
  await db.transaction(async (tx) => {
    await tx.update(users).set(same ? { passwordReadable: sealPassword(password) } : { ...(await stored(password)), promptPasswordChange: false }).where(eq(users.id, actor.id));
    if (!same) await revokeUserSessions(actor.id, tx, true);
    await audit({ userId: actor.id, action: 'update', entity: 'users', entityId: actor.id, after: { passwordChanged: !same } }, tx);
  });
  return 'ok';
}

export async function saveUser(actor: Account, input: UserInput): Promise<Result> {
  if (actor.role === 'user') return 'denied';
  const target = input.id ? await findLive(input.id) : null;
  if (input.id && !target) return 'denied';

  const rights = target ? rightsOver(actor, target) : null;
  if (rights && !rights.edit) return 'denied';
  if (rights && input.password && !rights.resetPassword) return 'denied';
  const own = target?.id === actor.id;
  // The super admin's details are fixed: see saveOwnPassword.
  if (own && actor.role === 'super_admin') return 'denied';
  if (!target && !input.password) return 'passwordRequired';
  if (!target && !input.role) return 'denied';

  // The form comes back with the password filled in: the same one changes nothing and signs nobody out.
  const same = Boolean(target && input.password && (await unchanged(target.id, input.password)));
  const newPassword = same ? null : input.password;
  // Nobody changes their own role or status; the super admin keeps their role and the base admin stays an active admin.
  const locked = target && (own || target.role === 'super_admin' || target.isBaseAdmin);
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
      [{ userId }] = await tx.insert(users).values({ ...account, ...base, ...(await stored(input.password!)) }).returning({ userId: users.id });
    } else {
      // A new password from the super admin makes the base admin choose their own at next sign in.
      await tx.update(users).set({ ...account, ...base, ...(newPassword ? { ...(await stored(newPassword)), promptPasswordChange: !own } : same ? { passwordReadable: sealPassword(input.password!) } : {}) }).where(eq(users.id, userId));
      if (newPassword || !isActive) await revokeUserSessions(userId, tx, own);
    }
    const permissions = role === 'user' ? input.permissions : [];
    if (!own) await setPermissions(userId, permissions, actor.id, tx);
    await audit({
      userId: actor.id, action: target ? 'update' : 'create', entity: 'users', entityId: userId,
      before: target, after: { ...account, ...base, permissions, passwordChanged: Boolean(newPassword) },
    }, tx);
  }));
}

/** Sign-in and rights rows: they belong to the account itself and are not the person's records. */
const OWN_TABLES = ['users', 'sessions', 'login_attempts', 'user_permissions', 'audit_log'];

/**
 * Whether any record names this person (added it, changed it, deleted it or was given it). The columns are read from
 * the database's own foreign keys, so a new table is covered without being listed here.
 */
async function hasRecords(userId: string, tx: Tx) {
  const found = await tx.execute<{ tbl: string; col: string }>(sql`
    SELECT c.conrelid::regclass::text AS tbl, a.attname AS col
    FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f' AND c.confrelid = 'users'::regclass`);
  for (const { tbl, col } of found.rows) {
    if (OWN_TABLES.includes(tbl.replace(/"/g, ''))) continue;
    const hit = await tx.execute(sql`SELECT 1 FROM ${sql.raw(tbl)} WHERE ${sql.identifier(col)} = ${userId} LIMIT 1`);
    if (hit.rows.length) return true;
  }
  return false;
}

export async function removeUser(actor: Account, id: string): Promise<Result | 'hasRecords'> {
  const target = await findLive(id);
  if (!target || !rightsOver(actor, target).remove) return 'denied';
  return db.transaction(async (tx) => {
    if (await hasRecords(id, tx)) return 'hasRecords' as const;
    await tx.update(users).set({ deletedAt: new Date(), deletedBy: actor.id }).where(eq(users.id, id));
    await revokeUserSessions(id, tx);
    await audit({ userId: actor.id, action: 'delete', entity: 'users', entityId: id, before: target }, tx);
    return 'ok' as const;
  });
}
