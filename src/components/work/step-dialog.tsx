'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { apiFetch } from '@/lib/api-client';
import { jobWorkerLabel } from '@/lib/jobwork';
import type { Jobworker } from '@/services/jobworker.service';
import type { WorkKey } from '@/lib/i18n';
import { useApp } from './provider';
import { ConfirmDiscard } from './confirm-delete';

const REASONS: WorkKey[] = ['reasonWrongTap', 'reasonWrongDesign', 'reasonProblem', 'reasonOther'];
const REMARK_MAX = 200;

/**
 * The confirmation a status change goes through: a small card with what is being changed, then
 *   - going forward: an optional Remark (it shows in red under that status afterwards),
 *   - undoing (`askReason`): a required reason, picked from a list (or typed under "Other").
 * There is no PIN: the signed-in user's permission is the check, and the log records who did it.
 *
 * `onSubmit` receives the remark / reason text ('' when none) and should throw an Error carrying the
 * server's message on failure; it is shown here so the person can try again.
 */
export function StepDialog({ open, title, color, icon: HeadIcon, info, askReason, jobGroup, onClose, onSubmit }: {
  open: boolean;
  title: string;
  /** Department colour (OKLCH) for the round icon. */
  color?: string;
  icon?: LucideIcon;
  /** What is being confirmed: usually the design photos, number and pieces. */
  info?: React.ReactNode;
  /** Undo: the reason is required. */
  askReason?: boolean;
  /** Starting Production / Stitch / Value Add: ask whether it is done in-house or given to a job worker (of this main step). */
  jobGroup?: string | null;
  onClose: () => void;
  onSubmit: (reason: string, jobWorkerId?: string | null) => Promise<void>;
}) {
  const { t } = useApp();
  const [job, setJob] = useState(false);
  const [workers, setWorkers] = useState<Jobworker[] | null>(null);
  const [workerId, setWorkerId] = useState('');
  const [reasonKey, setReasonKey] = useState<WorkKey | ''>('');
  const [other, setOther] = useState('');
  const [remark, setRemark] = useState('');
  const [busy, setBusy] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    if (!open) return;
    setReasonKey(''); setOther(''); setRemark(''); setError(''); setBusy(false); setAsking(false);
    setJob(false); setWorkerId(''); setWorkers(null);
  }, [open]);

  // The job workers of this main step, read when the question is shown.
  useEffect(() => {
    if (!open || !jobGroup || askReason) return;
    let live = true;
    apiFetch<{ jobworkers: Jobworker[] }>(`/api/jobworkers?activeOnly=1&group=${jobGroup}`)
      .then((d) => { if (live) setWorkers(d.jobworkers); })
      .catch(() => { if (live) setWorkers([]); });
    return () => { live = false; };
  }, [open, jobGroup, askReason]);
  const asksJob = !!jobGroup && !askReason;

  const text = askReason ? (reasonKey === 'reasonOther' ? other.trim() : reasonKey ? t(reasonKey) : '') : remark.trim();
  /** Something typed or chosen: a stray tap outside asks before throwing it away. */
  const dirty = remark.trim() !== '' || other.trim() !== '' || reasonKey !== '' || job;
  const canSubmit = !busy && (!askReason || text.length > 0) && (!asksJob || !job || !!workerId);

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError('');
    try {
      await onSubmit(text, asksJob && job ? workerId : null);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t('failed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) { if (dirty) setAsking(true); else onClose(); } }}>
      <DialogContent
        className="max-w-[calc(100%-2rem)] grid-cols-[minmax(0,1fr)] gap-3 overflow-x-hidden p-4 sm:max-w-xs"
        // Going forward the only field is an optional remark: do not focus it (on a phone that pops the keyboard up over the
        // screen). Focus goes to Confirm on a computer, so Enter confirms; on a touch screen nothing is focused.
        // (Undo has a required reason, so the dialog keeps its normal focus there.)
        onOpenAutoFocus={askReason ? undefined : (e) => {
          e.preventDefault();
          if (!window.matchMedia('(pointer: coarse)').matches) confirmRef.current?.focus();
        }}
      >
        <DialogHeader className="items-center space-y-1 text-center">
          {HeadIcon && (
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-full text-white" style={{ backgroundColor: color ?? 'var(--foreground)' }}>
              <HeadIcon className="h-6 w-6" />
            </span>
          )}
          <DialogTitle className="text-lg font-bold">{title}</DialogTitle>
          <DialogDescription className="sr-only">{t('confirm')}</DialogDescription>
        </DialogHeader>

        {info && <div className="min-w-0 rounded-lg border bg-muted/40 p-2">{info}</div>}

        {asksJob && (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1" role="group">
              {([false, true] as const).map((on) => (
                <button
                  key={String(on)} type="button" aria-pressed={job === on} onClick={() => setJob(on)}
                  className={cn(
                    'rounded-lg px-2 py-2 text-sm font-bold transition',
                    job === on ? 'bg-foreground text-background shadow-md ring-2 ring-foreground/20' : 'text-muted-foreground hover:bg-background/60',
                  )}
                >
                  {t(on ? 'jobWork' : 'inHouse')}
                </button>
              ))}
            </div>
            {job && (workers === null ? (
              <div className="flex justify-center py-1"><Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /></div>
            ) : workers.length === 0 ? (
              <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-800">{t('noJobworkerForStep')}</p>
            ) : (
              <Select value={workerId} onValueChange={setWorkerId}>
                <SelectTrigger className="h-9 w-full min-w-0 text-left *:data-[slot=select-value]:block *:data-[slot=select-value]:truncate" aria-label={t('pickJobworker')}><SelectValue placeholder={t('pickJobworker')} /></SelectTrigger>
                <SelectContent className="max-w-(--radix-select-trigger-width)">
                  {workers.map((w) => <SelectItem key={w.id} value={w.id} className="[overflow-wrap:anywhere]">{jobWorkerLabel(w)}</SelectItem>)}
                </SelectContent>
              </Select>
            ))}
          </div>
        )}

        {askReason ? (
          <div className="space-y-1">
            <Label className="text-xs">{t('reason')}</Label>
            <Select value={reasonKey} onValueChange={(v) => setReasonKey(v as WorkKey)}>
              <SelectTrigger className="h-9 w-full"><SelectValue placeholder={t('reason')} /></SelectTrigger>
              <SelectContent>
                {REASONS.map((k) => <SelectItem key={k} value={k}>{t(k)}</SelectItem>)}
              </SelectContent>
            </Select>
            {reasonKey === 'reasonOther' && (
              <Input autoFocus className="h-9" value={other} maxLength={REMARK_MAX} onChange={(e) => setOther(e.target.value)} placeholder={t('reason')} />
            )}
          </div>
        ) : (
          <div className="space-y-1">
            <Label className="text-xs">{t('remark')} <span className="font-normal text-muted-foreground">({t('optional')})</span></Label>
            <Input
              className="h-9" value={remark} maxLength={REMARK_MAX} placeholder={t('remarkHint')}
              onChange={(e) => setRemark(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); void submit(); } }}
            />
          </div>
        )}

        {error && <p className="text-xs text-destructive" role="alert">{error}</p>}

        <DialogFooter className="gap-2 sm:justify-center sm:gap-2">
          <Button ref={confirmRef} size="sm" onClick={() => void submit()} disabled={!canSubmit}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}{asksJob && job ? t('jobSend') : t('confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
      <ConfirmDiscard open={asking} onKeep={() => setAsking(false)} onDiscard={() => { setAsking(false); onClose(); }} />
    </Dialog>
  );
}
