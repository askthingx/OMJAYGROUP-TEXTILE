import { route } from '@/lib/api';
import { canSeeAnyChallan, visibleStepsDone } from '@/lib/permissions';
import { rangeOf } from '@/lib/range';
import { DEFAULT_STEP_CONFIG, flowGroups } from '@/lib/steps';
import { challanStats } from '@/services/challan.service';
import { pendingPieces, refinishStats } from '@/services/refinish.service';

/** Dashboard cards and stage tiles for a date range (default: this month). */
export const GET = route(
  ({ perms, isAdmin }) => canSeeAnyChallan(perms, isAdmin) || perms.can_view_refinish,
  async ({ query, access: { perms, isAdmin } }) => {
    const { from, to } = rangeOf(query);
    const source = query.get('refinishSource');
    // `only=refinish`: the Refinish tab needs just the refinish numbers.
    const [challans, refinish, refinishPendingPieces] = await Promise.all([
      query.get('only') === 'refinish' ? {} : challanStats(from, to, visibleStepsDone(perms, isAdmin, flowGroups(DEFAULT_STEP_CONFIG))),
      perms.can_view_refinish ? refinishStats(from, to, source === 'none' || source === 'refinish' ? source : undefined) : null,
      perms.can_view_refinish ? pendingPieces() : 0,
    ]);
    return { from, to, ...challans, refinish, refinishPendingPieces };
  },
);
