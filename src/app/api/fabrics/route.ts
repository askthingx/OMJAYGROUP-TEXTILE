import { route } from '@/lib/api';
import { createFabric, listFabrics } from '@/services/fabric.service';

// Anyone who builds a challan must be able to pick a fabric. Fabrics follow the Design rights.
export const GET = route(
  ({ perms: p }) => p.can_view_design || p.can_add_challan || p.can_edit_challan,
  ({ query }) => listFabrics(query.get('activeOnly') === '1'),
);

export const POST = route(({ perms }) => perms.can_add_design, async ({ access, body }) => createFabric(access.userId, (await body()).name), 201);
