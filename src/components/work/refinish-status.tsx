'use client';

import { useState } from 'react';
import { Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { WorkKey } from '@/lib/i18n';
import { sectionDef } from '@/lib/sections';
import type { Refinish } from '@/services/refinish.service';
import { useApp } from './provider';
import { DesignPhoto } from './design-photo';
import { DoButton, Pill } from './ui-bits';

export const REFINISH_ORDER = ['received', 'completed', 'delivered'] as const;
export type RefinishStatusKey = (typeof REFINISH_ORDER)[number];
export const REFINISH_LABEL: Record<RefinishStatusKey, WorkKey> = { received: 'rfReceived', completed: 'rfCompleted', delivered: 'rfDelivered' };
export const REFINISH_NEXT_LABEL: Partial<Record<RefinishStatusKey, WorkKey>> = { received: 'markCompleted', completed: 'markDelivered' };
export const REFINISH_TONE: Record<RefinishStatusKey, 'amber' | 'muted' | 'green'> = { received: 'amber', completed: 'muted', delivered: 'green' };

/** A status change to confirm: for one design (`designId`) or, without one, "All" (the designs at the slowest status). */
export type RefinishMove = { row: Refinish; dir: 'forward' | 'reverse'; designId?: string | null };

/** The status a move starts from: that design's own, or the refinish's (the slowest design's) for "All". */
export const moveFrom = (m: RefinishMove): RefinishStatusKey =>
  (m.designId ? m.row.items.find((i) => i.design_id === m.designId)?.status : undefined) ?? m.row.status;

/**
 * A refinish's status in lists:
 *   one design, or every design delivered -> the status pill;
 *   several designs, not all delivered     -> a "Tap to view status" button that opens each design with its own
 *                                             status and its own Do / Undo (plus "All designs" for the slowest ones).
 * The button is a span and swallows its click so a row that is clickable does not react.
 */
export function RefinishStatus({ r, onMove }: { r: Refinish; onMove: (m: RefinishMove) => void }) {
  const { t, perms } = useApp();
  const [open, setOpen] = useState(false);
  const rose = sectionDef('refinish').color;

  if (r.items.length < 2 || r.status === 'delivered') return <Pill tone={REFINISH_TONE[r.status]}>{t(REFINISH_LABEL[r.status])}</Pill>;

  const buttons = (status: RefinishStatusKey, designId: string | null) => {
    const next = REFINISH_NEXT_LABEL[status];
    return (
      <span className="flex shrink-0 items-center gap-1">
        {status !== 'received' && perms.can_reverse_refinish && (
          <span title={r.used_as_source ? t('cannotUndoUsedAsSource') : t('undo')} className="inline-block">
            <Button size="sm" variant="outline" className="h-7 px-2 text-destructive" disabled={r.used_as_source} onClick={() => onMove({ row: r, dir: 'reverse', designId })}>
              <Undo2 className="h-3.5 w-3.5" />
            </Button>
          </span>
        )}
        {next && perms.can_advance_refinish && <DoButton label={t(next)} accent={rose} onClick={() => onMove({ row: r, dir: 'forward', designId })} />}
      </span>
    );
  };

  const mixed = r.items.some((i) => i.status !== r.items[0].status);

  return (
    <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <span
        role="button" tabIndex={0} aria-label={t('designs')}
        onClick={() => setOpen(true)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(true); } }}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card py-0.5 pl-1 pr-2.5 text-[length:var(--tx-fs-11,11px)] font-medium text-muted-foreground hover:bg-accent"
      >
        <span className="grid h-4 w-4 place-items-center rounded-full bg-foreground text-[length:var(--tx-fs-10,10px)] font-bold text-background">i</span>
        {t('tapInfo')}
      </span>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[80vh] gap-3 overflow-y-auto p-4 sm:max-w-md">
          <DialogHeader className="space-y-0.5">
            <DialogTitle className="text-base">{r.refinish_no}</DialogTitle>
            <DialogDescription className="sr-only">{t('designs')}</DialogDescription>
          </DialogHeader>
          <ul className="divide-y rounded-md border">
            <li className="flex flex-wrap items-center gap-2 bg-muted/40 px-3 py-2">
              <span className="min-w-0 flex-1 text-sm font-bold">{t('allDesigns')}</span>
              <Pill tone={REFINISH_TONE[r.status]}>{t(REFINISH_LABEL[r.status])}</Pill>
              {buttons(r.status, null)}
            </li>
            {r.items.map((i) => (
              <li key={i.design_id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <DesignPhoto thumbUrl={i.thumbUrl} photoUrl={i.photoUrl} designNo={i.design_no} all={r.items} className="h-9 w-9 shrink-0 rounded-md" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold tabular-nums">{i.design_no}</span>
                  <span className="block text-[length:var(--tx-fs-11,11px)] text-muted-foreground">{i.pieces} {t('pieces')}</span>
                </span>
                <Pill tone={REFINISH_TONE[i.status]}>{t(REFINISH_LABEL[i.status])}</Pill>
                {buttons(i.status, i.design_id)}
              </li>
            ))}
          </ul>
          {mixed && <p className="rounded-xl bg-muted/50 p-2.5 text-xs text-muted-foreground">{t('allViewHint')}</p>}
        </DialogContent>
      </Dialog>
    </span>
  );
}

/**
 * Inside the Do / Undo confirmation of a refinish with 2+ designs: choose what the change applies to ("All designs", i.e.
 * the designs at the slowest status, or one design). A choice that cannot move that way (already delivered / still
 * received) is greyed out.
 */
export function RefinishMoveScope({ move, onChange }: { move: RefinishMove; onChange: (m: RefinishMove) => void }) {
  const { t } = useApp();
  const { row, dir } = move;
  const can = (status: RefinishStatusKey) => (dir === 'forward' ? status !== 'delivered' : status !== 'received');
  const chip = (key: string, designId: string | null, status: RefinishStatusKey, content: React.ReactNode) => {
    const on = (move.designId ?? null) === designId;
    return (
      <button
        key={key} type="button" disabled={!can(status)} onClick={() => onChange({ ...move, designId })}
        className={`flex w-full min-w-0 items-center gap-2 rounded-xl border-2 px-2.5 py-1.5 text-left transition disabled:opacity-40 ${on ? 'border-foreground bg-card' : 'border-border bg-card/50'}`}
      >
        {content}
        <span className="ml-auto shrink-0"><Pill tone={REFINISH_TONE[status]}>{t(REFINISH_LABEL[status])}</Pill></span>
      </button>
    );
  };
  return (
    <div className="min-w-0 space-y-1.5">
      {chip('all', null, row.status, <span className="text-sm font-bold">{t('allDesigns')}</span>)}
      {row.items.map((i) => chip(i.design_id, i.design_id, i.status, (
        <>
          <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-md border bg-muted">
            {i.thumbUrl ?? i.photoUrl
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={(i.thumbUrl ?? i.photoUrl) as string} alt={i.design_no} className="h-full w-full object-cover" />
              : null}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold tabular-nums">{i.design_no}</span>
            <span className="block text-[length:var(--tx-fs-11,11px)] text-muted-foreground">{i.pieces} {t('pieces')}</span>
          </span>
        </>
      )))}
    </div>
  );
}
