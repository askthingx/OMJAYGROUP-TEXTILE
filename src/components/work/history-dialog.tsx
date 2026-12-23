'use client';

import { flowOf } from '@/lib/steps';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { Loader2, Pencil, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { UnlockCountBadge } from '@/components/ui/unlock-count-badge';
import { errMsg, apiFetch } from '@/lib/api-client';
import { translateReason, type WorkKey } from '@/lib/i18n';
import { useApp } from './provider';

interface StepEntry { id: string; action: 'forward' | 'reverse' | 'edit'; from_step: number; to_step: number; reason: string | null; created_at: string; by: string; design_no: string | null }
interface RefinishEntry { id: string; action: 'forward' | 'reverse'; from_status: string; to_status: string; reason: string | null; created_at: string; by: string; design_no: string | null }

const RF_LABEL: Record<string, WorkKey> = { received: 'rfReceived', completed: 'rfCompleted', delivered: 'rfDelivered' };
const when = (iso: string) => format(new Date(iso), 'd MMM yyyy, h:mm a');
/** The step an entry is about: a forward move finishes `to_step`, an undo reopens `from_step`. */
const stepOf = (e: StepEntry) => (e.action === 'forward' ? e.to_step : e.from_step);
/** A change of a step's remark (the log also holds piece / rate edits, which are not about a step). */
const isRemarkEdit = (e: StepEntry) => e.action === 'edit' && (e.reason ?? '').startsWith('Remark:');
/** "Remark: old → new" as the two parts. */
const remarkChange = (e: StepEntry) => {
  const [from, to] = (e.reason ?? '').replace(/^Remark:\s*/, '').split(' → ');
  return { from: from || '—', to: to || '—' };
};

/** Read-only history. Nothing here can be edited. */
export function HistoryDialog({ open, onClose, kind, id, title, stepNo, designNo }: {
  open: boolean;
  onClose: () => void;
  kind: 'challan' | 'refinish';
  id: string | null;
  title: string;
  /** Challan only: open straight onto one step's own history (from its undo-count badge). */
  stepNo?: number | null;
  /** Challan only: show just this design's records (the old whole-challan ones too). */
  designNo?: string | null;
}) {
  const { t, lang, stepName, steps: stepCfg } = useApp();
  /** Position of a step in the flow, so the history reads in the order the work is done (a step no longer shown goes last). */
  const flowIdx = (id: number) => { const i = flowOf(stepCfg).indexOf(id); return i < 0 ? 1000 + id : i; };
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<(StepEntry | RefinishEntry)[]>([]);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setRows([]); // never show the previous record's lines while this one loads
    try {
      const path = kind === 'challan' ? 'challans' : 'refinish';
      setRows(await apiFetch(`/api/${path}/${id}/history`));
    } catch (e) {
      toast.error(errMsg(e, t('failed')));
      onClose();
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onClose is a fresh function every render; only the request inputs matter
  }, [id, kind, t]);

  useEffect(() => {
     
    if (open) void load();
  }, [open, load]);

  const stepRows = useMemo(() => (rows as StepEntry[]).filter((e) => !designNo || !e.design_no || e.design_no === designNo), [rows, designNo]);
  /** step number -> its entries, newest first (the endpoint already sorts newest first). */
  const byStep = useMemo(() => {
    const m = new Map<number, StepEntry[]>();
    if (kind !== 'challan') return m;
    for (const e of stepRows) if (e.action !== 'edit' || isRemarkEdit(e)) m.set(stepOf(e), [...(m.get(stepOf(e)) ?? []), e]);
    return m;
  }, [stepRows, kind]);
  /** The same records per design (a record with no design is an old whole-challan move: "All designs"). */
  const byDesign = useMemo(() => {
    const m = new Map<string, Map<number, StepEntry[]>>();
    if (kind !== 'challan') return m;
    for (const e of stepRows) {
      if (e.action === 'edit') continue; // remark changes show inside their step's own history
      const steps = m.get(e.design_no ?? '') ?? new Map<number, StepEntry[]>();
      steps.set(stepOf(e), [...(steps.get(stepOf(e)) ?? []), e]);
      m.set(e.design_no ?? '', steps);
    }
    return m;
  }, [stepRows, kind]);
  /** Pieces / rate changes made after work started, newest first. Rate is money, so a non-admin's
   *  entries come back with `reason: null` (see the API) and are left out here, not shown blank. */
  const edits = useMemo(() => (kind === 'challan' ? stepRows.filter((e) => e.action === 'edit' && !isRemarkEdit(e) && e.reason) : []), [stepRows, kind]);

  const stepLabel = (n: number) => stepName(n);
  /** One record: when, and by whom. */
  const line = (e: { created_at: string; by: string }) => `${when(e.created_at)} · ${t('by')} ${e.by || '—'}`;

  return (
    <>
      {/* Overall (the ⓘ on a challan): one line per step that has a record. Nothing here is clickable. */}
      <Dialog open={open && stepNo == null} onOpenChange={(o) => { if (!o) onClose(); }}>
        <DialogContent className="max-h-[80vh] gap-3 overflow-y-auto p-4 sm:max-w-md">
          <DialogHeader className="space-y-0.5">
            <DialogTitle className="text-base">{t('history')}</DialogTitle>
            <DialogDescription className="sr-only">{title}</DialogDescription>
          </DialogHeader>

          {loading ? (
            <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
          ) : rows.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground sm:text-sm">{t('noHistory')}</p>
          ) : kind === 'challan' ? (
            <ul className="divide-y rounded-md border">
              {Array.from(byDesign.entries()).map(([designNo, steps]) => (
                <Fragment key={designNo}>
                  {/* A design's name above its own steps; shown when the challan has more than one group. */}
                  {byDesign.size > 1 && <li className="bg-muted/40 px-3 py-1.5 text-xs font-bold">{designNo || t('allDesigns')}</li>}
                  {Array.from(steps.keys()).sort((a, b) => flowIdx(a) - flowIdx(b)).map((n) => {
                    const list = steps.get(n)!;
                    const lastDone = list.find((e) => e.action === 'forward');
                    const undone = list.filter((e) => e.action === 'reverse').length;
                    return (
                      <li key={n} className="flex items-center gap-2 px-3 py-2 text-xs">
                        <span className="min-w-0 flex-1">
                          <span className="font-medium">{stepLabel(n)}</span>
                          <span className="text-muted-foreground"> · {lastDone ? line(lastDone) : t('undone')}</span>
                          {lastDone?.reason && <span className="mt-0.5 block font-medium text-destructive [overflow-wrap:anywhere]">{lastDone.reason}</span>}
                        </span>
                        <UnlockCountBadge count={undone} title={t('reversedTimes')} />
                      </li>
                    );
                  })}
                </Fragment>
              ))}
              {edits.length > 0 && (
                <li className="space-y-1 bg-muted/30 px-3 py-2 text-xs">
                  <p className="font-semibold">{t('changesLog')}</p>
                  {edits.map((e) => (
                    <p key={e.id} className="[overflow-wrap:anywhere]">
                      <span className="text-muted-foreground">{line(e)}</span><br />{e.reason}
                    </p>
                  ))}
                </li>
              )}
            </ul>
          ) : (
            <ul className="divide-y rounded-md border">
              {(rows as RefinishEntry[]).map((e) => (
                <li key={e.id} className="px-3 py-2 text-xs">
                  <span className="flex items-center gap-1.5">
                    {e.action === 'reverse' && <Undo2 className="h-3.5 w-3.5 shrink-0 text-destructive" />}
                    <span className="min-w-0">
                      {e.design_no && <span className="font-bold tabular-nums">{e.design_no} · </span>}
                      <span className="font-medium">{t(RF_LABEL[e.from_status])} → {t(RF_LABEL[e.to_status])}</span>
                      <span className="text-muted-foreground"> · {line(e)}</span>
                    </span>
                  </span>
                  {e.reason && (e.action === 'reverse'
                    ? <p className="mt-0.5">{t('reason')}: {translateReason(e.reason, lang)}</p>
                    : <p className="mt-0.5 font-medium text-destructive [overflow-wrap:anywhere]">{e.reason}</p>)}
                </li>
              ))}
            </ul>
          )}

          <DialogFooter><Button variant="outline" size="sm" onClick={onClose}>{t('close')}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* One step (from its undo-count badge): every time it was done or undone, and why. Just the records. */}
      <Dialog open={open && kind === 'challan' && stepNo != null} onOpenChange={(o) => { if (!o) onClose(); }}>
        <DialogContent className="max-h-[70vh] gap-3 overflow-y-auto p-4 sm:max-w-xs">
          <DialogHeader className="space-y-0.5">
            <DialogTitle className="text-base">{t('history')}</DialogTitle>
            <DialogDescription className="sr-only">{title}</DialogDescription>
          </DialogHeader>
          {loading ? (
            <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
          ) : (
            <ul className="divide-y rounded-md border">
              {(stepNo != null ? byStep.get(stepNo) ?? [] : []).map((e) => (
                <li key={e.id} className="space-y-0.5 px-3 py-2 text-xs">
                  {/* Line 1: when and by whom (a small undo icon marks an undone step). Line 2: why. */}
                  <p className="flex items-center gap-1.5 text-muted-foreground">
                    {e.action === 'reverse' && <Undo2 className="h-3.5 w-3.5 shrink-0 text-destructive" aria-label={t('undone')} />}
                    {e.action === 'edit' && <Pencil className="h-3.5 w-3.5 shrink-0" aria-label={t('edit')} />}
                    <span>{e.design_no ? `${e.design_no} · ` : ''}{line(e)}</span>
                  </p>
                  {e.action === 'edit' ? (
                    <div className="space-y-0.5 [overflow-wrap:anywhere]">
                      <p className="font-semibold">{t('remarkEdited')}</p>
                      <p><span className="text-muted-foreground">{t('remarkWas')}: </span>{remarkChange(e).from}</p>
                      <p><span className="text-muted-foreground">{t('remarkNow')}: </span><span className="font-medium text-destructive">{remarkChange(e).to}</span></p>
                    </div>
                  ) : e.reason && (e.action === 'reverse'
                    ? <p>{t('reason')}: {translateReason(e.reason, lang)}</p>
                    : <p className="font-medium text-destructive [overflow-wrap:anywhere]">{e.reason}</p>)}
                </li>
              ))}
              {stepNo != null && (byStep.get(stepNo)?.length ?? 0) === 0 && (
                <li className="px-3 py-3 text-center text-xs text-muted-foreground">{t('noHistory')}</li>
              )}
            </ul>
          )}
          <DialogFooter><Button variant="outline" size="sm" onClick={onClose}>{t('close')}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
