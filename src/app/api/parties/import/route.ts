import { ApiError, route } from '@/lib/api';
import { istToday } from '@/lib/dates';
import { checkHeaders, flagPartyDupes, generatePartyTemplate, readImportFile, validatePartyRow } from '@/lib/import';
import { createParty, takenParties } from '@/services/party.service';

/** The .xlsx template. */
export const GET = route(({ perms }) => perms.can_add_party, async () => new Response(new Uint8Array(generatePartyTemplate()), {
  headers: {
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="parties-template-${istToday()}.xlsx"`,
  },
}));

/**
 * Preview, then import (multipart: file, commit). Name and mobile are required, the same as the
 * Add form. A name or mobile already stored, or twice in the sheet, is skipped.
 */
export const POST = route(({ perms }) => perms.can_add_party, async ({ request, access }) => {
  const form = await request.formData();
  const parsed = await readImportFile(form.get('file'));
  if ('error' in parsed) throw new ApiError(parsed.error);
  const headerError = checkHeaders(parsed.headers, ['Name', 'Mobile']);
  if (headerError) throw new ApiError(headerError);

  const rows = flagPartyDupes(parsed.rows.map(validatePartyRow), await takenParties());
  const ok = rows.filter((r) => r.errors.length === 0);
  const bad = rows.length - ok.length;
  if (form.get('commit') !== 'true') {
    return { preview: true, totalRows: rows.length, validCount: ok.length, errorCount: bad, existingCount: rows.filter((r) => r.exists).length, rows };
  }
  if (ok.length === 0) throw new ApiError('No valid rows to import');

  let imported = 0;
  for (const row of ok) {
    try {
      await createParty(access.userId, row);
      imported += 1;
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
    }
  }
  return { preview: false, imported, skipped: rows.length - imported };
});
