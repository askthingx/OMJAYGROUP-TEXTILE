import { route } from '@/lib/api';
import { parsePageParams } from '@/lib/pagination';
import { createRefinish, listRefinishes } from '@/services/refinish.service';

export const GET = route(
  ({ perms }) => perms.can_view_refinish || perms.can_add_refinish || perms.can_advance_refinish || perms.can_edit_refinish,
  ({ query }) => listRefinishes({
    ...parsePageParams(query), from: query.get('from') || undefined, to: query.get('to') || undefined,
    status: query.get('status') || undefined, partyId: query.get('partyId') || undefined, source: query.get('source') || undefined,
  }),
);

export const POST = route(({ perms }) => perms.can_add_refinish, async ({ access, body }) => createRefinish(access, await body()), 201);
