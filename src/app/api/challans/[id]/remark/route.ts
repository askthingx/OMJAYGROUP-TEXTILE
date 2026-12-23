import { route } from '@/lib/api';
import { canSeeRates } from '@/lib/permissions';
import { editRemark, withRates } from '@/services/challan.service';

export const PATCH = route(({ perms }) => perms.can_remark_challan, async ({ access, id, body }) =>
  withRates(await editRemark(access, id, await body()), canSeeRates(access.perms, access.isAdmin)));
