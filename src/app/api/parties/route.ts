import { route } from '@/lib/api';
import { isDate } from '@/lib/rules';
import { parsePageParams } from '@/lib/pagination';
import { createParty, listParties } from '@/services/party.service';

const dateParam = (value: string | null) => (value && isDate(value) ? value : undefined);

// Anyone who builds a challan or refinish must be able to pick a party, even without the Client right.
export const GET = route(
  ({ perms: p }) => p.can_view_party || p.can_add_challan || p.can_edit_challan || p.can_add_refinish,
  ({ query }) => {
    const readyFor = query.get('readyFor');
    return listParties({
      ...parsePageParams(query), from: dateParam(query.get('from')), to: dateParam(query.get('to')),
      activeOnly: query.get('activeOnly') === '1', readyFor: readyFor === 'challan' || readyFor === 'refinish' ? readyFor : undefined,
    });
  },
);

export const POST = route(({ perms }) => perms.can_add_party, async ({ access, body }) => createParty(access.userId, await body()), 201);
