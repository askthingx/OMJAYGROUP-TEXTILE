import { route } from '@/lib/api';
import { isJobGroup, JOB_GROUPS } from '@/lib/jobwork';
import { createJobworker, listJobworkers } from '@/services/jobworker.service';

// A step worker picks the job worker when giving a step out, so any "do step" right there may read the list.
export const GET = route(
  ({ perms: p }) => p.can_view_design || JOB_GROUPS.some((g) => p[`can_add_${g}`]),
  async ({ query }) => {
    const group = query.get('group');
    if (group && !isJobGroup(group)) return { jobworkers: [] };
    return listJobworkers(query.get('activeOnly') === '1', group && isJobGroup(group) ? group : undefined);
  },
);

export const POST = route(({ perms }) => perms.can_add_design, async ({ access, body }) => createJobworker(access.userId, await body()), 201);
