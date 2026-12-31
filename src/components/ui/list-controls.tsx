'use client';

import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { flushSync } from 'react-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ALLOWED_PAGE_SIZES, pageNumbers } from '@/lib/pagination';
import { cn } from '@/lib/utils';
import type { ListQuery } from '@/hooks/use-list-query';

/**
 * The search box + "Per page" selector that sits above a paginated list, and
 * the "Showing x–y of N" footer with prev/next and page numbers. Both are lifted verbatim from
 * the POS Customers page so every list looks and behaves identically.
 */
export function ListSearchBar({ query, placeholder, className, children, hidePageSize, pageSizeOptions = ALLOWED_PAGE_SIZES, size = 'default', loading, forceRow, phoneInline, hasActiveFilter }: {
  query: ListQuery;
  placeholder: string;
  className?: string;
  /** Extra controls (filters, actions) rendered between the search box and the page-size picker. */
  children?: React.ReactNode;
  /** Skip the built-in page-size picker — for callers that render their own (e.g. paired with another control on the same row). */
  hidePageSize?: boolean;
  /** Override the "Per page" choices for this one list — defaults to the app-wide sizes (50/100/500/1000), meant for a server-paginated list. A client-side-only list (fetches everything in one call, just slices it) usually wants smaller, plainer choices instead. */
  pageSizeOptions?: readonly number[];
  /** 'sm' shrinks the search input and page-size picker — for the cramped
   *  single-column portal screens, never the default staff list width. */
  size?: 'default' | 'sm';
  /** True while the first fetch is still in flight — `query.total` reads as
   *  0 either way (genuinely empty, or just not loaded yet), so without this
   *  a list that turns out non-empty collapses to "children only" for a
   *  moment, then snaps to the full bar the instant data lands, shifting
   *  everything (an Add button included) sideways. Passing this shows the
   *  full bar from the start whenever the caller can't yet tell the two
   *  apart, so there's at most one settle (down to "children only") for a
   *  list that turns out to genuinely be empty, never one back up. */
  loading?: boolean;
  /** Keep the search box and page-size picker on ONE row even on a phone,
   *  instead of the default mobile stack. Opt-in and off by default — every
   *  other caller keeps the stacking behavior described below, which exists
   *  specifically because a caller WITH filters/an action button/children
   *  needs the wrap room on a phone. Only pass this for a bare search+page-size
   *  bar (no children) on a narrow page where stacking just wastes vertical
   *  space instead of preventing overflow. */
  forceRow?: boolean;
  /** Phone only: the page-size picker sits on the search row (search left, "50" right), and the
   *  filters / action button of `children` take one compact row under it. Desktop is unchanged. */
  phoneInline?: boolean;
  /** A non-search filter (a dropdown in `children`, say) is narrowing the list
   *  right now — without this, a filter that zeroes `query.total` out reads
   *  exactly like "the whole list is empty" and collapses the search box AND
   *  page-size picker away, same as a genuinely empty list would, even though
   *  there's something real to search/page through once the filter clears. */
  hasActiveFilter?: boolean;
}) {
  const sm = size === 'sm';
  const searching = query.search.trim().length > 0 || query.appliedSearch.trim().length > 0;
  const showSearch = loading || query.total > 0 || searching || hasActiveFilter;

  if (!showSearch) {
    if (!children) return null;
    return (
      <div className={cn('flex flex-wrap items-center justify-end gap-2', className)}>
        {children}
      </div>
    );
  }

  // Everything here must be able to WRAP. On a phone this row can hold a search
  // box, a filter group, an action button and the page-size picker; a single
  // non-wrapping line of those overflows 412px and scrolls the whole page
  // sideways. Hence: full-width search on mobile, and no `shrink-0` anywhere.
  // (Unless `forceRow` opts out of that — see its doc comment above.)
  const pageSizePicker = (extra?: string, triggerCls?: string) => (
    <Select value={String(query.pageSize)} onValueChange={query.onPageSizeChange}>
      <SelectTrigger className={cn('w-20 sm:w-24', sm ? '!h-8 text-xs' : 'h-9', triggerCls)} aria-label="Per page">
        <SelectValue />
      </SelectTrigger>
      <SelectContent className={extra}>
        {pageSizeOptions.map((n) => (
          <SelectItem key={n} value={String(n)}>{n}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <div className={cn(
      'flex gap-3',
      forceRow ? 'flex-row items-center justify-between' : 'flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between',
      phoneInline && 'max-md:flex-row max-md:flex-wrap max-md:items-center',
      sm && 'gap-2', className,
    )}>
      <div className={cn('relative min-w-0', forceRow ? 'flex-1' : 'w-full sm:max-w-sm sm:flex-1', phoneInline && 'max-md:w-auto max-md:flex-1')}>
        <Search className={cn('absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground', sm ? 'h-3.5 w-3.5' : 'w-4 h-4')} />
        <Input
          name="list-search"
          autoComplete="off"
          placeholder={placeholder}
          value={query.search}
          onChange={(e) => query.onSearchChange(e.target.value)}
          className={cn('pl-9', sm && 'h-8 text-xs placeholder:text-xs')}
        />
      </div>
      {phoneInline && !hidePageSize && <div className="md:hidden">{pageSizePicker(undefined, 'w-16')}</div>}
      <div className={cn('flex items-center gap-2 min-w-0', forceRow ? 'shrink-0' : 'flex-wrap', phoneInline && 'max-md:w-full max-md:flex-nowrap max-md:gap-1.5 empty:hidden')}>
        {children}
        {!hidePageSize && (
          <>
            {/* The label is redundant next to a "50" dropdown when space is tight. */}
            <span className={cn('hidden sm:inline text-muted-foreground', sm ? 'text-xs' : 'text-sm', phoneInline && 'max-md:hidden')}>Per page</span>
            <div className={cn(phoneInline && 'max-md:hidden')}>{pageSizePicker()}</div>
          </>
        )}
      </div>
    </div>
  );
}

/** The open page: a see-through box with a thin edge. Hover keeps it, in either theme. */
const CURRENT_PAGE = 'bg-foreground/5 text-foreground ring-1 ring-inset ring-foreground/20 hover:bg-foreground/5 dark:hover:bg-foreground/5';

/** Cross-fades the old page into the new one, so turning a page does not blink. Older browsers just switch. */
function turnPage(go: () => void) {
  if (!document.startViewTransition) return go();
  document.startViewTransition(() => flushSync(go));
}

/**
 * Footer bar. It sticks to the bottom of the viewport instead of trailing the
 * last row: on a long list it stays reachable while scrolling, and `mt-auto`
 * drops it to the bottom of a short page — provided the surrounding column is a
 * stretched flex container (no-op elsewhere, so it's safe on every list).
 * The opaque background + top border keep rows from showing through as they
 * scroll underneath.
 */
export function ListPagination({ query, className, size = 'default' }: { query: ListQuery; className?: string; size?: 'default' | 'sm' }) {
  if (query.total === 0) return null;
  const sm = size === 'sm';
  // The 3 Machine Trade portals (the only `size="sm"` callers) only need a
  // pagination footer once a bucket is genuinely long enough to matter — a
  // "Page 1 of 1" bar under 4 rows is pure clutter, not a real control.
  if (sm && query.total <= 10) return null;
  // With one page there is nothing to turn: just the "1", without the arrows.
  const turns = query.totalPages > 1;
  // No fade of their own: the page cross-fade already carries the box across.
  const box = sm ? 'h-6 min-w-6 rounded px-1 text-[10px] transition-none' : 'h-8 min-w-8 rounded px-2 transition-none';
  return (
    <div className={cn('sticky bottom-0 z-10 mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border bg-background', sm ? 'py-1.5' : 'py-3', className)}>
      <span className={cn('text-muted-foreground', sm ? 'text-[10px]' : 'text-sm')}>
        Showing {query.rangeStart}–{query.rangeEnd} of {query.total}
      </span>
      <div className={cn('t-shadow flex select-none items-center rounded-[6px] bg-card', sm ? 'gap-0.5 p-0.5' : 'gap-1.5 p-1')}>
        {turns && (
          <Button variant="ghost" size="sm" className={box} disabled={query.page <= 1} onClick={() => turnPage(query.prevPage)} aria-label="Previous page">
            <ChevronLeft className={sm ? 'w-3 h-3' : 'w-4 h-4'} />
          </Button>
        )}
        {pageNumbers(query.page, query.totalPages).map((n) => n === '…' ? (
          <span key="gap" className={cn('inline-flex items-center justify-center text-muted-foreground', box)} aria-hidden>…</span>
        ) : (
          <Button
            key={n}
            variant="ghost"
            size="sm"
            className={cn('font-semibold tabular-nums', box, n === query.page ? CURRENT_PAGE : 'text-muted-foreground')}
            onClick={() => turnPage(() => query.setPage(n))}
            aria-label={`Page ${n}`}
            aria-current={n === query.page ? 'page' : undefined}
          >
            {n}
          </Button>
        ))}
        {turns && (
          <Button variant="ghost" size="sm" className={box} disabled={query.page >= query.totalPages} onClick={() => turnPage(query.nextPage)} aria-label="Next page">
            <ChevronRight className={sm ? 'w-3 h-3' : 'w-4 h-4'} />
          </Button>
        )}
      </div>
    </div>
  );
}
