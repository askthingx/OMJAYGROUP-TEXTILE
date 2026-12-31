'use client';

import { Fragment } from 'react';
import { useRouter } from 'next/navigation';
import { Info, Pencil, Trash2, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import type { PermKey } from '@/lib/permissions';
import { isFinished, lastDoneId, stepGroup, undoBlockedByRefinish } from '@/lib/steps';
import type { Challan } from '@/services/challan.service';
import { useApp } from './provider';
import type { ChallanAction } from './challan-card';
import { ChallanAge, LATE_ROW, isValueAddLate, money } from './challan-age';
import { ChallanLabels } from './challan-labels';
import { DesignStrip } from './design-strip';
import { DesignLines } from './design-lines';
import { DELIVERED_TOGGLE, DeliveredToggle, TableWrap, groupDelivered } from './ui-bits';
import { ChallanStatus } from './challan-status';
import { SortHeading, type SortState } from './sort-picker';

/**
 * The desktop challan list (`md` and up): one clean row per challan — number, party, designs, pieces,
 * the current stage as a coloured pill, and the date. Click a row to open its 10 steps underneath.
 * Phones get the card form. (The artifact's calm table: no per-row progress clutter.)
 */
export function ChallanTable({ rows, sort, onSort, showDelivered, onToggleDelivered, onAction, onHistory, onEdit, onDelete }: {
  rows: Challan[];
  sort: SortState;
  onSort: (sort: SortState) => void;
  showDelivered: boolean;
  onToggleDelivered: () => void;
  onAction: (a: ChallanAction) => void;
  onHistory: (c: Challan) => void;
  onEdit: (c: Challan) => void;
  onDelete: (c: Challan) => void;
}) {
  const { alerts, perms, isAdmin, t, steps: cfg } = useApp();
  const router = useRouter();
  const canHistory = isAdmin || perms.can_view_challan;
  const { list, deliveredCount } = groupDelivered(rows, (c) => isFinished(cfg, c.steps_done), showDelivered);
  const can = (kind: 'add' | 'reverse', stepNo: number) => perms[`can_${kind}_${stepGroup(cfg, stepNo)}` as PermKey];
  const stop = (fn: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); fn(); };

  const renderRow = (c: Challan) => {
    const done = c.steps_done;
    const finished = isFinished(cfg, done);
    return (
      <Fragment key={c.id}>
        <tr className={cn('cursor-pointer border-t border-border transition hover:bg-accent/50', isValueAddLate(cfg, c, alerts.valueAddDays) && LATE_ROW)} onClick={() => router.push(`/challan/${c.id}`)}>
          <td className="px-3.5 py-3 align-top">
            {c.labels.length > 0 && <ChallanLabels labels={c.labels} className="mb-1.5 font-normal" />}
            {/* Number + notes (i) on one row: the number wraps in its own space, the (i) stays right after it (never below). */}
            <span className="flex items-start gap-1.5">
              <span className="font-semibold tabular-nums [overflow-wrap:anywhere]">{c.challan_no}</span>
              {c.notes && (
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      type="button" onClick={(e) => e.stopPropagation()} title={t('notes')} aria-label={t('notes')}
                      className="inline-grid h-5 w-5 shrink-0 place-items-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground"
                    >
                      <Info className="h-3.5 w-3.5" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="start" onClick={(e) => e.stopPropagation()} className="w-64 max-w-[calc(100vw-2rem)]">
                    <p className="mb-1 text-xs font-semibold text-foreground">{t('notes')}</p>
                    <p className="text-xs font-normal text-muted-foreground [overflow-wrap:anywhere]">{c.notes}</p>
                  </PopoverContent>
                </Popover>
              )}
            </span>
          </td>
          <td className="px-3.5 py-3 [overflow-wrap:anywhere]">{c.party.name}</td>
          <td className="px-3.5 py-3">
            <DesignStrip items={c.items} />
            <DesignLines items={c.items} max={2} className="mt-1" />
          </td>
          <td className="px-3.5 py-3 text-right font-semibold tabular-nums">
            {c.total_pieces}
            {isAdmin && c.total_amount !== null && <div className="text-xs font-medium text-muted-foreground">{money(c.total_amount)}</div>}
          </td>
          <td className="px-3.5 py-3">
            <ChallanStatus challan={c} />
          </td>
          <td className="whitespace-nowrap px-3.5 py-3 text-muted-foreground tabular-nums"><ChallanAge date={c.challan_date} finished={finished} /></td>
          <td className="px-3.5 py-3">
            <div className="flex items-center justify-end gap-1">
              {!c.partial && done >= 1 && can('reverse', lastDoneId(cfg, done)) && (
                <span title={undoBlockedByRefinish(cfg, c.has_refinish, lastDoneId(cfg, done), isAdmin) ? t('cannotUndoHasRefinish') : t('undo')} className="inline-block">
                  <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" disabled={undoBlockedByRefinish(cfg, c.has_refinish, lastDoneId(cfg, done), isAdmin)} onClick={stop(() => onAction({ challan: c, dir: 'reverse', stepNo: lastDoneId(cfg, done) }))}>
                    <Undo2 className="h-4 w-4" />
                  </Button>
                </span>
              )}
              {canHistory && (
                <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground" title={t('history')} onClick={stop(() => onHistory(c))}>
                  <Info className="h-4 w-4" />
                </Button>
              )}
              {perms.can_edit_challan && !(done > 0 && c.has_refinish) && (
                <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground" title={t('edit')} onClick={stop(() => onEdit(c))}>
                  <Pencil className="h-4 w-4" />
                </Button>
              )}
              {perms.can_delete_challan && (
                <span title={c.has_refinish && !isAdmin ? t('cannotDeleteHasRefinish') : t('delete')} className="inline-block">
                  <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" disabled={c.has_refinish && !isAdmin} onClick={stop(() => onDelete(c))}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </span>
              )}
            </div>
          </td>
        </tr>
      </Fragment>
    );
  };

  return (
    <TableWrap widths={[15, 14, 24, 10, 12, 11, 14]} stickyHeader>
      {/* Sticky under the app header (its measured height is in --tx-header-h) so the columns stay visible while scrolling. */}
      <thead className="sticky top-[var(--tx-header-h,0px)] z-10 bg-background text-[length:var(--tx-fs-11,11px)] uppercase tracking-wide text-muted-foreground">
        <tr className="border-b border-border">
          <SortHeading sortKey="challan" label={t('challan')} value={sort} onChange={onSort} className="px-3.5 py-3" />
          <SortHeading sortKey="client" label={t('party')} value={sort} onChange={onSort} className="px-3.5 py-3" />
          <SortHeading sortKey="design" label={t('designs')} value={sort} onChange={onSort} className="px-3.5 py-3" />
          <SortHeading sortKey="pieces" label={t('pieces')} defaultDir="desc" value={sort} onChange={onSort} className="px-3.5 py-3 text-right" />
          <SortHeading sortKey="status" label={t('status')} value={sort} onChange={onSort} className="px-3.5 py-3" />
          <SortHeading sortKey="date" label={t('age')} reversed value={sort} onChange={onSort} className="px-3.5 py-3" />
          <th className="px-3.5 py-3" />
        </tr>
      </thead>
      <tbody>
        {list.map((c) => {
          if (c === DELIVERED_TOGGLE) {
            return (
              <tr key="delivered-toggle" className="border-t border-border bg-muted/40">
                <td colSpan={7} className="p-0">
                  <DeliveredToggle label={t('completedStatus')} count={deliveredCount} open={showDelivered} onToggle={onToggleDelivered} />
                </td>
              </tr>
            );
          }
          return renderRow(c);
        })}
      </tbody>
    </TableWrap>
  );
}
