'use client';

import { asCategory, categoryKey } from '@/lib/categories';
import { sectionDef } from '@/lib/sections';
import { stageSections } from '@/lib/steps';
import { cn } from '@/lib/utils';
import type { CategoryStat } from '@/lib/category-stats';
import { money } from './challan-age';
import { useApp } from './provider';

const num = (n: number) => n.toLocaleString('en-IN');

/** Each category on its own, end to end: totals on top, then where its pieces are now, step by step. */
export function CategoryInner({ rows }: { rows: CategoryStat[] }) {
  const { t, steps: cfg, sectionName } = useApp();
  const steps = [
    { id: 'awaiting', name: t('stageAwaiting') },
    ...stageSections(cfg).map((st) => ({ id: st.stage, name: sectionName(st.section, sectionDef(st.base).labelKey) })),
  ];
  const piecesAt = (row: CategoryStat, id: string) => (id === 'awaiting' ? row.awaiting : row.stages[id] ?? 0);
  const nameOf = (row: CategoryStat) => {
    const category = asCategory(row.category);
    return category ? t(categoryKey(category)) : t('noCategory');
  };
  /** The step holding the most of this category's unfinished pieces; null when nothing is pending. */
  const mostPending = (row: CategoryStat) => {
    const top = steps.reduce((a, b) => (piecesAt(row, b.id) > piecesAt(row, a.id) ? b : a));
    return piecesAt(row, top.id) > 0 ? top : null;
  };
  const all = rows.reduce((sum, r) => sum + r.pieces, 0);
  const share = (pieces: number) => (all ? Math.round((pieces / all) * 100) : 0);
  /** Pieces not delivered yet: the work still to do. */
  const pending = (row: CategoryStat) => row.pieces - row.delivered;
  const allPending = rows.reduce((sum, r) => sum + pending(r), 0);

  return (
    <div className="space-y-3">
      <div className="rounded-[12px] border border-border bg-card p-3">
        <h3 className="mb-2 text-xs font-bold">{t('dbCatLoad')}</h3>
        <ul className="space-y-2.5">
          {rows.map((row) => {
            const part = allPending ? Math.round((pending(row) / allPending) * 100) : 0;
            return (
              <li key={row.category ?? 'none'}>
                <p className="flex items-baseline justify-between gap-2 text-sm font-semibold">{nameOf(row)}<span className="text-base font-bold tabular-nums">{num(pending(row))}</span></p>
                <div className="my-1 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-(--tx-deliv)" style={{ width: `${part}%` }} /></div>
                <p className="text-[length:var(--tx-fs-11,11px)] text-muted-foreground">{part}% {t('dbCatLoadShare')}</p>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 flex items-baseline justify-between gap-2 border-t border-border pt-2 text-sm font-bold">{t('dbCatPending')}<span className="text-xl tabular-nums">{num(allPending)}</span></p>
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        {rows.map((row) => {
          const top = mostPending(row);
          return (
            <div key={row.category ?? 'none'} className="min-w-0 rounded-[12px] border border-border bg-card p-2.5 text-[length:var(--tx-fs-11,11px)]">
              <p className="truncate font-bold">{nameOf(row)}</p>
              <p className="mt-1 text-lg font-bold tabular-nums">{num(row.pieces)} <span className="text-[length:var(--tx-fs-11,11px)] font-medium text-muted-foreground">{t('pieces')}</span></p>
              <div className="my-1.5 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-(--tx-deliv)" style={{ width: `${share(row.pieces)}%` }} /></div>
              <p className="text-muted-foreground">{share(row.pieces)}% {t('dbCatShare')}</p>
              <dl className="mt-1.5 space-y-0.5 [&_div]:flex [&_div]:justify-between [&_div]:gap-2 [&_dt]:text-muted-foreground [&_dd]:font-semibold [&_dd]:tabular-nums">
                <div><dt>{t('challan')}</dt><dd>{num(row.challans)}</dd></div>
                <div><dt>{t('designs')}</dt><dd>{num(row.designs)}</dd></div>
                {row.money !== null && <div><dt>{t('dbCatAmount')}</dt><dd>{money(row.money)}</dd></div>}
                <div><dt>{t('dbCatDelivered')}</dt><dd>{row.pieces ? Math.round((row.delivered / row.pieces) * 100) : 0}%</dd></div>
                <div><dt>{t('dbCatAvg')}</dt><dd>{row.avgDays ?? '–'}</dd></div>
                <div><dt>{t('dbCatRefinish')}</dt><dd>{num(row.refinishPieces)}</dd></div>
              </dl>
              <p className="mt-1.5 border-t border-border pt-1.5"><span className="text-muted-foreground">{t('dbCatMost')}: </span><b>{top ? `${top.name} (${num(piecesAt(row, top.id))})` : '–'}</b></p>
            </div>
          );
        })}
      </div>

      {/* End to end: every step in order. The fullest pending step of each category is highlighted. */}
      <div className="overflow-x-auto rounded-[12px] border border-border">
        <table className="w-full min-w-[640px] text-xs tabular-nums">
          <thead className="text-[length:var(--tx-fs-11,11px)] text-muted-foreground">
            <tr>
              <th className="px-2.5 py-2 text-left font-semibold">{t('category')}</th>
              {steps.map((s) => <th key={s.id} className="px-2 py-2 text-right font-semibold">{s.name}</th>)}
              <th className="px-2 py-2 text-right font-semibold">{t('dbCatDelivered')}</th>
              <th className="px-2.5 py-2 text-right font-semibold">{t('stageTotal')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const top = mostPending(row);
              return (
                <tr key={row.category ?? 'none'} className="border-t border-border">
                  <td className="px-2.5 py-2 font-semibold">{nameOf(row)}</td>
                  {steps.map((s) => (
                    <td key={s.id} className={cn('px-2 py-2 text-right', s.id === top?.id && 'bg-(--tx-mid-bg) font-bold text-(--tx-mid)')}>{num(piecesAt(row, s.id))}</td>
                  ))}
                  <td className="px-2 py-2 text-right">{num(row.delivered)}</td>
                  <td className="px-2.5 py-2 text-right font-bold">{num(row.pieces)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
