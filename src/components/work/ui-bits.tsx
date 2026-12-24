'use client';

import { CheckCircle2, ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * The small pieces every list repeats: a stats
 * strip of icon tiles, phones get stacked cards, `md` and up gets a table, and the page
 * column is a flex column so the pagination footer sits at the very bottom.
 */

/** A status pill. `tone` picks the palette the rest of the app already uses (no blue). */
export function Pill({ tone = 'muted', className, children }: {
  tone?: 'muted' | 'green' | 'amber' | 'red';
  className?: string;
  children: React.ReactNode;
}) {
  const tones = {
    muted: 'bg-muted text-muted-foreground',
    green: 'bg-green-100 text-green-700',
    amber: 'bg-amber-100 text-amber-700',
    red: 'bg-red-100 text-red-700',
  };
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs', tones[tone], className)}>
      {children}
    </span>
  );
}

export function ListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-16 animate-pulse rounded-lg bg-muted/40" />
      ))}
    </div>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border px-4 py-12 text-center">
      <p className="text-xs font-medium sm:text-sm">{title}</p>
      {hint ? <p className="max-w-sm text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/**
 * The desktop table frame: hidden on phones, where the same rows show as cards.
 * `widths` (percent per column) switches the table to a FIXED layout, so the columns keep their
 * width when rows are added or removed (opening / closing a collapsed group never shifts them).
 */
export function TableWrap({ children, widths, stickyHeader }: { children: React.ReactNode; widths?: number[];
  /** Let a `sticky` <thead> work: drops the x-overflow scroller (safe with table-fixed `widths`, which never overflow). */
  stickyHeader?: boolean;
}) {
  return (
    <div className={cn('t-shadow-sm hidden rounded-[16px] border border-border lg:block', !stickyHeader && 'overflow-x-auto')}>
      <table className={cn('w-full text-xs sm:text-sm', widths && 'table-fixed')}>
        {widths && (
          <colgroup>
            {widths.map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}
          </colgroup>
        )}
        {children}
      </table>
    </div>
  );
}

/**
 * The page column. `flex-1` inside a `min-h-screen flex-col` page stretches it to the bottom of the
 * screen, `pb-0` leaves no gap under it, and ListPagination's `mt-auto` + `sticky bottom-0` then
 * pins the paging bar to the very bottom edge, whether the list is long or short.
 */
export const PAGE_COLUMN = 'container mx-auto flex flex-1 flex-col gap-3 px-4 pt-2 pb-0';

/**
 * Phone sizing for a list's search / date / per-page row, and for its paging footer.
 * Every list passes these, so Overview and Refinish are the same height and
 * the same text size on a phone instead of each tab shrinking (or not) on its own.
 * Desktop is untouched. The `!` is needed: these fight each control's own built-in
 * height / text size (Button's `h-9`, the search input's, the footer's `text-sm`), and
 * without it the row ends up three different sizes again.
 */
export const BAR_MOBILE = 'max-md:gap-1.5 max-md:[&_input]:!h-8 max-md:[&_input]:!text-xs max-md:[&_input]:placeholder:!text-xs max-md:[&_button]:!h-8 max-md:[&_button]:!rounded-lg max-md:[&_button]:!px-2 max-md:[&_button]:!text-[length:var(--tx-fs-11,11px)] max-md:[&_button]:!font-medium max-md:[&_button]:min-w-0 max-md:[&_svg]:!h-3.5 max-md:[&_svg]:!w-3.5';

/** Leaves room for the floating Overview / Refinish pill that sits just above it. */
export const PAGINATION_MOBILE = 'max-md:py-1 max-md:[&_span]:!text-[length:var(--tx-fs-10,10px)] max-md:[&_button]:!h-7 max-md:[&_button]:!px-1.5';

/** A soft, department-coloured stage pill — the one status read a challan/refinish row hangs on. */
export function StagePill({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[length:var(--tx-fs-11,11px)] font-semibold" style={{ backgroundColor: `color-mix(in oklch, ${color} 13%, transparent)`, color }}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />{label}
    </span>
  );
}

/**
 * A status-count tile (ready / received / delivered …). `accent` gives it a soft colour wash and a
 * coloured number; `onClick` makes it a pressable filter (and `active` draws the selected ring).
 * One home for the worker station, refinish station and refinish list — they were byte-identical.
 */
export function CountTile({ value, label, accent, active, onClick }: {
  value: number; label: string; accent?: string; active?: boolean; onClick?: () => void;
}) {
  // The selected tile gets a bold border in its own colour (inset ring, so the tile size never shifts).
  const style = accent
    ? {
        backgroundColor: `color-mix(in oklch, ${accent} ${active ? 18 : 10}%, var(--card))`,
        // Selected: 1px border + 2px inset ring = a solid 3px stroke in the tile's colour.
        border: active ? `1px solid ${accent}` : `1px solid color-mix(in oklch, ${accent} 22%, var(--border))`,
        ...(active ? { boxShadow: `inset 0 0 0 2px ${accent}` } : {}),
      }
    : undefined;
  const cls = cn('block rounded-[12px] px-3 py-2.5 text-left', !accent && 'border border-border bg-card', active && !accent && 'ring-[3px] ring-inset ring-foreground', onClick && 'transition');
  const inner = (
    <>
      <p className="text-[19px] font-bold leading-none tabular-nums" style={accent ? { color: accent } : undefined}>{value.toLocaleString('en-IN')}</p>
      <p className="mt-0.5 text-[length:var(--tx-fs-11,11px)] font-medium text-muted-foreground">{label}</p>
    </>
  );
  return onClick ? <button type="button" onClick={onClick} className={cls} style={style}>{inner}</button> : <div className={cls} style={style}>{inner}</div>;
}

/**
 * The "do this step" button: a green pill with a tick and the name of the step it will mark done, so
 * what a tap does is clear at a glance (green = go, the same colour as a finished step). Used for a
 * challan's next step and a refinish's next status.
 */
export function DoButton({ label, size = 'md', accent, onClick }: {
  label: string;
  size?: 'sm' | 'md' | 'lg';
  /** Optional department colour (OKLCH). When set, the button wears it instead of the default green. */
  accent?: string;
  onClick: (e: React.MouseEvent) => void;
}) {
  return (
    <button
      type="button" onClick={onClick} title={label}
      style={accent ? { backgroundColor: accent } : undefined}
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full font-semibold text-white shadow-sm',
        'transition active:scale-95 focus-visible:outline-none focus-visible:ring-2',
        accent
          ? 'hover:brightness-95 focus-visible:ring-black/25'
          : 'bg-green-600 hover:bg-green-700 focus-visible:ring-green-600/40',
        size === 'sm' && 'h-6 px-2.5 text-[length:var(--tx-fs-11,11px)]',
        size === 'md' && 'h-7 px-3 text-xs',
        size === 'lg' && 'h-11 px-5 text-sm',
      )}
    >
      <CheckCircle2 className={size === 'lg' ? 'h-5 w-5' : 'h-3.5 w-3.5'} />
      <span className="max-w-[12rem] truncate">{label}</span>
    </button>
  );
}

/** Marks where the collapsed "Delivered" group goes in an ordered list of rows. */
export const DELIVERED_TOGGLE = 'delivered-toggle' as const;

/**
 * Splits rows into work still going and work already delivered, and returns them in display order:
 * the pending ones, then a toggle marker, then (only when `open`) the delivered ones. The toggle is
 * left out when nothing is delivered.
 */
export function groupDelivered<T>(rows: T[], isDelivered: (r: T) => boolean, open: boolean): { list: (T | typeof DELIVERED_TOGGLE)[]; deliveredCount: number } {
  const pending = rows.filter((r) => !isDelivered(r));
  const delivered = rows.filter(isDelivered);
  return {
    list: delivered.length ? [...pending, DELIVERED_TOGGLE, ...(open ? delivered : [])] : pending,
    deliveredCount: delivered.length,
  };
}

/** The collapse button for the Delivered group (full width, same look as the inactive toggle in the master lists). */
export function DeliveredToggle({ label, count, open, onToggle, className }: {
  label: string; count: number; open: boolean; onToggle: () => void; className?: string;
}) {
  return (
    <button
      type="button" onClick={onToggle}
      className={cn('flex w-full items-center justify-between gap-2 px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent md:py-2 md:text-sm', className)}
    >
      <span>{label} ({count})</span>
      {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
    </button>
  );
}
