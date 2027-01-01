'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { format, subDays } from 'date-fns';
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Loader2, Search, Truck } from 'lucide-react';
import { useSavedSearch } from '@/hooks/use-saved-search';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { apiFetch, errMsg } from '@/lib/api-client';
import { istDay, istToday } from '@/lib/dates';
import { WORK_DICTS } from '@/lib/i18n';
import { downloadTablePdf } from '@/lib/table-pdf';
import { cn } from '@/lib/utils';
import type { DeliveryLine } from '@/services/delivery-history.service';
import { DayPicker } from './day-picker';
import { useApp } from './provider';
import { EmptyState } from './ui-bits';

const showDay = (day: string) => format(new Date(day), 'd MMM yyyy');
const showNumber = (value: number) => value.toLocaleString('en-IN');
const sumPieces = (lines: DeliveryLine[]) => lines.reduce((total, line) => total + line.pieces, 0);
const countChallans = (lines: DeliveryLine[]) => new Set(lines.map((line) => line.challan_no)).size;
const compareText = (first: string, second: string) => first.localeCompare(second, undefined, { numeric: true, sensitivity: 'base' });
const yesterday = () => istDay(subDays(new Date(), 1));

const fetchDeliveries = (from: string, to: string) =>
  apiFetch<{ lines: DeliveryLine[] }>(`/api/reports/deliveries?${new URLSearchParams({ from, to })}`);

/** The two numbers on the Overview card: pieces delivered today and yesterday. Each opens that day's history. */
export function DeliveredSummary({ refreshToken, onOpen }: {
  /** Changes whenever challans change, so the numbers are read again. */
  refreshToken: string;
  onOpen: (day: string) => void;
}) {
  const { t } = useApp();
  const [lines, setLines] = useState<DeliveryLine[] | null>(null);

  useEffect(() => {
    let isCurrent = true;
    fetchDeliveries(yesterday(), istToday())
      .then((loaded) => { if (isCurrent) setLines(loaded.lines); })
      .catch(() => { if (isCurrent) setLines(null); });
    return () => { isCurrent = false; };
  }, [refreshToken]);

  const days = [{ day: istToday(), label: t('dlToday') }, { day: yesterday(), label: t('dlYesterday') }];

  return (
    <div className="md:self-stretch md:border-l md:border-[var(--tx-stroke-2)] md:pl-5">
      <span className="block text-[length:var(--tx-fs-10,10px)] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{t('rpDelivered')}</span>
      {/* Today stands up and is highlighted; yesterday stays small beside it. */}
      <div className="mt-1.5 flex items-end gap-2">
        {days.map(({ day, label }, index) => {
          const isToday = index === 0;
          return (
            <button
              key={label} type="button" onClick={() => onOpen(day)}
              className={cn(
                'rounded-lg border text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isToday
                  ? '-translate-y-0.5 border-(--tx-deliv) bg-(--tx-deliv)/10 px-3.5 py-2 shadow-md hover:-translate-y-1'
                  : 'border-border px-2 py-1 hover:bg-accent',
              )}
            >
              <span className={cn('block font-bold leading-none tabular-nums', isToday ? 'text-[24px] text-(--tx-deliv) md:text-[28px]' : 'text-[14px]')}>
                {lines ? showNumber(sumPieces(lines.filter((line) => line.day === day))) : '—'}
              </span>
              <span className={cn('mt-1 block', isToday ? 'text-[11px] font-semibold' : 'text-[9.5px] text-muted-foreground')}>{label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

type SortKey = 'date' | 'challan' | 'party' | 'design' | 'pieces';
interface LineSort { key: SortKey; dir: 'asc' | 'desc' }

const COMPARE_BY: Record<SortKey, (first: DeliveryLine, second: DeliveryLine) => number> = {
  date: (first, second) => compareText(first.day, second.day),
  challan: (first, second) => compareText(first.challan_no, second.challan_no),
  party: (first, second) => compareText(first.party, second.party),
  design: (first, second) => compareText(first.design_no, second.design_no),
  pieces: (first, second) => first.pieces - second.pieces,
};

/** Rows equal in the sorted column go by challan, then design, so turning the order around still moves them. */
const compareLines = (first: DeliveryLine, second: DeliveryLine, key: SortKey) =>
  COMPARE_BY[key](first, second) || COMPARE_BY.challan(first, second) || COMPARE_BY.design(first, second);

/** The table's columns, left to right. `firstDir` is the direction of the first tap on a heading. */
const COLUMNS = [
  { key: 'date', wordKey: 'challanDate', firstDir: 'desc', width: 'w-[18%]' },
  { key: 'challan', wordKey: 'challan', firstDir: 'asc', width: 'w-[28%]' },
  { key: 'party', wordKey: 'party', firstDir: 'asc', width: 'w-[23%]' },
  { key: 'design', wordKey: 'rpDesignNo', firstDir: 'asc', width: 'w-[18%]' },
  { key: 'pieces', wordKey: 'pieces', firstDir: 'desc', width: 'w-[13%]' },
] as const;

/** A column heading that sorts by that column; tapping it again turns the order around. */
function SortHeading({ column, sort, onSort }: { column: (typeof COLUMNS)[number]; sort: LineSort; onSort: (sort: LineSort) => void }) {
  const { t } = useApp();
  const isActive = sort.key === column.key;
  const activeArrow = sort.dir === 'asc' ? ArrowUp : ArrowDown;
  const Arrow = isActive ? activeArrow : ArrowUpDown;
  const flippedDir = sort.dir === 'asc' ? 'desc' : 'asc';
  const isNumber = column.key === 'pieces';
  return (
    <th className={cn(column.width, 'px-2 py-1 font-medium', isNumber ? 'text-right' : 'text-left')} aria-sort={isActive ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
      <button
        type="button" onClick={() => onSort({ key: column.key, dir: isActive ? flippedDir : column.firstDir })}
        className={cn('inline-flex items-center gap-1 rounded-md py-1 uppercase tracking-wide hover:text-foreground', isActive && 'text-foreground')}
      >
        {t(column.wordKey)}<Arrow className={cn('h-3.5 w-3.5 shrink-0', !isActive && 'opacity-40')} />
      </button>
    </th>
  );
}

/** Delivery history: one day or a date range, with search, sorting by any column and PDF. */
export function DeliveryHistoryDialog({ initialDay, onClose }: { initialDay: string; onClose: () => void }) {
  const { t, companyName } = useApp();
  const [range, setRange] = useState({ start: initialDay, end: initialDay });
  const [searchText, setSearchText] = useSavedSearch('delivery');
  const [sort, setSort] = useState<LineSort>({ key: 'date', dir: 'desc' });
  const [lines, setLines] = useState<DeliveryLine[] | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const latestRequest = useRef(0);

  const loadLines = useCallback(async () => {
    const requestNumber = ++latestRequest.current;
    setLines(null);
    setErrorText(null);
    try {
      const loaded = await fetchDeliveries(range.start, range.end);
      if (requestNumber === latestRequest.current) setLines(loaded.lines);
    } catch (error) {
      if (requestNumber === latestRequest.current) setErrorText(errMsg(error, t('failed')));
    }
  }, [range, t]);
  useEffect(() => { void loadLines(); }, [loadLines]);

  const search = searchText.trim().toLowerCase();
  const direction = sort.dir === 'asc' ? 1 : -1;
  const shownLines = (lines ?? [])
    .filter((line) => !search || [line.challan_no, line.party, line.design_no].some((value) => value.toLowerCase().includes(search)))
    .sort((first, second) => compareLines(first, second, sort.key) * direction);

  const downloadPdf = () => {
    const english = WORK_DICTS.en;
    const days = [...new Set(shownLines.map((line) => line.day))].sort();
    downloadTablePdf({
      title: english.dlTitle,
      rangeLabel: days.length === 1 ? showDay(days[0]) : `${showDay(days[0])} - ${showDay(days[days.length - 1])}`,
      brandName: companyName,
      summary: `Total ${showNumber(sumPieces(shownLines))} pcs     Days ${days.length}`,
      columns: [
        { header: english.challanDate }, { header: english.challan }, { header: english.party },
        { header: english.rpDesignNo }, { header: english.sortPieces, align: 'right' },
      ],
      rows: shownLines.map((line) => [showDay(line.day), line.challan_no, line.party, line.design_no, showNumber(line.pieces)]),
      fileName: 'Delivery_History',
    });
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="flex max-h-[90vh] min-h-[min(36rem,90vh)] flex-col gap-3 overflow-hidden p-4 sm:max-w-3xl">
        <DialogHeader className="space-y-0.5">
          <DialogTitle className="flex items-center gap-2 text-base"><Truck className="h-4 w-4 text-muted-foreground" />{t('dlTitle')}</DialogTitle>
          <DialogDescription className="sr-only">{t('dlTitle')}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          <DayPicker start={range.start} end={range.end} onChange={(start, end) => setRange({ start, end })} />
          <Button size="sm" variant="outline" className="ml-auto gap-1.5" disabled={shownLines.length === 0} onClick={downloadPdf}>
            <Download className="h-4 w-4" />{t('rpExportPdf')}
          </Button>
        </div>
        <label className="relative block">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder={t('searchChallans')} className="pl-9" />
        </label>

        {lines && shownLines.length > 0 && (
          <p className="text-sm font-semibold">{t('stageTotal')}: <span className="tabular-nums">{showNumber(sumPieces(shownLines))}</span> {t('pieces')} · {t('challans')}: <span className="tabular-nums">{countChallans(shownLines)}</span></p>
        )}
        <div className="min-h-0 flex-1 overflow-auto">
          {errorText ? <p className="py-10 text-center text-sm text-red-600">{errorText}</p>
            : !lines ? <div className="flex h-40 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
            : shownLines.length === 0 ? <EmptyState title={t('dlNoData')} />
            : (
              <table className="w-full min-w-[36rem] table-fixed text-[length:var(--tx-fs-13,13px)]">
                <thead className="text-[length:var(--tx-fs-11,11px)] uppercase text-muted-foreground">
                  <tr>
                    {COLUMNS.map((column) => <SortHeading key={column.key} column={column} sort={sort} onSort={setSort} />)}
                  </tr>
                </thead>
                <tbody>
                  {shownLines.map((line) => (
                    <tr key={line.id} className="border-t border-border align-top">
                      <td className="whitespace-nowrap px-2 py-1.5 text-muted-foreground">{showDay(line.day)}</td>
                      <td className="px-2 py-1.5 font-medium [overflow-wrap:anywhere]">{line.challan_no}</td>
                      <td className="px-2 py-1.5 [overflow-wrap:anywhere]">{line.party}</td>
                      <td className="px-2 py-1.5 [overflow-wrap:anywhere]">{line.design_no}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{showNumber(line.pieces)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
