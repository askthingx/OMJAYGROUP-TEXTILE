import { ApiError, route } from '@/lib/api';
import { canSeeAnyChallan, canSeeRates, visibleStepsDone } from '@/lib/permissions';
import { DEFAULT_STEP_CONFIG, flowGroups } from '@/lib/steps';
import { getChallan, removeChallan, updateChallan, withRates } from '@/services/challan.service';

export const GET = route(
  ({ perms, isAdmin }) => canSeeAnyChallan(perms, isAdmin) || perms.can_add_refinish || perms.can_edit_refinish,
  async ({ id, access: { perms, isAdmin } }) => {
    const challan = await getChallan(id);
    // A worker who only sees some steps may only open challans at those steps (refinish people see any).
    const only = visibleStepsDone(perms, isAdmin, flowGroups(DEFAULT_STEP_CONFIG));
    if (only && !only.includes(challan.steps_done) && !perms.can_add_refinish && !perms.can_edit_refinish) {
      throw new ApiError('Challan not found', 404);
    }
    return withRates(challan, canSeeRates(perms, isAdmin));
  },
);

export const PATCH = route(({ perms }) => perms.can_edit_challan, async ({ access, id, body }) => updateChallan(access, id, await body()));

export const DELETE = route(({ perms }) => perms.can_delete_challan, ({ access, id }) => removeChallan(access, id));
