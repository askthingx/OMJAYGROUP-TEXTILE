import { route } from '@/lib/api';
import { removeRefinish, updateRefinish } from '@/services/refinish.service';

export const PATCH = route(({ perms }) => perms.can_edit_refinish, async ({ access, id, body }) => updateRefinish(access, id, await body()));

export const DELETE = route(({ perms }) => perms.can_delete_refinish, ({ access, id }) => removeRefinish(access, id));
