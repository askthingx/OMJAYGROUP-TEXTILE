import { route } from '@/lib/api';
import { refinishHistory } from '@/services/refinish.service';

export const GET = route(({ perms }) => perms.can_view_refinish, ({ id }) => refinishHistory(id));
