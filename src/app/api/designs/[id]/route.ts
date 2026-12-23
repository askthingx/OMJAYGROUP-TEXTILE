import { route } from '@/lib/api';
import { removeDesign, setDesignActive, updateDesign } from '@/services/design.service';

export const PATCH = route(({ perms }) => perms.can_edit_design, async ({ access, id, body }) => {
  const input = await body();
  if (typeof input.isActive === 'boolean' && input.photoKey === undefined && input.designNo === undefined) {
    return setDesignActive(access.userId, id, input.isActive);
  }
  return updateDesign(access.userId, id, input);
});

export const DELETE = route(({ perms }) => perms.can_delete_design, ({ access, id }) => removeDesign(access.userId, id));
