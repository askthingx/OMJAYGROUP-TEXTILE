import { route } from '@/lib/api';
import { rangeOf } from '@/lib/range';
import { deliveryHistory } from '@/services/delivery-history.service';

/** Delivered pieces day by day. No money in it, so anyone who sees the Overview numbers may read it. */
export const GET = route(({ isAdmin, perms }) => isAdmin || perms.can_view_challan, ({ query }) => {
  const { from, to } = rangeOf(query);
  return deliveryHistory(from, to);
});
