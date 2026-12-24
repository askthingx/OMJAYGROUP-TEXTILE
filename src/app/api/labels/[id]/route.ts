import { route } from '@/lib/api';
import { removeLabel, updateLabel } from '@/services/label.service';

export const PATCH = route(({ perms }) => perms.can_edit_challan, async ({ access, id, body }) => updateLabel(access.userId, id, await body()));

export const DELETE = route(({ perms }) => perms.can_delete_challan, ({ access, id }) => removeLabel(access.userId, id));
