import { route } from '@/lib/api';
import { removeJobworker, setJobworkerActive, updateJobworker } from '@/services/jobworker.service';

export const PATCH = route(({ perms }) => perms.can_edit_design, async ({ access, id, body }) => {
  const input = await body();
  if (typeof input.isActive === 'boolean' && input.name === undefined) return setJobworkerActive(access.userId, id, input.isActive);
  return updateJobworker(access.userId, id, input);
});

export const DELETE = route(({ perms }) => perms.can_delete_design, ({ access, id }) => removeJobworker(access.userId, id));
