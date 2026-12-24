import { ApiError, route } from '@/lib/api';
import { rangeOf } from '@/lib/range';
import { isUuid } from '@/lib/rules';
import { clientReport } from '@/services/report.service';

/** Per-client business report. */
export const GET = route(({ isAdmin, perms }) => isAdmin || perms.can_view_reports, ({ query }) => {
  const partyId = query.get('partyId');
  if (!partyId || !isUuid(partyId)) throw new ApiError('A valid partyId is required');
  const { from, to } = rangeOf(query);
  return clientReport(partyId, from, to);
});
