import { openRoute } from '@/lib/api';
import { importerId, markDone } from '@/services/legacy-import';

/** The data has been looked at: the import closes for good. */
export const POST = openRoute(async () => markDone(await importerId()));
