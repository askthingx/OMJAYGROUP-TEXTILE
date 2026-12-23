'use client';

import { isFinished, lastDoneId, nextStepId, stepGroup } from '@/lib/steps';
import { jobSpanOfStep, type Job } from '@/lib/jobwork';
import { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { Challan } from '@/services/challan.service';
import { DesignPhoto } from './design-photo';
import { sectionDef, OK_COLOR } from '@/lib/sections';
import { useApp } from './provider';
import { StagePill } from './ui-bits';

/**
 * The challan's exact status, by how far it has got, not just the department it sits in:
 *   0 steps  -> "Not started" (in the first department's colour)
 *   1..8     -> the LAST STEP DONE, e.g. "Raw Received" or "Finish Production" (its department's colour)
 *   9        -> "Completed" (green)
 * So "Check" is no longer ambiguous between received, checked and not yet touched.
 */
export function ChallanStatusPill({ stepsDone }: { stepsDone: number }) {
  const { t, steps: cfg, stepName } = useApp();
  if (isFinished(cfg, stepsDone)) return <StagePill color={OK_COLOR} label={t('completedStatus')} />;
  // The status is the last step done along the flow's list.
  const at = lastDoneId(cfg, stepsDone);
  if (at <= 0) return <StagePill color={sectionDef('raw_receive').color} label={t('notStarted')} />;
  return <StagePill color={sectionDef(stepGroup(cfg, at)).color} label={stepName(at)} />;
}

/**
 * Job work, in words: a "Sent" badge while a job worker has the main step, "Received" once it is back (the worker name is on the step list, not here). Nothing when the
 * step is done in-house (or is not one of the three that can be given out).
 */
export function JobStatus({ stepsDone, jobs, className }: { stepsDone: number; jobs?: Record<string, Job>; className?: string }) {
  const { t, steps: cfg } = useApp();
  if (!jobs || isFinished(cfg, stepsDone)) return null;
  const jobAt = (id: number | null) => {
    const span = id && id > 0 ? jobSpanOfStep(cfg, id) : null;
    const job = span ? jobs[span.group] : undefined;
    return job ?? null;
  };
  const job = jobAt(nextStepId(cfg, stepsDone)) ?? jobAt(lastDoneId(cfg, stepsDone));
  if (!job) return null;
  return (
    <span className={`shrink-0 rounded-full px-1.5 py-px text-[9.5px] font-bold uppercase leading-tight tracking-wide text-white ${job.received_at ? 'bg-green-600' : 'bg-amber-500'} ${className ?? ''}`}>
      {t(job.received_at ? 'jobReceived' : 'jobSent')}
    </span>
  );
}

/**
 * A challan's status in lists and on its page:
 *   one design, or every design completed -> the pill above (the slowest design = the challan);
 *   several designs, not all completed    -> a small "ⓘ" button that opens each design with its own status.
 * The button is a span (lists wrap whole rows in buttons) and swallows its click so the row does not open.
 */
export function ChallanStatus({ challan }: { challan: Pick<Challan, 'challan_no' | 'steps_done' | 'items' | 'jobs'> }) {
  const { t, steps: cfg } = useApp();
  const [open, setOpen] = useState(false);
  if (challan.items.length < 2 || isFinished(cfg, challan.steps_done)) {
    const hasJob = !!challan.jobs && Object.keys(challan.jobs).length > 0;
    return hasJob ? (
      <span className="inline-flex flex-col items-start gap-0.5 md:max-md:items-end">
        <ChallanStatusPill stepsDone={challan.steps_done} />
        <JobStatus stepsDone={challan.steps_done} jobs={challan.jobs} />
      </span>
    ) : <ChallanStatusPill stepsDone={challan.steps_done} />;
  }

  return (
    <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <span
        role="button" tabIndex={0} aria-label={t('designs')}
        onClick={() => setOpen(true)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(true); } }}
        className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-[length:var(--tx-fs-11,11px)] font-semibold text-foreground hover:bg-accent"
      >
        <span className="grid h-3.5 w-3.5 place-items-center rounded-full bg-foreground text-[length:var(--tx-fs-9,9px)] font-bold text-background">i</span>
        {/* A phone has no room for the long wording; the "i" already says it can be tapped. */}
        <span className="md:hidden">{t('status')}</span>
        <span className="hidden md:inline">{t('tapInfo')}</span>
      </span>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[80vh] gap-3 overflow-y-auto p-4 sm:max-w-sm">
          <DialogHeader className="space-y-0.5">
            <DialogTitle className="text-base">{challan.challan_no}</DialogTitle>
            <DialogDescription className="sr-only">{t('designs')}</DialogDescription>
          </DialogHeader>
          <ul className="divide-y rounded-md border">
            {challan.items.map((i) => (
              <li key={i.design_id} className="flex items-center gap-2.5 px-3 py-2">
                <DesignPhoto thumbUrl={i.thumbUrl} photoUrl={i.photoUrl} designNo={i.design_no} all={challan.items} className="h-9 w-9 shrink-0 rounded-md" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{i.design_no}</span>
                  <span className="block text-[length:var(--tx-fs-11,11px)] text-muted-foreground">{i.pieces} {t('pieces')}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-0.5">
                  <ChallanStatusPill stepsDone={i.steps_done} />
                  <JobStatus stepsDone={i.steps_done} jobs={i.jobs} />
                </span>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </span>
  );
}
