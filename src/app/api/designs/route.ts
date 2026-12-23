import { route } from '@/lib/api';
import { isDate } from '@/lib/rules';
import { parsePageParams } from '@/lib/pagination';
import { createDesign, listDesigns } from '@/services/design.service';

const dateParam = (value: string | null) => (value && isDate(value) ? value : undefined);

// Anyone who builds a challan or refinish must be able to pick a design, even without the Design right.
export const GET = route(
  ({ perms: p }) => p.can_view_design || p.can_add_challan || p.can_edit_challan || p.can_add_refinish,
  ({ query }) => listDesigns({ ...parsePageParams(query), from: dateParam(query.get('from')), to: dateParam(query.get('to')), activeOnly: query.get('activeOnly') === '1' }),
);

/** designNo empty = automatic. */
export const POST = route(({ perms }) => perms.can_add_design, async ({ access, body }) => createDesign(access.userId, await body()), 201);
