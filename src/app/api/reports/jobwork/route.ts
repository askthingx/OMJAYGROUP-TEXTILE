import { ApiError, route } from '@/lib/api';
import { rangeOf } from '@/lib/range';
import { isUuid } from '@/lib/rules';
import { jobworkReport } from '@/services/jobwork-report.service';

/** Per job worker report. Same right as the client report. */
export const GET = route(({ isAdmin, perms }) => isAdmin || perms.can_view_reports, ({ query }) => {
  const jobWorkerId = query.get('jobWorkerId');
  if (!jobWorkerId || !isUuid(jobWorkerId)) throw new ApiError('A valid jobWorkerId is required');
  const { from, to } = rangeOf(query);
  return jobworkReport(jobWorkerId, from, to);
});
