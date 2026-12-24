'use client';

import { format } from 'date-fns';
import { Check, History, Lock, Pencil, Undo2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SECTIONS, OK_COLOR } from '@/lib/sections';
import type { PermKey } from '@/lib/permissions';
import { baseGroup, doneIdsOf, isFinished, lastDoneId, nextStepId, shownStepsOfSection, stepGroup, undoBlockedByRefinish } from '@/lib/steps';
import type { StepGroup } from '@/lib/permissions';
import type { Challan } from '@/services/challan.service';
import { UnlockCountBadge } from '@/components/ui/unlock-count-badge';
import { useApp } from './provider';
import { SECTION_ICON } from './process-bar';
import { daysBetween, istDay } from './challan-age';
import { jobSpanOfStep, jobWorkerLabel } from '@/lib/jobwork';
import type { ChallanAction } from './challan-card';

const OK = OK_COLOR;
/** The five line departments in order (Refinish sits outside the line). */
const LINE = SECTIONS.filter((s) => s.order < 90);

/**
 * The challan's whole journey as one vertical column: the 10 steps grouped by their 5 departments,
 * in order. Done steps are green, the one next step is lit with its green "Do" button, the rest wait
 * locked. Each department wears its colour as the signal; green is the single advance action, rose the
 * undo. This is the heart of the dedicated challan page (replaces the old inline dropdown grid).
 */
export function ChallanJourney({ challan, designId, onAction, onStepHistory, onEditRemark }: {
  challan: Challan;
  /** The design whose steps are shown; null = "All designs" (the slowest design's level). */
  designId: string | null;
  onAction: (a: ChallanAction) => void;
  onStepHistory: (c: Challan, stepNo: number) => void;
  /** Opens the remark editor for a done step; needs the "Edit remark" right. */
  onEditRemark?: (stepNo: number, current: string) => void;
}) {
  const { perms, isAdmin, t, steps: cfg, stepName, actionName, sectionName } = useApp();
  const item = designId ? challan.items.find((i) => i.design_id === designId) ?? null : null;
  const done = item ? item.steps_done : challan.steps_done;
  const reverseCounts = item ? item.reverse_counts : challan.reverse_counts;
  const remarks = item ? item.remarks : challan.remarks;
  const remarkEdits = (item ? item.remark_edits : challan.remark_edits) ?? {};
  const doneAt = (item ? item.done_at : challan.done_at) ?? {};
  const jobs = (item ? item.jobs : challan.jobs) ?? {};
  /** When a step was done and how many days after the challan was made: "26 Oct · 10 days". */
  const stamp = (n: number) => {
    const at = doneAt[n];
    if (!at) return null;
    const d = daysBetween(challan.challan_date, at);
    return (
      <span className="num shrink-0 whitespace-nowrap text-[length:var(--tx-fs-11,11px)] font-medium text-muted-foreground" title={at}>
        {format(new Date(`${istDay(at)}T00:00:00`), 'd MMM')} · {d} {d === 1 ? t('day') : t('days')}
      </span>
    );
  };
  /** Job work of the main step this step sits in: who has it, and whether this step is where it is sent or received. */
  const jobOf = (n: number) => {
    const span = jobSpanOfStep(cfg, n);
    const job = span ? jobs[span.group] : undefined;
    // Production, Stitch and Value Add have two steps each: the first sends the work out (Sent), the second takes it back (Received).
    return span && job ? { job, sends: n === span.first && n !== span.receive, receives: n === span.receive } : null;
  };
  // Steps run along the flow's list (hidden ones are not in it): these are step IDs.
  const nextNo = nextStepId(cfg, done) ?? 0;
  const lastDoneNo = lastDoneId(cfg, done);
  const doneSet = new Set(doneIdsOf(cfg, done));
  const finished = isFinished(cfg, done);
  const locked = (stepNo: number) => undoBlockedByRefinish(cfg, challan.has_refinish, stepNo, isAdmin);
  const canRemark = isAdmin || perms.can_remark_challan;
  const can = (kind: 'add' | 'reverse', stepNo: number) => isAdmin || perms[`can_${kind}_${stepGroup(cfg, stepNo)}` as PermKey];
  const stepLabel = (n: number) => stepName(n);
  // A step the flow shows its own name everywhere; otherwise the waiting form is the "Start ..." action.
  const actionLabel = (n: number) => actionName(n);

  const mixed = !item && challan.items.some((i) => i.steps_done !== challan.items[0].steps_done);
  /** "All designs" view with designs at different steps: a step not done by everyone shows how many designs already did it. */
  const aheadOf = (n: number) => (mixed ? challan.items.filter((i) => doneIdsOf(cfg, i.steps_done).includes(n)).length : 0);
  const ahead = (n: number) => {
    const k = aheadOf(n);
    return k > 0 ? <span className="shrink-0 text-[10.5px] font-semibold text-muted-foreground">{k}/{challan.items.length} {t('designs')}</span> : null;
  };

  return (
    <div className="space-y-2.5">
      {mixed && <p className="rounded-xl bg-muted/50 p-2.5 text-xs text-muted-foreground">{t('allViewHint')}</p>}
      {/* the flow's main steps in its own order; one of its own wears the colour and icon of the built-in one it sits behind. */}
      {cfg.groupOrder.filter((key) => shownStepsOfSection(cfg, key).length > 0).map((key) => {
        const base = LINE.find((x) => x.key === baseGroup(cfg, key)) ?? LINE[0];
        return { key, color: base.color, base: base.key as StepGroup, labelKey: base.labelKey, own: cfg.customGroups.find((g) => g.key === key) };
      }).map((sec, si) => {
        const Icon = SECTION_ICON[sec.base];
        const accent = sec.color;
        const steps = shownStepsOfSection(cfg, sec.key);
        const deptDone = steps.every((n) => doneSet.has(n));
        const deptActive = !deptDone && steps.includes(nextNo) && !finished;
        const lit = deptDone || deptActive;
        const status = deptDone ? t('allDone') : deptActive ? t('inProgress') : t('locked');
        const statusColor = deptDone ? OK : deptActive ? accent : 'var(--muted-foreground)';

        return (
          // Each department is its own glass panel with a top accent bar — lit in its colour while active/done.
          <div key={sec.key} className="tx-card t-shadow-sm relative overflow-hidden rounded-[18px] p-3 md:p-3.5">
            <span aria-hidden className="absolute inset-x-0 top-0 h-[3px]" style={{ background: lit ? accent : 'var(--tx-stroke)', opacity: deptActive ? 1 : deptDone ? 0.85 : 0.4, boxShadow: deptActive ? `0 0 14px -2px ${accent}` : undefined }} />
            <div className="mb-2.5 flex items-center gap-2.5">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-[10px]" style={lit ? { backgroundColor: accent, color: '#fff', boxShadow: `0 0 16px -4px ${accent}` } : { backgroundColor: 'var(--muted)', color: 'var(--muted-foreground)' }}>
                <Icon className="h-3.5 w-3.5" />
              </span>
              <span className={cn('text-xs sm:text-sm font-bold', !lit && 'text-muted-foreground')}>{si + 1}. {sectionName(sec.key, sec.labelKey)}</span>
              <span className="ml-auto rounded-full px-2 py-0.5 text-[length:var(--tx-fs-10,10px)] font-semibold" style={{ backgroundColor: `color-mix(in oklch, ${statusColor} 14%, var(--card))`, color: statusColor }}>{status}</span>
            </div>

            <div className="space-y-1.5">
              {steps.map((n) => {
                const reversed = reverseCounts[n] ?? 0;
                const edited = remarkEdits[n] ?? 0;
                // The one history button: the undo count when the step was undone, otherwise a small clock when only its
                // remark was changed. Both open the step's Work History (which lists undos AND remark changes).
                const badge = reversed > 0 ? (
                  <button type="button" title={t('history')} onClick={() => onStepHistory(challan, n)}>
                    <UnlockCountBadge count={reversed} title={t('reversedTimes')} />
                  </button>
                ) : edited > 0 ? (
                  <button
                    type="button" title={t('history')} aria-label={t('history')} onClick={() => onStepHistory(challan, n)}
                    className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-foreground text-background"
                  >
                    <History className="h-3 w-3" />
                  </button>
                ) : null;

                if (doneSet.has(n)) {
                  const isLast = n === lastDoneNo;
                  const remark = remarks?.[n];
                  return (
                    <div key={n} className="flex items-center gap-2.5 rounded-[12px] px-3 py-2.5 text-xs sm:text-sm" style={{ backgroundColor: `color-mix(in oklch, ${OK} 9%, var(--card))`, border: `1px solid color-mix(in oklch, ${OK} 22%, var(--tx-stroke))` }}>
                      {/* Timeline node — a glowing green tick marks the step as done. */}
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-white" style={{ backgroundColor: OK, boxShadow: `0 0 12px -3px ${OK}` }}><Check className="h-3.5 w-3.5" strokeWidth={3} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold" style={{ color: `color-mix(in oklch, ${OK} 55%, var(--foreground))` }}>
                          {stepLabel(n)}
                          {(jobOf(n)?.sends || jobOf(n)?.receives) && (
                            <span className={cn('ml-2 inline-block rounded-full px-2 py-0.5 align-middle text-[length:var(--tx-fs-10,10px)] font-bold uppercase tracking-wide text-white', jobOf(n)?.sends ? 'bg-amber-500' : 'bg-green-600')}>
                              {t(jobOf(n)?.sends ? 'jobSent' : 'jobReceived')}
                            </span>
                          )}
                        </span>
                        {jobOf(n) && (
                          <span className="mt-0.5 block text-xs font-semibold text-foreground [overflow-wrap:anywhere] sm:hidden" title={jobWorkerLabel(jobOf(n)!.job)}>{jobWorkerLabel(jobOf(n)!.job)}</span>
                        )}
                        {(remark || (onEditRemark && canRemark)) && (
                          <span className="mt-0.5 flex items-center gap-0.5">
                            {remark && <span className="min-w-0 text-xs font-medium text-destructive [overflow-wrap:anywhere]">{remark}</span>}
                            {onEditRemark && canRemark && (
                              <button
                                type="button" aria-label={`${t('edit')} ${t('remark')}`} title={`${t('edit')} ${t('remark')}`}
                                onClick={() => onEditRemark(n, remark ?? '')}
                                className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                            )}
                          </span>
                        )}
                      </span>
                      {jobOf(n) && (
                        <span className="hidden min-w-0 max-w-[16rem] text-right text-xs font-semibold text-foreground [overflow-wrap:anywhere] sm:block" title={jobWorkerLabel(jobOf(n)!.job)}>{jobWorkerLabel(jobOf(n)!.job)}</span>
                      )}
                      {stamp(n)}
                      {badge}
                      {isLast && can('reverse', n) && (
                        <span title={locked(n) ? t('cannotUndoHasRefinish') : t('undo')} className="inline-block">
                          <button
                            type="button" disabled={locked(n)} aria-label={t('undo')}
                            onClick={() => onAction({ challan, dir: 'reverse', stepNo: n, designId })}
                            className="grid h-9 w-9 place-items-center rounded-[9px] border border-border bg-card text-destructive disabled:opacity-40"
                          >
                            <Undo2 className="h-3.5 w-3.5" />
                          </button>
                        </span>
                      )}
                    </div>
                  );
                }

                if (n === nextNo && !finished) {
                  return (
                    // The one live step: lifted, ringed in the department colour with a soft glow.
                    <div key={n} className="t-shadow flex items-center gap-2.5 rounded-[12px] px-3 py-2.5 text-xs sm:text-sm" style={{ border: `1.6px solid ${accent}`, backgroundColor: `color-mix(in oklch, ${accent} 8%, var(--card))`, boxShadow: `0 0 24px -12px ${accent}` }}>
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full" style={{ border: `2px solid ${accent}`, boxShadow: `0 0 12px -3px ${accent}` }}>
                        <span className="tx-livedot h-2 w-2 rounded-full" style={{ backgroundColor: accent }} />
                      </span>
                      <span className="min-w-0 flex-1 font-bold">
                        {stepLabel(n)}
                        {jobOf(n) && (
                          <span className="mt-0.5 block text-xs font-semibold text-foreground [overflow-wrap:anywhere] sm:hidden" title={jobWorkerLabel(jobOf(n)!.job)}>{jobWorkerLabel(jobOf(n)!.job)}</span>
                        )}
                      </span>
                      {ahead(n)}
                      {jobOf(n) && (
                        <span className="hidden min-w-0 max-w-[16rem] text-right text-xs font-semibold text-foreground [overflow-wrap:anywhere] sm:block" title={jobWorkerLabel(jobOf(n)!.job)}>{jobWorkerLabel(jobOf(n)!.job)}</span>
                      )}
                      {badge}
                      {can('add', n) && (
                        <button
                          type="button" onClick={() => onAction({ challan, dir: 'forward', stepNo: n, designId })}
                          className="inline-flex items-center gap-1.5 rounded-[10px] px-3.5 py-2 text-xs sm:text-sm font-bold text-white transition hover:brightness-95 active:scale-[0.98]"
                          style={{ backgroundColor: OK, boxShadow: `0 0 18px -5px ${OK}` }}
                        >
                          <Check className="h-4 w-4" strokeWidth={2.6} />{t(jobOf(n)?.receives ? 'jobReceive' : 'doStep')}
                        </button>
                      )}
                    </div>
                  );
                }

                return (
                  <div key={n} className="flex items-center gap-2.5 rounded-[12px] border border-dashed border-border bg-muted/40 px-3 py-2.5 text-xs sm:text-sm text-muted-foreground">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-dashed border-border"><Lock className="h-3 w-3" /></span>
                    <span className="flex-1">{actionLabel(n)}</span>
                    {ahead(n)}
                    {badge}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
