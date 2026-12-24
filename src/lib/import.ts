import * as XLSX from 'xlsx';
import { CUSTOM_NO_MESSAGE, CUSTOM_NO_RE, MOBILE_MESSAGE, MOBILE_RE } from '@/lib/rules';

/**
 * Excel import for parties and designs: a template with one [Sample] row, a per-row check that
 * collects errors, then a route that previews before it writes.
 */

export interface ImportRowBase {
  rowNumber: number;
  /** The row number in the worksheet itself, counting the header and skipped rows. */
  sheetRow: number;
  errors: string[];
  warnings: string[];
  /** Set during the preview when the row matches something already stored. */
  exists?: boolean;
}

export interface ParsedRow {
  rowNumber: number;
  sheetRow: number;
  data: Record<string, unknown>;
}

const GST_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export interface PartyImportRow extends ImportRowBase {
  name: string;
  mobile: string;
  address: string | null;
  gst: string | null;
}

export interface DesignImportRow extends ImportRowBase {
  designNo: string;
}

function cell(row: ParsedRow, ...names: string[]): string {
  for (const name of names) {
    const key = Object.keys(row.data).find((k) => String(k ?? '').trim().toLowerCase() === name.toLowerCase());
    if (key === undefined || row.data[key] === null || row.data[key] === undefined) continue;
    const value = row.data[key];
    // A phone or a design number typed as a number in Excel must stay digits, not "9.87e9".
    if (typeof value === 'number' && Number.isFinite(value)) return String(Math.trunc(value));
    return String(value).trim();
  }
  return '';
}

function base(row: ParsedRow): ImportRowBase {
  return { rowNumber: row.rowNumber, sheetRow: row.sheetRow, errors: [], warnings: [] };
}

export const PARTY_COLUMNS = ['Name', 'Mobile', 'Address', 'GST'];

export function validatePartyRow(row: ParsedRow): PartyImportRow {
  const out: PartyImportRow = { ...base(row), name: '', mobile: '', address: null, gst: null };

  out.name = cell(row, 'Name', 'Party', 'Party Name');
  if (!out.name) out.errors.push('Enter the party name');
  else if (out.name.length > 150) out.errors.push('Name is too long (150 characters at most)');

  let mobile = cell(row, 'Mobile', 'Contact Number', 'Phone').replace(/\D/g, '');
  if (mobile.length === 12 && mobile.startsWith('91')) mobile = mobile.slice(2);
  if (mobile.length === 11 && mobile.startsWith('0')) mobile = mobile.slice(1);
  if (!mobile) out.errors.push('Enter the mobile number');
  else if (!MOBILE_RE.test(mobile)) out.errors.push(MOBILE_MESSAGE);
  else out.mobile = mobile;

  const address = cell(row, 'Address');
  out.address = address || null;

  const gst = cell(row, 'GST', 'GST Number', 'GSTIN').toUpperCase();
  if (gst && !GST_RE.test(gst)) out.errors.push('GST number is not valid (15 characters, like 24ABCDE1234F1Z5)');
  else out.gst = gst || null;

  return out;
}

export function generatePartyTemplate(): Buffer {
  const ws = XLSX.utils.aoa_to_sheet([
    PARTY_COLUMNS,
    ['[Sample] Patel Traders', '9876543210', 'Ring Road, Surat', '24ABCDE1234F1Z5'],
  ]);
  ws['!cols'] = [{ wch: 28 }, { wch: 14 }, { wch: 28 }, { wch: 20 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Parties');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

export const DESIGN_COLUMNS = ['Design Number'];

export function validateDesignRow(row: ParsedRow): DesignImportRow {
  const out: DesignImportRow = { ...base(row), designNo: '' };
  const no = cell(row, 'Design Number', 'Design No', 'Number', 'design_no');
  if (!no) out.errors.push('Enter the design number');
  else if (!CUSTOM_NO_RE.test(no)) out.errors.push(CUSTOM_NO_MESSAGE);
  else out.designNo = no;
  return out;
}

export function generateDesignTemplate(): Buffer {
  const ws = XLSX.utils.aoa_to_sheet([DESIGN_COLUMNS, ['[Sample] DS-1001']]);
  ws['!cols'] = [{ wch: 24 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Designs');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

/** Reads the uploaded .xlsx. Returns a message when the file itself is wrong, before any row is judged. */
export async function readImportFile(file: FormDataEntryValue | null): Promise<{ error: string } | { headers: string[]; rows: ParsedRow[] }> {
  if (!(file instanceof File)) return { error: 'An .xlsx file is required' };
  if (file.size > 5 * 1024 * 1024) return { error: 'File size exceeds 5MB limit' };
  if (!file.name.endsWith('.xlsx')) return { error: 'Only .xlsx files are supported' };
  let sheet: unknown[][];
  try {
    const book = XLSX.read(Buffer.from(await file.arrayBuffer()), { type: 'buffer', cellDates: true });
    sheet = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[book.SheetNames[0]], { header: 1, raw: true, defval: null });
  } catch {
    return { error: 'Failed to parse Excel file' };
  }
  if (sheet.length === 0) return { error: 'File is empty' };

  const headers = sheet[0].map((h) => String(h ?? ''));
  const rows = sheet.slice(1)
    .map((row, index) => ({ row, sheetRow: index + 2 }))
    // Empty rows and the sample row are not data.
    .filter(({ row }) => row.some(Boolean) && !String(row[0] ?? '').includes('[Sample]'))
    .map(({ row, sheetRow }, index) => ({ rowNumber: index + 2, sheetRow, data: Object.fromEntries(headers.map((h, i) => [h, row[i] ?? null])) }));
  if (rows.length > 2000) return { error: 'That sheet has over 2000 rows. Split it up.' };
  return { headers, rows };
}

export function checkHeaders(headers: string[], required: string[]): string | null {
  const present = new Set(headers.map((h) => h.trim().toLowerCase()));
  const missing = required.find((r) => !present.has(r.toLowerCase()));
  return missing ? `This sheet has no "${missing}" column. Download the template and fill that in.` : null;
}

function markSheetDuplicates<T extends ImportRowBase>(rows: T[], fields: { get: (row: T) => string; label: string }[]): T[] {
  const seen = fields.map(() => new Set<string>());
  for (const row of rows) {
    fields.forEach((field, i) => {
      const key = field.get(row).trim().toLowerCase();
      if (!key) return;
      if (seen[i].has(key)) row.errors.push(`${field.label} appears twice in this sheet`);
      else seen[i].add(key);
    });
  }
  return rows;
}

function markExisting<T extends ImportRowBase>(rows: T[], existing: Set<string>, key: (row: T) => string, message: string): T[] {
  for (const row of rows) {
    const k = key(row).trim().toLowerCase();
    if (!k || !existing.has(k)) continue;
    row.exists = true;
    row.errors.push(message);
  }
  return rows;
}

export function flagPartyDupes(rows: PartyImportRow[], taken: { names: Set<string>; mobiles: Set<string> }) {
  let next = markSheetDuplicates(rows, [
    { get: (r) => r.name, label: 'This name' },
    { get: (r) => r.mobile, label: 'This mobile number' },
  ]);
  next = markExisting(next, taken.names, (r) => r.name, 'A party with this name already exists');
  next = markExisting(next, taken.mobiles, (r) => r.mobile, 'This mobile number is already used by another party');
  return next;
}

export function flagDesignDupes(rows: DesignImportRow[], taken: Set<string>) {
  const next = markSheetDuplicates(rows, [{ get: (r) => r.designNo, label: 'This number' }]);
  return markExisting(next, taken, (r) => r.designNo, 'This number is already used. Please choose another.');
}
