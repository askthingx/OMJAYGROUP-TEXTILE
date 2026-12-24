import { route } from '@/lib/api';
import { moveRefinish } from '@/services/refinish.service';

// The right for "do" or "undo" is checked in the service.
export const POST = route(() => true, async ({ access, id, body }) => moveRefinish(access, id, await body()));
