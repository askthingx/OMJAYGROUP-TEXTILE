import { route } from '@/lib/api';
import { createLabel, listLabels } from '@/services/label.service';

export const GET = route(({ perms: p }) => p.can_add_challan || p.can_edit_challan || p.can_view_challan, () => listLabels());

export const POST = route(({ perms }) => perms.can_add_challan || perms.can_edit_challan, async ({ access, body }) => createLabel(access.userId, await body()), 201);
