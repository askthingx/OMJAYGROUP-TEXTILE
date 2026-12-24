'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, CheckCircle2, Download, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FileDropzone } from '@/components/ui/file-dropzone';
import { useApp } from './provider';
import { ConfirmDiscard } from './confirm-delete';

export type ImportKind = 'parties' | 'designs';

interface PreviewRow {
  rowNumber: number;
  sheetRow?: number;
  name?: string;
  mobile?: string;
  designNo?: string;
  errors: string[];
  warnings: string[];
}

/**
 * Excel import in the same three steps as Stitch team: download a template,
 * drop the file, see a preview, then import. The preview writes nothing.
 * Rows with problems are listed first and are skipped, so a half-good sheet
 * never half-writes.
 */
export function ImportSheet({ open, onOpenChange, kind, onImported }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  kind: ImportKind;
  onImported: () => void;
}) {
  const { t } = useApp();
  const endpoint = kind === 'parties' ? '/api/parties/import' : '/api/designs/import';
  const title = kind === 'parties' ? t('importParties') : t('importDesigns');
  const describe = kind === 'parties' ? t('importPartiesHint') : t('importDesignsHint');
  const noun = kind === 'parties' ? t('party') : t('design');

  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<PreviewRow[] | null>(null);
  const [counts, setCounts] = useState({ valid: 0, errors: 0, existing: 0 });
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [asking, setAsking] = useState(false);

  const reset = () => {
    setFile(null);
    setRows(null);
    setCounts({ valid: 0, errors: 0, existing: 0 });
  };

  const downloadTemplate = async () => {
    try {
      const res = await fetch(`${endpoint}`);
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || t('templateFailed'));
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${kind}-template-${new Date().toISOString().slice(0, 10)}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('templateFailed'));
    }
  };

  const send = async (commit: boolean, chosen?: File) => {
    const target = chosen ?? file;
    if (!target) return;
    setBusy(true);
    if (commit) setImporting(true);
    try {
      const form = new FormData();
      form.append('file', target);
      form.append('commit', String(commit));

      const res = await fetch(endpoint, { method: 'POST', body: form });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || t('importFailed'));

      if (d.preview) {
        setRows(d.rows ?? []);
        setCounts({ valid: d.validCount ?? 0, errors: d.errorCount ?? 0, existing: d.existingCount ?? 0 });
        return;
      }

      toast.success(
        `${d.imported} ${noun} ${t('imported')}` + (d.skipped ? ` · ${d.skipped} ${t('skipped')}` : ''),
      );
      onImported();
      onOpenChange(false);
      reset();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('importFailed'));
    } finally {
      setBusy(false);
      setImporting(false);
    }
  };

  /** Close (X, outside tap, Esc, Cancel): with a file chosen, ask first so it is not lost by a stray tap. */
  const close = () => {
    if (importing) return;
    if (file) { setAsking(true); return; }
    onOpenChange(false); reset();
  };

  const pick = (f: File) => {
    setFile(f);
    setRows(null);
    send(false, f);
  };

  const sorted = rows ? [...rows].sort((a, b) => b.errors.length - a.errors.length) : null;
  const label = (r: PreviewRow) => r.name || r.designNo || r.mobile || `${t('sheetRow')} ${r.sheetRow ?? r.rowNumber}`;

  return (
    <Dialog open={open} onOpenChange={(v) => { if (v) onOpenChange(true); else close(); }}>
      <DialogContent className="max-h-[90vh] gap-3 overflow-y-auto p-4 sm:max-w-2xl sm:gap-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{describe}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <Button variant="outline" size="sm" className="h-9" onClick={downloadTemplate}>
            <Download className="mr-1.5 h-4 w-4" />
            {t('downloadTemplate')}
          </Button>

          <FileDropzone
            file={file} onFile={pick} disabled={busy} hint={t('importHint')}
            idleText={t('dropFile')} overText={t('dropHere')}
          />

          {busy && !rows && (
            <div className="flex items-center justify-center gap-2 py-4 text-xs text-muted-foreground sm:text-sm">
              <Loader2 className="h-4 w-4 animate-spin" /> {t('checkingSheet')}
            </div>
          )}

          {sorted && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-3 text-xs sm:text-sm">
                <span className="inline-flex items-center gap-1.5 text-green-700">
                  <CheckCircle2 className="h-4 w-4" />
                  {counts.valid} {t('importReady')}
                </span>
                {counts.errors > 0 && (
                  <span className="inline-flex items-center gap-1.5 text-destructive">
                    <AlertTriangle className="h-4 w-4" />
                    {counts.errors} {t('importProblems')}
                  </span>
                )}
                {counts.existing > 0 && (
                  <span className="text-muted-foreground">{counts.existing} {t('importAlready')}</span>
                )}
              </div>

              <div className="max-h-64 overflow-y-auto rounded-lg border border-border">
                {sorted.map((r) => (
                  <div
                    key={`${r.sheetRow ?? r.rowNumber}`}
                    className="flex items-start justify-between gap-3 border-b border-border px-3 py-2 last:border-b-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium sm:text-sm">{label(r)}</p>
                      <p className="text-xs text-muted-foreground">
                        {t('sheetRow')} {r.sheetRow ?? r.rowNumber}
                        {r.mobile ? ` · ${r.mobile}` : ''}
                      </p>
                      {r.errors.map((e, i) => <p key={i} className="text-xs text-destructive">{e}</p>)}
                      {r.warnings.map((w, i) => <p key={i} className="text-xs text-amber-600">{w}</p>)}
                    </div>
                    {r.errors.length === 0 && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={importing}>{t('cancel')}</Button>
          <Button onClick={() => send(true)} disabled={!file || busy || counts.valid === 0}>
            {importing
              ? <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> {t('importing')}</>
              : `${t('bulkImport')} ${counts.valid || ''} ${noun}`.trim()}
          </Button>
        </DialogFooter>
      </DialogContent>
      <ConfirmDiscard open={asking} onKeep={() => setAsking(false)} onDiscard={() => { setAsking(false); onOpenChange(false); reset(); }} />
    </Dialog>
  );
}
