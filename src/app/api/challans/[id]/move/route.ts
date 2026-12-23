import { route } from '@/lib/api';
import { canSeeRates } from '@/lib/permissions';
import { moveChallan, withRates } from '@/services/challan.service';

// The step's own permission is checked in the service (it depends on which step).
export const POST = route(() => true, async ({ access, id, body }) =>
  withRates(await moveChallan(access, id, await body()), canSeeRates(access.perms, access.isAdmin)));
