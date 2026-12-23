import { route } from '@/lib/api';
import { visibleStepsDone } from '@/lib/permissions';
import { DEFAULT_STEP_CONFIG, flowGroups } from '@/lib/steps';
import { challanHistory } from '@/services/challan.service';

/** Every step done or undone: when, by whom, why. */
export const GET = route(
  ({ perms, isAdmin }) => isAdmin || perms.can_view_challan,
  ({ id, access: { perms, isAdmin } }) => challanHistory(id, visibleStepsDone(perms, isAdmin, flowGroups(DEFAULT_STEP_CONFIG)), isAdmin),
);
