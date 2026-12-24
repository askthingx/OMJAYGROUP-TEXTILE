import { route } from '@/lib/api';
import { removeFabric, setFabricActive, updateFabric } from '@/services/fabric.service';

export const PATCH = route(({ perms }) => perms.can_edit_design, async ({ access, id, body }) => {
  const input = await body();
  if (typeof input.isActive === 'boolean' && input.name === undefined) return setFabricActive(access.userId, id, input.isActive);
  return updateFabric(access.userId, id, input.name);
});

export const DELETE = route(({ perms }) => perms.can_delete_design, ({ access, id }) => removeFabric(access.userId, id));
