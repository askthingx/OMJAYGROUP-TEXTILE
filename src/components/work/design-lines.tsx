'use client';

import { asCategory, categoryKey } from '@/lib/categories';
import { cn } from '@/lib/utils';
import { useApp } from './provider';
import { DesignPhoto } from './design-photo';
import { money } from './challan-age';

interface LineItem { design_id: string; design_no: string; pieces: number; rate?: number | null; thumbUrl: string | null; photoUrl: string | null; fabric?: { name: string } | null; category?: number | null }

/**
 * What was ordered, in words: each design's number and how many pieces of it. A person scanning the
 * challan list should not have to open the challan (or guess from a tiny photo) to know "which designs,
 * how many".
 *   - `chips` (lists): small "number · pieces" tags in a row that wraps; the first `max` show, the rest are "+N".
 *   - `list` (the challan page): every design on its own line with its photo, number and pieces.
 */
export function DesignLines({ items, variant = 'chips', max = 3, className }: {
  items: LineItem[];
  variant?: 'chips' | 'list';
  max?: number;
  className?: string;
}) {
  const { t, isAdmin } = useApp();
  if (items.length === 0) return null;

  if (variant === 'list') {
    return (
      <ul className={cn('divide-y divide-border rounded-xl border border-border bg-background/60', className)}>
        {items.map((i) => {
          const category = asCategory(i.category);
          return (
          <li key={i.design_id} className="flex items-center gap-2.5 px-2.5 py-1.5">
            <DesignPhoto thumbUrl={i.thumbUrl} photoUrl={i.photoUrl} designNo={i.design_no} all={items} className="h-9 w-9 rounded-lg" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold">{t('design')}-{i.design_no}</span>
              {i.fabric && <span className="block truncate text-[length:var(--tx-fs-11,11px)] font-medium text-muted-foreground">{t('fabric')}: {i.fabric.name}</span>}
              {/* Undefined where the list has no categories at all (not a challan). */}
              {i.category !== undefined && <span className="block truncate text-[length:var(--tx-fs-11,11px)] font-medium text-muted-foreground">{t('category')}: <b className="font-semibold text-foreground">{category ? t(categoryKey(category)) : t('noCategory')}</b></span>}
            </span>
            <span className="shrink-0 text-right">
              <span className="num block text-sm font-bold tabular-nums">{i.pieces} <span className="text-[length:var(--tx-fs-11,11px)] font-medium text-muted-foreground">{t('pieces')}</span></span>
              {isAdmin && i.rate !== null && i.rate !== undefined && (
                <span className="num block text-[length:var(--tx-fs-11,11px)] text-muted-foreground">{i.rate} × {i.pieces} = <span className="font-semibold text-foreground">{money(i.rate * i.pieces)}</span></span>
              )}
            </span>
          </li>
          );
        })}
      </ul>
    );
  }

  const shown = items.slice(0, max);
  const rest = items.length - shown.length;
  return (
    <div className={cn('flex flex-wrap items-center gap-1', className)}>
      {shown.map((i) => (
        <span key={i.design_id} className="inline-flex max-w-full items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[length:var(--tx-fs-11,11px)] leading-tight">
          <span className="truncate font-bold tabular-nums">{i.design_no}</span>
          <span className="shrink-0 font-bold tabular-nums">· {i.pieces}</span>
        </span>
      ))}
      {rest > 0 && <span className="rounded-md bg-muted px-1.5 py-0.5 text-[length:var(--tx-fs-11,11px)] font-semibold text-muted-foreground">+{rest}</span>}
    </div>
  );
}
