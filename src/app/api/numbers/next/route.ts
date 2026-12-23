import { ApiError, route } from '@/lib/api';
import { peekNumber } from '@/services/number.service';

/** The number the next create will get, for showing in the form. It does not use the number up. */
export const GET = route(({ perms: p }) => p.can_add_design || p.can_add_challan || p.can_edit_challan || p.can_add_refinish, async ({ query, access: { perms: p } }) => {
  const kind = query.get('kind');
  if (kind !== 'design' && kind !== 'challan' && kind !== 'refinish' && kind !== 'fromrf') throw new ApiError('Invalid kind');
  const allowed = kind === 'design' ? p.can_add_design : kind === 'challan' ? p.can_add_challan || p.can_edit_challan : p.can_add_refinish;
  if (!allowed) throw new ApiError('Permission required', 403);
  return { number: await peekNumber(kind) };
});
