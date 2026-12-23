export type Role = 'super_admin' | 'admin' | 'user';
export const ROLE_KEYS = { super_admin: 'superAdmin', admin: 'admin', user: 'user' } as const;

/** Roles that can be handed out. There is exactly one super admin, made by the seeder. */
export const ASSIGNABLE_ROLES = ['user', 'admin'] as const;

export type Account = { id: string; role: Role; isBaseAdmin: boolean };

const NONE = { edit: false, remove: false, resetPassword: false, seePassword: false };

/**
 * What `actor` may do to someone else's account. Your own account is changed on the
 * My account page, where the current password is required.
 */
export function rightsOver(actor: Account, target: Account) {
  if (actor.id === target.id || actor.role === 'user') return NONE;
  if (actor.role === 'super_admin') return { edit: true, remove: !target.isBaseAdmin, resetPassword: true, seePassword: true };
  if (target.role === 'super_admin' || target.isBaseAdmin) return NONE;
  return { edit: true, remove: true, resetPassword: false, seePassword: false };
}
