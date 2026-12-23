import { ApiError, route } from '@/lib/api';
import { istToday } from '@/lib/dates';
import { checkHeaders, flagDesignDupes, generateDesignTemplate, readImportFile, validateDesignRow } from '@/lib/import';
import { insertNumbers, takenNumbers } from '@/services/design.service';

/** The .xlsx template. */
export const GET = route(({ perms }) => perms.can_add_design, async () => new Response(new Uint8Array(generateDesignTemplate()), {
  headers: {
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="designs-template-${istToday()}.xlsx"`,
  },
}));

/** Preview, then import (multipart: file, commit). One column: the design number already in use. */
export const POST = route(({ perms }) => perms.can_add_design, async ({ request, access }) => {
  const form = await request.formData();
  const parsed = await readImportFile(form.get('file'));
  if ('error' in parsed) throw new ApiError(parsed.error);
  const headerError = checkHeaders(parsed.headers, ['Design Number']);
  if (headerError) throw new ApiError(headerError);

  const rows = flagDesignDupes(parsed.rows.map(validateDesignRow), await takenNumbers());
  const ok = rows.filter((r) => r.errors.length === 0);
  const bad = rows.length - ok.length;
  if (form.get('commit') !== 'true') {
    return { preview: true, totalRows: rows.length, validCount: ok.length, errorCount: bad, existingCount: rows.filter((r) => r.exists).length, rows };
  }
  if (ok.length === 0) throw new ApiError('No valid rows to import');
  const result = await insertNumbers(access.userId, ok.map((r) => r.designNo));
  return { preview: false, imported: result.imported, skipped: bad + result.skipped };
});
