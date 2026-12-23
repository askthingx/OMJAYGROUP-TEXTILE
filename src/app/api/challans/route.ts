import { route } from '@/lib/api';
import { parsePageParams } from '@/lib/pagination';
import { canSeeAnyChallan, canSeeRates, visibleStepsDone } from '@/lib/permissions';
import { DEFAULT_STEP_CONFIG, flowGroups } from '@/lib/steps';
import { createChallan, listChallans, withRates } from '@/services/challan.service';

// A worker who only does some steps sees just the challans waiting at them.
export const GET = route(
  ({ perms, isAdmin }) => canSeeAnyChallan(perms, isAdmin) || perms.can_add_refinish || perms.can_edit_refinish,
  async ({ query, access: { perms, isAdmin } }) => {
    // Someone who only handles refinish may still look up a party's challans to pick one.
    const picking = (perms.can_add_refinish || perms.can_edit_refinish) && !!query.get('partyId');
    const result = await listChallans({
      ...parsePageParams(query),
      from: query.get('from') || undefined, to: query.get('to') || undefined,
      stage: query.get('stage') || undefined, partyId: query.get('partyId') || undefined,
      onlySteps: picking ? null : visibleStepsDone(perms, isAdmin, flowGroups(DEFAULT_STEP_CONFIG)),
    });
    return { ...result, challans: withRates(result.challans, canSeeRates(perms, isAdmin)) };
  },
);

export const POST = route(({ perms }) => perms.can_add_challan, async ({ access, body }) => createChallan(access, await body()), 201);
