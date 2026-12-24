export type Role = 'super_admin' | 'admin' | 'user';
export const ROLE_KEYS = { super_admin: 'superAdmin', admin: 'admin', user: 'user' } as const;

/** Roles that can be handed out. There is exactly one super admin, made by the seeder. */
export const ASSIGNABLE_ROLES = ['user', 'admin'] as const;

export type Account = { id: string; role: Role; isBaseAdmin: boolean };

const NONE = { edit: false, remove: false, resetPassword: false };

/**
 * What `actor` may do to an account from Users and rights. `resetPassword` also lets them see that password.
 * On your own row you change your details and password, never your role, status or rights.
 */
export function rightsOver(actor: Account, target: Account) {
  if (actor.role === 'user') return NONE;
  if (actor.id === target.id) return { edit: true, remove: false, resetPassword: true };
  if (actor.role === 'super_admin') return { edit: true, remove: !target.isBaseAdmin, resetPassword: true };
  if (target.role === 'super_admin' || target.isBaseAdmin) return NONE;
  // An admin sets a new password for users only: with another admin's password they could sign in as them.
  return { edit: true, remove: true, resetPassword: target.role === 'user' };
}
