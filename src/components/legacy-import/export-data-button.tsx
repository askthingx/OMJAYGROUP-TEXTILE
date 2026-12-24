'use client';

import { useState } from 'react';
import { ArrowLeft, DatabaseBackup, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { apiFetch, errMsg } from '@/lib/api-client';
import type { LegacyReport } from '@/services/legacy-import';

/** English only, and kept here, so the whole feature can be removed after the migration. */
const TEXT = {
  importButton: 'Export data',
  importAll: 'Export all DB data',
  importIntro: 'Copies all data of the old app into this app. First everything is only checked; nothing is saved until you confirm. Data already here is not changed.',
  importChecking: 'Checking…',
  importRunning: 'Importing… do not close this window',
  importChooseOutlet: 'Which outlet data do you want to migrate?',
  importOutlet: 'Outlets',
  importCheckChosen: 'Check selected',
  importBack: 'Back',
  importData: 'Data',
  importOld: 'Old',
  importAdding: 'Adding',
  importProblems: 'These stop the import. Nothing was saved.',
  importNotices: 'Read before you confirm',
  importAdjustments: 'Changed while importing (nothing is left out silently; old values are kept in the audit log)',
  importPasswords: 'These accounts need a password from you (Users and rights). Their old password could not be carried over. Set one after you mark the import as done.',
  importSwitchedOff: 'switched off',
  importReady: 'Check passed. Nothing is saved yet.',
  importConfirm: 'Confirm and import',
  importAgain: 'Check again',
  importDone: 'All data has been imported and checked.',
  importClose: 'Close',
  importVerify: 'The old data has been imported. Check it in the app. Then run again to bring the latest old data, or mark as done.',
  importRunAgain: 'Run again',
  importMarkDone: 'Mark as done',
  importDoneWarning: 'This is permanent. The button goes away and the data can never be imported again.',
  importDoneConfirm: 'Yes, mark as done',
  cancel: 'Cancel',
} as const;
const t = (key: keyof typeof TEXT) => TEXT[key];
const ROLES: Record<string, string> = { super_admin: 'Super admin', admin: 'Admin', user: 'User' };

/**
 * The copy of the old app's data: check, then confirm; after looking at the data, run again or mark as done.
 * On the login screen until it is marked done.
 */
export function ExportDataButton() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<'check' | 'run' | null>(null);
  const [report, setReport] = useState<LegacyReport | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  /** When the data now in the app was imported; null = not yet. */
  const [imported, setImported] = useState<string | null>(null);
  const [confirmDone, setConfirmDone] = useState(false);

  const openDialog = async () => {
    setOpen(true);
    setBusy('check');
    try {
      const status = await apiFetch<{ imported: { at: string } | null }>('/api/legacy-import');
      setImported(status.imported?.at ?? null);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(null);
    }
  };

  const markDone = async () => {
    setBusy('run');
    setError('');
    try {
      await apiFetch('/api/legacy-import/done', { method: 'POST' });
      window.location.reload();
    } catch (e) {
      setError(errMsg(e));
      setBusy(null);
    }
  };

  const send = async (kind: 'check' | 'run', outletIds: string[]) => {
    setBusy(kind);
    setError('');
    try {
      const result = await apiFetch<LegacyReport>(kind === 'check' ? '/api/legacy-import/check' : '/api/legacy-import', {
        method: 'POST', body: JSON.stringify({ outletIds, fingerprint: report?.fingerprint }),
      });
      setReport(result);
      if (kind === 'run' && !result.problems.length) {
        setDone(true);
        setImported(new Date().toISOString());
      }
    } catch (e) {
      setError(errMsg(e));
      // What was checked no longer holds.
      setReport((r) => (r ? { ...r, fingerprint: null } : r));
    } finally {
      setBusy(null);
    }
  };

  /** Back to the outlet list, with the ticks as they were. Nothing was saved by a check. */
  const back = () => {
    setError('');
    setReport((r) => (r ? { ...r, outletIds: [], counts: [], problems: [], adjustments: [], notices: [], newUsers: [], fingerprint: null } : r));
  };

  const onOpenChange = (next: boolean) => {
    if (busy) return;
    // After an import the whole app is loaded again, so the lists show the data.
    if (!next && done) window.location.reload();
    setOpen(next);
    if (!next && !done) { setChosen([]); setReport(null); setError(''); setConfirmDone(false); }
  };

  const ready = !done && !!report?.fingerprint;
  const list = (title: string, lines: string[], tone: string) => lines.length > 0 && (
    <section className="space-y-1">
      <h3 className={`text-sm font-semibold ${tone}`}>{title}</h3>
      <ul className="max-h-48 list-disc space-y-1 overflow-y-auto pl-5 text-xs">{lines.map((line) => <li key={line} className="break-words">{line}</li>)}</ul>
    </section>
  );

  return (
    <>
      <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={() => void openDialog()} title={t('importButton')}>
        <DatabaseBackup /> <span className="max-sm:sr-only">{t('importButton')}</span>
      </Button>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-2xl" showCloseButton={!busy}>
          <DialogHeader>
            <DialogTitle>{t('importAll')}</DialogTitle>
            <DialogDescription>{done ? t('importDone') : ready ? t('importReady') : imported ? t('importVerify') : t('importIntro')}</DialogDescription>
          </DialogHeader>

          {error && <p role="alert" className="text-sm font-medium text-destructive break-words">{error}</p>}

          {report && !report.outletIds.length && report.outlets.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm font-semibold">{t('importChooseOutlet')}</p>
              {report.outlets.map((o) => (
                <label key={o.id} className="flex cursor-pointer items-center gap-3 rounded-md border border-border px-3 py-2 text-sm">
                  <input type="checkbox" className="size-4" checked={chosen.includes(o.id)} disabled={!!busy}
                    onChange={(e) => setChosen((ids) => (e.target.checked ? [...ids, o.id] : ids.filter((id) => id !== o.id)))} />
                  <span className="flex-1 truncate">{o.name}</span><span className="text-muted-foreground">{o.rows}</span>
                </label>
              ))}
              <Button type="button" className="w-full" disabled={!!busy || !chosen.length} onClick={() => void send('check', chosen)}>
                {busy === 'check' && <Loader2 className="animate-spin" />}{t('importCheckChosen')}{chosen.length > 0 && ` (${chosen.length})`}
              </Button>
            </div>
          )}

          {report && report.outletIds.length > 0 && (
            <p className="text-sm">
              {t('importOutlet')}: <strong>{report.outlets.filter((o) => report.outletIds.includes(o.id)).map((o) => o.name).join(', ')}</strong>
            </p>
          )}

          {report && report.counts.length > 0 && (
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left"><th className="py-1 font-semibold">{t('importData')}</th><th className="text-right font-semibold">{t('importOld')}</th><th className="text-right font-semibold">{t('importAdding')}</th></tr></thead>
              <tbody>{report.counts.map((c) => (
                <tr key={c.table} className="border-b border-border/50"><td className="py-0.5">{c.table}</td><td className="text-right tabular-nums">{c.old}</td><td className="text-right tabular-nums">{c.adding}</td></tr>
              ))}</tbody>
            </table>
          )}

          {report && (
            <>
              {list(t('importProblems'), report.problems, 'text-destructive')}
              {list(`${t('importAdjustments')}: ${report.adjustments.length}`, report.adjustments, 'text-destructive')}
              {list(t('importNotices'), report.notices, '')}
              {list(t('importPasswords'), report.newUsers.map((u) => `${u.name} (${u.login}), ${ROLES[u.role]}${u.isActive ? '' : `, ${t('importSwitchedOff')}`}`), '')}
            </>
          )}

          {confirmDone && <p role="alert" className="rounded-md border border-destructive p-3 text-sm font-medium">{t('importDoneWarning')}</p>}

          <DialogFooter>
            {confirmDone ? (
              <>
                <Button type="button" variant="outline" disabled={!!busy} onClick={() => setConfirmDone(false)}>{t('cancel')}</Button>
                <Button type="button" variant="destructive" disabled={!!busy} onClick={() => void markDone()}>
                  {busy && <Loader2 className="animate-spin" />}{t('importDoneConfirm')}
                </Button>
              </>
            ) : (
              <>
                {!done && !!report?.outletIds.length && (
                  <Button type="button" variant="outline" className="sm:mr-auto" disabled={!!busy} onClick={back}>
                    <ArrowLeft />{t('importBack')}
                  </Button>
                )}
                {!done && !(report && !report.outletIds.length && report.outlets.length > 0) && (
                  <Button type="button" variant={ready ? 'outline' : 'default'} disabled={!!busy} onClick={() => void send('check', chosen)}>
                    {busy === 'check' && <Loader2 className="animate-spin" />}
                    {busy === 'check' ? t('importChecking') : report ? t('importAgain') : imported ? t('importRunAgain') : t('importAll')}
                  </Button>
                )}
                {done && (
                  <Button type="button" variant="outline" disabled={!!busy} onClick={() => { setDone(false); setReport(null); setChosen([]); void send('check', []); }}>
                    {t('importRunAgain')}
                  </Button>
                )}
                {ready && (
                  <Button type="button" disabled={!!busy} onClick={() => void send('run', chosen)}>
                    {busy === 'run' && <Loader2 className="animate-spin" />}
                    {busy === 'run' ? t('importRunning') : t('importConfirm')}
                  </Button>
                )}
                {imported && !ready && <Button type="button" disabled={!!busy} onClick={() => setConfirmDone(true)}>{t('importMarkDone')}</Button>}
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
