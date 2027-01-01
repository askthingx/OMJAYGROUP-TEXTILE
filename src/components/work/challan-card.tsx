'use client';

import { useRouter } from 'next/navigation';
import { Info, Pencil, Trash2, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { isFinished, lastDoneId, nextStepId, shownProgress, stepGroup, undoBlockedByRefinish } from '@/lib/steps';
import type { PermKey } from '@/lib/permissions';
import { sectionDef } from '@/lib/sections';
import type { Challan } from '@/services/challan.service';
import { useApp } from './provider';
import { DesignPhoto } from './design-photo';
import { ChallanAge, LATE_CARD, isValueAddLate, money } from './challan-age';
import { ChallanLabels } from './challan-labels';
import { DesignStrip } from './design-strip';
import { DesignLines } from './design-lines';
import { DoButton } from './ui-bits';
import { ChallanStatus } from './challan-status';
import { RowMenu, type RowMenuItem } from './row-menu';

/** `designId` = move just that design; none = "All" (every design at the slowest step). */
export type ChallanAction = {
  challan: Challan; dir: 'forward' | 'reverse'; stepNo: number; designId?: string | null;
  /** Set when the choice was already made on the row (null = in-house, an id = given to that job worker); undefined = not asked yet. */
  jobWorkerId?: string | null;
};

/**
 * One challan as a single row, in two shapes:
 *   `compact`  — the worker "My work" line: designs, pieces, a slim progress bar and one big "Do".
 *   dashboard  — a link row (lead photo · number · stage pill · party · pieces · date) that opens
 *                the challan's dedicated page, where its 10 steps are updated.
 */
export function ChallanCard({ challan, compact, onAction, onHistory, onEdit, onDelete }: {
  challan: Challan;
  compact?: boolean;
  onAction: (a: ChallanAction) => void;
  onHistory: (c: Challan) => void;
  onEdit?: (c: Challan) => void;
  onDelete?: (c: Challan) => void;
}) {
  const { alerts, perms, isAdmin, t, steps: cfg, stepName } = useApp();
  const router = useRouter();
  const canHistory = isAdmin || perms.can_view_challan;
  const done = challan.steps_done;
  const finished = isFinished(cfg, done);
  const prog = shownProgress(cfg, done);
  const pct = Math.round((prog.done / prog.total) * 100);
  // Steps run along the flow's list: the next step and the last one done are step IDs.
  const nextNo = nextStepId(cfg, done) ?? 0;
  const lastNo = lastDoneId(cfg, done);
  const can = (kind: 'add' | 'reverse', stepNo: number) =>
    perms[`can_${kind}_${stepGroup(cfg, stepNo)}` as PermKey];

  // Before any step the whole challan can change; after that only pieces/rates, and not once a refinish exists.
  const canEdit = perms.can_edit_challan && !(done > 0 && challan.has_refinish);
  const canDoNext = !finished && can('add', nextNo);
  const canUndoLast = done >= 1 && can('reverse', lastNo);
  const locked = undoBlockedByRefinish(cfg, challan.has_refinish, lastDoneId(cfg, done), isAdmin);
  const stepLabel = (n: number) => stepName(n);
  const stop = (fn: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); fn(); };
  const lead = challan.items[0];

  // Worker "My work": a small line with a big action and nothing to open.
  if (compact) {
    return (
      <Card className="gap-0 overflow-hidden p-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-xs font-semibold sm:text-sm">{challan.challan_no}</span>
            <ChallanAge date={challan.challan_date} finished={finished} className="text-xs" />
            <span className="truncate text-xs font-medium">{challan.party.name}</span>
          </div>
          <DesignStrip items={challan.items} />
          <span className="text-xs text-muted-foreground">{challan.total_pieces} {t('pieces')}</span>
          <div className="flex items-center gap-1.5" title={`${pct}%`}>
            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-green-600" style={{ width: `${pct}%` }} />
            </div>
            <span className="text-[length:var(--tx-fs-11,11px)] tabular-nums text-muted-foreground">{prog.done}/{prog.total}</span>
          </div>
          <span className={cn('text-xs font-medium', finished ? 'text-green-700' : 'text-amber-700')}>
            {finished ? `✔ ${t('allDone')}` : stepLabel(nextNo)}
          </span>
          <div className="ml-auto flex items-center gap-1">
            {canUndoLast && (
              <span title={locked ? t('cannotUndoHasRefinish') : t('undo')} className="inline-block">
                <Button size="sm" variant="outline" className="h-9 px-2 text-destructive" disabled={locked} onClick={stop(() => onAction({ challan, dir: 'reverse', stepNo: lastNo }))}>
                  <Undo2 className="h-3.5 w-3.5" />
                </Button>
              </span>
            )}
            {canDoNext && (
              <DoButton size="lg" label={stepLabel(nextNo)} accent={sectionDef(stepGroup(cfg, nextNo)).color} onClick={stop(() => onAction({ challan, dir: 'forward', stepNo: nextNo }))} />
            )}
            {canHistory && (
              <Button size="icon" variant="ghost" className="h-9 w-9" aria-label={t('history')} title={t('history')} onClick={stop(() => onHistory(challan))}>
                <Info className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        </div>
        {challan.notes && <p className="px-3 pb-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">{t('notes')}: {challan.notes}</p>}
      </Card>
    );
  }

  // Dashboard phone card: a calm row — a big square lead photo (tap to see it whole; the number written in its corner stays in view), number, party · pieces · age, the designs,
  // the status, and a "⋯" menu for Edit / Delete. Tapped to open the challan's dedicated page.
  const menu: RowMenuItem[] = [];
  if (onEdit && canEdit) menu.push({ key: 'edit', label: t('edit'), icon: Pencil, onSelect: () => onEdit(challan) });
  if (onDelete && perms.can_delete_challan) {
    menu.push({ key: 'delete', label: t('delete'), icon: Trash2, destructive: true, disabled: challan.has_refinish && !isAdmin, onSelect: () => onDelete(challan) });
  }
  return (
    <Card className={cn('tx-card t-shadow-sm gap-0 overflow-hidden rounded-[16px] p-0 transition hover:-translate-y-0.5', isValueAddLate(cfg, challan, alerts.valueAddDays) && LATE_CARD)}>
      {challan.labels.length > 0 && <div className="px-2 pt-2 md:px-3"><ChallanLabels labels={challan.labels} /></div>}
      <div className="flex items-center">
      <button
        type="button"
        onClick={() => router.push(`/challan/${challan.id}`)}
        className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left transition hover:bg-muted/30 md:gap-3 md:px-3 md:py-2.5"
      >
        {lead ? (
          <DesignPhoto thumbUrl={lead.thumbUrl} photoUrl={lead.photoUrl} designNo={lead.design_no} all={challan.items} className="h-20 w-20 md:h-24 md:w-24 [&_img]:object-right-bottom" />
        ) : (
          <span className="h-20 w-20 shrink-0 rounded-[4px] bg-muted md:h-24 md:w-24" />
        )}
        <div className="min-w-0 flex-1 space-y-0.5 md:space-y-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="num truncate text-xs font-semibold md:text-sm">{challan.challan_no}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0 text-[length:var(--tx-fs-10,10px)] text-muted-foreground md:gap-x-2.5 md:text-xs">
            <span className="max-w-full truncate font-medium text-foreground">{challan.party.name}</span>
            <span><span className="num font-semibold text-foreground">{challan.total_pieces}</span> {t('pieces')}</span>
            <ChallanAge date={challan.challan_date} finished={finished} />
            {isAdmin && challan.total_amount !== null && <span className="num font-bold text-foreground">{money(challan.total_amount)}</span>}
          </div>
          <DesignLines items={challan.items} max={2} className="max-md:[&_span]:!text-[length:var(--tx-fs-10,10px)]" />
          {challan.notes && (
            <span className="block text-[length:var(--tx-fs-10,10px)] text-muted-foreground md:text-xs [overflow-wrap:anywhere]">{t('notes')}: {challan.notes}</span>
          )}
        </div>
      </button>
      {/* Right column: the "⋯" menu on top, the status under it. */}
      <div className="flex shrink-0 flex-col items-end gap-0.5 py-1 pr-1.5">
        <RowMenu items={menu} label={t('actions')} className="h-6 w-6 md:h-8 md:w-8" />
        <ChallanStatus challan={challan} />
      </div>
      </div>

    </Card>
  );
}

/**
 * Process status: a full-width progress line — a "Process status" label, "78% (7/9 steps)" on the
 * right, and a thick bar across the width. Used on the worker station's expanded job card.
 */
export function ProcessStatus({ challan, className }: { challan: Challan; className?: string }) {
  const { t, steps: cfg } = useApp();
  const prog = shownProgress(cfg, challan.steps_done);
  const pct = Math.round((prog.done / prog.total) * 100);

  return (
    <div className={className}>
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="font-medium text-muted-foreground">{t('processStatus')}</span>
        <b className={pct === 100 ? 'text-green-700' : 'text-amber-600'}>
          {pct}% ({prog.done}/{prog.total} {t('stepsOf')})
        </b>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-green-600 transition-all" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
