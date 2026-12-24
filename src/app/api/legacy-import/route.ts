import { ApiError, openRoute } from '@/lib/api';
import { isUuid } from '@/lib/rules';
import { importerId, importStatus, runImport } from '@/services/legacy-import';

/** Whether an import is already in place. */
export const GET = openRoute(() => importStatus());

/** The import itself (again replaces the earlier one). Refused once marked done. */
export const POST = openRoute(async (request) => {
  const { outletIds, fingerprint } = ((await request.json().catch(() => null)) ?? {}) as { outletIds?: unknown; fingerprint?: unknown };
  const chosen = Array.isArray(outletIds) ? outletIds.filter(isUuid) : [];
  if (!chosen.length || typeof fingerprint !== 'string') throw new ApiError('Check the data first');
  return runImport(await importerId(), chosen, true, fingerprint);
});
