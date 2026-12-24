import { ApiError, route } from '@/lib/api';
import { rangeOf } from '@/lib/range';
import { readDashboard } from '@/services/dashboard.service';

/** Admins only, so money is always shown. */
export const GET = route(({ isAdmin }) => isAdmin, ({ query }) => {
  const { from, to } = rangeOf(query);
  if (from > to) throw new ApiError('The start date is after the end date');
  return readDashboard(from, to, true);
});
