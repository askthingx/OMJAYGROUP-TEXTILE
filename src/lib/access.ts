import 'server-only';
import { cache } from 'react';
import { permsFor } from '@/lib/permissions';
import { sessionUser } from '@/services/session.service';
import { permissionsOf } from '@/services/user.service';

/** The signed-in person and what they may do, or null. Once per request. */
export const getAccess = cache(async () => {
  const user = await sessionUser();
  if (!user) return null;
  const perms = permsFor(user.role, user.role === 'user' ? await permissionsOf(user.id) : []);
  return { user, userId: user.id, perms, isAdmin: user.role !== 'user' };
});

export type Access = NonNullable<Awaited<ReturnType<typeof getAccess>>>;
