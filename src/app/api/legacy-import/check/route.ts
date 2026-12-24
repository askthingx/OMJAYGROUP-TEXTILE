import { openRoute } from '@/lib/api';
import { isUuid } from '@/lib/rules';
import { importerId, runImport } from '@/services/legacy-import';

/** Tries the whole import and rolls it back. */
export const POST = openRoute(async (request) => {
  const ids = ((await request.json().catch(() => null)) as { outletIds?: unknown } | null)?.outletIds;
  return runImport(await importerId(), Array.isArray(ids) ? ids.filter(isUuid) : [], false);
});
