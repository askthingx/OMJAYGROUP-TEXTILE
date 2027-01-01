'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Info, Pencil, Plus, RotateCcw, Trash2, Truck, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { UnlockCountBadge } from '@/components/ui/unlock-count-badge';
import { ListPagination, ListSearchBar } from '@/components/ui/list-controls';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { cn } from '@/lib/utils';
import { useListQuery } from '@/hooks/use-list-query';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { usePreloadNextPages } from '@/hooks/use-preload-next-pages';
import { paginateArray } from '@/lib/pagination';
import { errMsg, apiFetch } from '@/lib/api-client';
import { translateReason } from '@/lib/i18n';
import { sectionDef, OK_COLOR } from '@/lib/sections';
import type { Refinish } from '@/services/refinish.service';
import { useApp } from './provider';
import { useSavedRange } from './use-saved-dates';
import { ConfirmDelete } from './confirm-delete';
import { RowMenu, type RowMenuItem } from './row-menu';
import { ChallanAge } from './challan-age';
import { DesignStrip } from './design-strip';
import { HistoryDialog } from './history-dialog';
import { PartyFilter } from './party-filter';
import { SortHeading, SortPicker, type SortField, type SortState } from './sort-picker';
import { StepDialog } from './step-dialog';
import { RefinishStatus, RefinishMoveScope, REFINISH_ORDER, REFINISH_LABEL, REFINISH_NEXT_LABEL, moveFrom, type RefinishMove } from './refinish-status';
import { RefinishFormDialog, type RefinishFormMode } from './refinish-form-dialog';

export type { RefinishFormMode };
import { DELIVERED_TOGGLE, DeliveredToggle, DoButton, EmptyState, ListSkeleton, BAR_MOBILE, PAGINATION_MOBILE, TableWrap, groupDelivered } from './ui-bits';
import { CountUp, GlowTile } from './ui-flow';

const rose = sectionDef('refinish').color;

const ORDER = REFINISH_ORDER;
const LABEL = REFINISH_LABEL;
const NEXT_LABEL = REFINISH_NEXT_LABEL;
/** The day (India) a refinish came in, as `YYYY-MM-DD`, for the age in days. */
const dayOf = (iso: string) => new Date(new Date(iso).getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);

const SORT_KEY = 'app_refinish_sort';
const DEFAULT_SORT: SortState = { key: 'date', dir: 'asc' };
const isSort = (s: unknown): s is SortState =>
  !!s && typeof (s as SortState).key === 'string' && ((s as SortState).dir === 'asc' || (s as SortState).dir === 'desc');
/** Number-aware compare so refinish numbers order numerically, not as text. */
const cmpNo = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

type Move = RefinishMove;

/**
 * Refinish: work that came back. It has its own three statuses (received, completed,
 * delivered), each confirmed with the user's PIN and gated by its own permission. Laid out
 * like the Sales list: stats strip, search / date / status bar, a table on desktop and
 * cards on phones, and the paging footer at the bottom of the page.
 */
export function RefinishTab({ reloadKey, formMode, onFormModeChange }: {
  reloadKey: number;
  /** The "New refinish" button lives in the page header too, so the page owns this state. */
  formMode: RefinishFormMode | null;
  onFormModeChange: (m: RefinishFormMode | null) => void;
}) {
  const { perms, isAdmin, t, lang } = useApp();
  const isMobile = useIsMobile();
  const query = useListQuery('refinish');
  // Two sub-tabs on the same page: refinishes from a challan, and refinishes from an earlier refinish.
  const [kind, setKind] = useState<RefinishFormMode>('challan');
  const { page, pageSize, setTotal } = query;
  const { range, preset, setRange } = useSavedRange('refinish');
  const [status, setStatus] = useState('all');
  /** Party filter: none chosen = all parties (searchable, multi-select; only parties that have a refinish in the list are offered). */
  const [partyIds, setPartyIds] = useState<string[]>([]);
  // Sort: remembered per device, like the theme / text-size toggles (read after mount, SSR-safe).
  const [sort, setSort] = useState<SortState>(DEFAULT_SORT);
  const sortLoaded = useRef(false);
  const [rows, setRows] = useState<Refinish[]>([]);
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  // Pieces still pending across Refinish AND From refinish (not delivered yet), for the banner.
  const [pendingPieces, setPendingPieces] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);

  const [move, setMove] = useState<Move | null>(null);
  const [historyOf, setHistoryOf] = useState<Refinish | null>(null);
  const [editing, setEditing] = useState<Refinish | null>(null);
  const [toDelete, setToDelete] = useState<Refinish | null>(null);
  const [showDelivered, setShowDelivered] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // The whole matching list (date range + status/kind, but no search/page), fetched once — the
  // search box below filters it client-side (no API call per keystroke) instead of the server
  // re-querying on every one.
  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setLoading(true);
    try {
      const params = new URLSearchParams({ from: range.start, to: range.end });
      if (status !== 'all') params.set('status', status);
      params.set('source', kind === 'refinish' ? 'refinish' : 'none');
      const list = await apiFetch<{ refinish: Refinish[] }>(`/api/refinish?${params}`);
      if (seq !== loadSeq.current) return;
      setRows(list.refinish);
    } catch (e) {
      if (seq === loadSeq.current) toast.error(errMsg(e, t('failed')));
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [range, status, kind, t]);

  const partyOptions = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of rows) m.set(r.party.id, r.party.name);
    return [...m.entries()].sort((x, y) => x[1].localeCompare(y[1]));
  }, [rows]);
  const activeParties = useMemo(() => partyIds.filter((id) => partyOptions.some(([pid]) => pid === id)), [partyIds, partyOptions]);

  const filtered = useMemo(() => {
    const q = query.search.trim().toLowerCase();
    const byParty = activeParties.length === 0 ? rows : rows.filter((r) => activeParties.includes(r.party.id));
    if (!q) return byParty;
    return byParty.filter((r) =>
      r.refinish_no.toLowerCase().includes(q)
      || r.party.name.toLowerCase().includes(q)
      || r.party.mobile.includes(q)
      || r.challan.challan_no.toLowerCase().includes(q));
  }, [rows, query.search, activeParties]);

  // Client-side sort of the already-filtered list. The refinish "date" axis is when it came in
  // (created_at — what the age counts from); ties break by refinish number for a stable order.
  const sorted = useMemo(() => {
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      let r: number;
      switch (sort.key) {
        case 'refinish': r = cmpNo(a.refinish_no, b.refinish_no); break;
        case 'client': r = a.party.name.localeCompare(b.party.name, undefined, { sensitivity: 'base' }) || cmpNo(a.refinish_no, b.refinish_no); break;
        case 'pieces': r = (a.total_pieces - b.total_pieces) || cmpNo(a.refinish_no, b.refinish_no); break;
        case 'challan': r = cmpNo(a.challan.challan_no, b.challan.challan_no) || cmpNo(a.refinish_no, b.refinish_no); break;
        case 'design': r = cmpNo(a.items[0]?.design_no ?? '', b.items[0]?.design_no ?? '') || cmpNo(a.refinish_no, b.refinish_no); break;
        case 'notes': r = cmpNo(a.notes ?? '', b.notes ?? '') || cmpNo(a.refinish_no, b.refinish_no); break;
        case 'status': r = (REFINISH_ORDER.indexOf(a.status) - REFINISH_ORDER.indexOf(b.status)) || cmpNo(a.refinish_no, b.refinish_no); break;
        case 'date':
        default: r = (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0) || cmpNo(a.refinish_no, b.refinish_no); break;
      }
      return r * dir;
    });
  }, [filtered, sort]);

  const sortFields: SortField[] = [
    { key: 'date', label: t('challanDate'), defaultDir: 'asc' },
    { key: 'refinish', label: t('refinish'), defaultDir: 'asc' },
    { key: 'client', label: t('party'), defaultDir: 'asc' },
    { key: 'pieces', label: t('sortPieces'), defaultDir: 'desc' },
    { key: 'challan', label: t('challan'), defaultDir: 'asc' },
    { key: 'design', label: t('designs'), defaultDir: 'asc' },
    { key: 'status', label: t('status'), defaultDir: 'asc' },
    { key: 'notes', label: t('notes'), defaultDir: 'asc' },
  ];

  // Keyed on the chosen ids (a new array comes with every reload), so a Do / undo does not send you back to page 1.
  const partyKey = activeParties.join(',');
  useEffect(() => { query.setPage(1); }, [query.search, partyKey, sort.key, sort.dir]); // eslint-disable-line react-hooks/exhaustive-deps
  // Load the saved sort once (after mount), then keep it in sync — never writing the default back
  // over a saved choice before we've read it.
  useEffect(() => {
    try { const raw = localStorage.getItem(SORT_KEY); if (raw) { const s = JSON.parse(raw); if (isSort(s)) setSort(s); } } catch { /* ignore */ }
    sortLoaded.current = true;
  }, []);
  useEffect(() => {
    if (!sortLoaded.current) return;
    try { localStorage.setItem(SORT_KEY, JSON.stringify(sort)); } catch { /* ignore */ }
  }, [sort]);
  const lastPage = Math.max(1, Math.ceil(filtered.length / pageSize));
  useEffect(() => { if (page > lastPage) query.setPage(lastPage); }, [page, lastPage]); // eslint-disable-line react-hooks/exhaustive-deps
  // Drop a chosen party that has no refinish in the current list, so it does not quietly come back later.
  useEffect(() => {
    setPartyIds((cur) => (cur.every((id) => partyOptions.some(([pid]) => pid === id)) ? cur : cur.filter((id) => partyOptions.some(([pid]) => pid === id))));
  }, [partyOptions]);
  useEffect(() => { setTotal(filtered.length); }, [filtered, setTotal]);

  const pageRows = useMemo(() => paginateArray(sorted, page, pageSize), [sorted, page, pageSize]);
  usePreloadNextPages(sorted, page, pageSize, (r) => r.items);

  // The three status counts depend on the date range only, not on paging / search / status filter.
  const loadCounts = useCallback(async () => {
    try {
      const st = await apiFetch<{ refinish: Record<string, number> | null; refinishPendingPieces?: number }>(
        `/api/challans/stats?${new URLSearchParams({ only: 'refinish', from: range.start, to: range.end, refinishSource: kind === 'refinish' ? 'refinish' : 'none' })}`,
      );
      setCounts(st.refinish);
      setPendingPieces(typeof st.refinishPendingPieces === 'number' ? st.refinishPendingPieces : null);
    } catch { /* the cards just stay hidden; the list still works */ }
  }, [range, kind]);

  useEffect(() => {
    void load();
  }, [load, reloadKey, version]);

  useEffect(() => {
    void loadCounts();
  }, [loadCounts, reloadKey, version]);

  /** Send one status move; `reason` is the undo reason or the optional remark. */
  const run = async (m: Move, reason: string) => {
    try {
      await apiFetch(`/api/refinish/${m.row.id}/move`, {
        method: 'POST',
        body: JSON.stringify({ dir: m.dir, expected: moveFrom(m), ...(m.designId ? { designId: m.designId } : {}), ...(reason ? { reason } : {}) }),
      });
    } catch (e) {
      if (e instanceof Error && /refresh/i.test(e.message)) reload();
      throw e;
    }
    toast.success(`${t('saved')} ✔`);
    reload();
  };

  const submitMove = async (reason: string) => {
    if (!move) return;
    try {
      await run(move, reason);
    } catch (e) {
      // Someone else changed it first: the list has been refreshed, so close this confirmation.
      if (e instanceof Error && /refresh/i.test(e.message)) { setMove(null); toast.error(e.message); return; }
      throw e;
    }
    setMove(null);
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/refinish/${toDelete.id}`, { method: 'DELETE' });
      toast.success(t('deletedDone'));
      setToDelete(null);
      reload();
    } catch (e) {
      toast.error(errMsg(e, t('failed')));
      setToDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const moveTitle = move
    ? move.dir === 'forward'
      ? t(NEXT_LABEL[moveFrom(move)] ?? 'confirm')
      : `${t('undo')}: ${t(LABEL[moveFrom(move)])}`
    : '';

  /** Undo / next-status / history / edit / delete for one refinish: the same buttons in the table and the card. */
  // Phone card: Undo + the next step stay one tap away; History / Edit / Delete sit behind "⋯".
  const phoneActions = (r: Refinish) => {
    const idx = ORDER.indexOf(r.status);
    const nextKey = NEXT_LABEL[r.status];
    const menu: RowMenuItem[] = [{ key: 'history', label: t('history'), icon: Info, onSelect: () => setHistoryOf(r) }];
    if (perms.can_edit_refinish && r.status === 'received' && r.items.every((i) => i.status === 'received')) {
      menu.push({ key: 'edit', label: t('edit'), icon: Pencil, onSelect: () => { setEditing(r); onFormModeChange(r.source ? 'refinish' : 'challan'); } });
    }
    if (perms.can_delete_refinish) {
      menu.push({
        key: 'delete', label: t('delete'), icon: Trash2, destructive: true, onSelect: () => setToDelete(r),
        disabled: !isAdmin && ((!!r.source && r.status !== 'received') || r.used_as_source || r.status === 'delivered'),
      });
    }
    return (
      <div className="flex items-center justify-end gap-1">
        {idx > 0 && perms.can_reverse_refinish && (
          <Button size="sm" variant="outline" className="h-7 px-2 text-destructive" title={r.used_as_source ? t('cannotUndoUsedAsSource') : t('undo')} disabled={r.used_as_source} onClick={() => setMove({ row: r, dir: 'reverse' })}>
            <Undo2 className="h-3.5 w-3.5" />
          </Button>
        )}
        {nextKey && perms.can_advance_refinish && (
          <DoButton size="sm" label={t(nextKey)} accent={sectionDef('refinish').color} onClick={() => setMove({ row: r, dir: 'forward' })} />
        )}
        <RowMenu items={menu} label={t('actions')} className="h-7 w-7" />
      </div>
    );
  };

  const actions = (r: Refinish) => {
    const idx = ORDER.indexOf(r.status);
    const nextKey = NEXT_LABEL[r.status];
    const stop = (fn: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); fn(); };
    return (
      <div className="flex items-center justify-end gap-1">
        {idx > 0 && perms.can_reverse_refinish && (
          // Title on the span: a disabled Button has pointer-events:none and never gets the
          // hover that would show its own title.
          <span title={r.used_as_source ? t('cannotUndoUsedAsSource') : t('undo')} className="inline-block">
            <Button
              size="sm" variant="outline" className="h-7 px-2 text-destructive"
              disabled={r.used_as_source}
              onClick={stop(() => setMove({ row: r, dir: 'reverse' }))}
            >
              <Undo2 className="h-3.5 w-3.5" />
            </Button>
          </span>
        )}
        {nextKey && perms.can_advance_refinish && (
          <DoButton label={t(nextKey)} accent={sectionDef('refinish').color} onClick={stop(() => setMove({ row: r, dir: 'forward' }))} />
        )}
        <Button size="icon" variant="ghost" className="h-9 w-9 md:h-7 md:w-7" aria-label={t('history')} title={t('history')} onClick={stop(() => setHistoryOf(r))}>
          <Info className="h-3.5 w-3.5" />
        </Button>
        {perms.can_edit_refinish && r.status === 'received' && r.items.every((i) => i.status === 'received') && (
          <Button size="icon" variant="ghost" className="h-9 w-9 md:h-7 md:w-7" aria-label={t('edit')} title={t('edit')} onClick={stop(() => { setEditing(r); onFormModeChange(r.source ? 'refinish' : 'challan'); })}>
            <Pencil className="h-3.5 w-3.5" />
          </Button>
        )}
        {perms.can_delete_refinish && (
          // Title on the span, not the Button: a disabled <button> has pointer-events:none
          // (buttonVariants' `disabled:pointer-events-none`), so it never gets the hover that
          // would show its own title — the wrapper still does.
          <span
            title={
              isAdmin ? t('delete')
                : r.source && r.status !== 'received' ? t('cannotDeleteFromRefinish')
                : r.used_as_source ? t('cannotDeleteUsedAsSource')
                : r.status === 'delivered' && !isAdmin ? t('cannotDeleteDelivered')
                : t('delete')
            }
            className="inline-block"
          >
            <Button
              size="icon" variant="ghost" className="h-9 w-9 text-destructive md:h-7 md:w-7" aria-label={t('delete')}
              disabled={!isAdmin && ((!!r.source && r.status !== 'received') || r.used_as_source || r.status === 'delivered')}
              onClick={stop(() => setToDelete(r))}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </span>
        )}
      </div>
    );
  };

  const photos = (r: Refinish) => <DesignStrip items={r.items} />;

  // Delivered refinishes are tucked into a collapsed group under the ones still in progress.
  const { list, deliveredCount } = groupDelivered(pageRows, (r) => r.status === 'delivered', showDelivered);
  const deliveredToggle = (
    <DeliveredToggle label={t('rfDelivered')} count={deliveredCount} open={showDelivered} onToggle={() => setShowDelivered((v) => !v)} />
  );

  return (
    <div className="flex flex-1 flex-col gap-3">
      <div
        className="tx-glass t-shadow flex items-center gap-3 rounded-[20px] p-3.5 md:p-4"
        style={{ backgroundImage: `radial-gradient(520px 170px at 90% 0%, color-mix(in oklch, ${rose} 14%, transparent), transparent 70%)`, borderColor: `color-mix(in oklch, ${rose} 22%, var(--tx-stroke))` }}
      >
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] text-white md:h-[46px] md:w-[46px]" style={{ backgroundColor: rose, boxShadow: `0 0 22px -5px ${rose}` }}><RotateCcw className="h-5 w-5 md:h-[20px] md:w-[20px]" /></span>
        <div className="min-w-0">
          <p className="text-[length:var(--tx-fs-10,10px)] font-semibold uppercase tracking-[0.14em]" style={{ color: rose }}>{t('refinish')}</p>
          <p className="mt-0.5 text-[length:var(--tx-fs-11,11px)] text-muted-foreground md:text-xs">{t('refinishPending')}</p>
        </div>
        {pendingPieces !== null && (
          <div className="ml-auto shrink-0 text-right">
            <div className="text-[26px] font-bold leading-none md:text-[30px]" style={{ color: rose }}><CountUp value={pendingPieces} /></div>
            <div className="mt-1 text-[length:var(--tx-fs-10,10px)] text-muted-foreground">{t('pieces')}</div>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto flex gap-1 border-b -mb-px">
          {([['challan', t('refinish')], ['refinish', t('refinishFromRefinish')]] as const).map(([k, label]) => (
            <Button
              key={k} variant="ghost"
              onClick={() => { if (k !== kind) { query.setPage(1); setStatus('all'); setKind(k); } }}
              className={cn(
                'rounded-none border-b-2 px-3 py-1.5 h-auto text-xs font-medium whitespace-nowrap md:px-4 md:py-2 md:text-sm',
                kind === k ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
            </Button>
          ))}
        </div>
        {perms.can_add_refinish && (
          <Button size="sm" className="max-md:!h-8 max-md:!rounded-lg max-md:!px-2 max-md:!text-[length:var(--tx-fs-11,11px)] max-md:!font-medium" onClick={() => { setEditing(null); onFormModeChange(kind); }}>
            <Plus className="h-3.5 w-3.5 mr-1 md:mr-1.5 md:h-4 md:w-4" />{kind === 'refinish' ? t('refinishFromRefinish') : t('addRefinish')}
          </Button>
        )}
      </div>

      {/* Tap a tile to filter by that status, same as the Overview stage tiles — tap again
          (or the active one) to clear back to "all". Replaces the old status dropdown, which
          worked but made people hunt through a list for something right in front of them. */}
      {counts && (
        <div className="grid grid-cols-3 gap-2">
          <GlowTile color={rose} name={t('rfReceived')} Icon={RotateCcw} value={counts.received ?? 0} active={status === 'received'} onClick={() => { query.setPage(1); setStatus(status === 'received' ? 'all' : 'received'); }} />
          <GlowTile color="var(--foreground)" neutral name={t('rfCompleted')} Icon={Check} value={counts.completed ?? 0} active={status === 'completed'} onClick={() => { query.setPage(1); setStatus(status === 'completed' ? 'all' : 'completed'); }} />
          <GlowTile color={OK_COLOR} name={t('rfDelivered')} Icon={Truck} value={counts.delivered ?? 0} active={status === 'delivered'} onClick={() => { query.setPage(1); setStatus(status === 'delivered' ? 'all' : 'delivered'); }} />
        </div>
      )}

      <ListSearchBar query={query} loading={loading} placeholder={t('searchRefinish')} className={BAR_MOBILE} phoneInline>
        <SortPicker fields={sortFields} value={sort} onChange={setSort} className="lg:hidden" />
        {partyOptions.length > 0 && <PartyFilter options={partyOptions} selected={activeParties} onChange={setPartyIds} />}
        <DateRangePicker longRanges size={isMobile ? 'sm' : 'default'}
          startDate={range.start} endDate={range.end} preset={preset} align="left"
          onApply={(start, end, chosen) => { query.setPage(1); setRange(start, end, chosen); }}
        />
      </ListSearchBar>

      {loading && rows.length === 0 ? (
        <ListSkeleton />
      ) : pageRows.length === 0 ? (
        <EmptyState title={query.search ? t('noResults') : t('noRefinish')} />
      ) : (
        <>
          {/* Phone cards */}
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 lg:hidden">
            {list.map((r) => r === DELIVERED_TOGGLE ? (
              <div key="delivered-toggle" className="rounded-lg border border-border md:col-span-2">{deliveredToggle}</div>
            ) : (
              <div key={r.id} className="tx-card t-shadow-sm space-y-1.5 rounded-[14px] p-2.5 transition hover:-translate-y-0.5 md:space-y-2 md:p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium md:text-sm">{r.refinish_no}</p>
                    <p className="truncate text-[length:var(--tx-fs-11,11px)] text-muted-foreground md:text-xs">{r.party.name} · {r.challan.challan_no}{r.source ? ` · ${t('fromRefinish')} ${r.source.refinish_no}` : ''}</p>
                    {r.reason && <p className="text-[length:var(--tx-fs-11,11px)] md:text-xs">{t('reason')}: {translateReason(r.reason, lang)}</p>}
                    {r.notes && <p className="text-[length:var(--tx-fs-11,11px)] text-muted-foreground md:text-xs [overflow-wrap:anywhere]">{t('notes')}: {r.notes}</p>}
                  </div>
                  <span className="flex items-center gap-1">
                    <UnlockCountBadge count={r.reverse_count} title={t('reversedTimes')} />
                    <RefinishStatus r={r} onMove={setMove} />
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  {photos(r)}
                  <span className="text-[length:var(--tx-fs-11,11px)] text-muted-foreground md:text-xs">{r.total_pieces} {t('pieces')} · <ChallanAge date={dayOf(r.created_at)} finished={r.status === 'delivered'} /></span>
                </div>
                {phoneActions(r)}
              </div>
            ))}
          </div>

          {/* Desktop table */}
          <TableWrap widths={[11, 10, 12, 8, 9, 9, 11, 9, 21]} stickyHeader>
            <thead className="sticky top-[var(--tx-header-h,0px)] z-10 bg-background text-[length:var(--tx-fs-11,11px)] uppercase tracking-wide text-muted-foreground">
              <tr>
                <SortHeading sortKey="refinish" label={t('refinish')} value={sort} onChange={setSort} />
                <SortHeading sortKey="client" label={t('party')} value={sort} onChange={setSort} />
                <SortHeading sortKey="challan" label={t('challan')} value={sort} onChange={setSort} />
                <SortHeading sortKey="design" label={t('designs')} value={sort} onChange={setSort} />
                <SortHeading sortKey="pieces" label={t('pieces')} defaultDir="desc" value={sort} onChange={setSort} className="text-right" />
                <SortHeading sortKey="notes" label={t('notes')} value={sort} onChange={setSort} />
                <SortHeading sortKey="status" label={t('status')} value={sort} onChange={setSort} className="text-center" />
                <SortHeading sortKey="date" label={t('age')} reversed value={sort} onChange={setSort} />
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {list.map((r) => r === DELIVERED_TOGGLE ? (
                <tr key="delivered-toggle" className="border-t border-border bg-muted/20">
                  <td colSpan={9} className="p-0">{deliveredToggle}</td>
                </tr>
              ) : (
                <tr key={r.id} className="border-t border-border hover:bg-accent">
                  <td className="px-3 py-2 font-medium [overflow-wrap:anywhere]">{r.refinish_no}</td>
                  <td className="px-3 py-2 [overflow-wrap:anywhere]">{r.party.name}</td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {r.challan.challan_no}
                    {r.source && <span className="block text-[length:var(--tx-fs-11,11px)]">↳ {t('fromRefinish')} {r.source.refinish_no}</span>}
                    {r.reason && <span className="block text-[length:var(--tx-fs-11,11px)]">{t('reason')}: {translateReason(r.reason, lang)}</span>}
                  </td>
                  <td className="px-3 py-2">{photos(r)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.total_pieces}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">{r.notes || <span className="italic">—</span>}</td>
                  <td className="px-3 py-2 text-center">
                    <span className="inline-flex items-center gap-1">
                      <RefinishStatus r={r} onMove={setMove} />
                      <UnlockCountBadge count={r.reverse_count} title={t('reversedTimes')} />
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums"><ChallanAge date={dayOf(r.created_at)} finished={r.status === 'delivered'} /></td>
                  <td className="px-3 py-2">{actions(r)}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </>
      )}

      <ListPagination query={query} className={PAGINATION_MOBILE} />

      <StepDialog
        open={!!move} title={moveTitle} icon={RotateCcw} color={rose} askReason={move?.dir === 'reverse'}
        info={move && move.row.items.length > 1 ? <RefinishMoveScope move={move} onChange={setMove} /> : undefined}
        onClose={() => setMove(null)} onSubmit={submitMove}
      />
      <HistoryDialog
        open={!!historyOf} onClose={() => setHistoryOf(null)} kind="refinish"
        id={historyOf?.id ?? null} title={historyOf?.refinish_no ?? ''}
      />
      <RefinishFormDialog
        open={formMode !== null} mode={formMode ?? 'challan'} onOpenChange={(o) => { if (!o) { onFormModeChange(null); setEditing(null); } }}
        editing={editing} onSaved={reload}
      />
      <ConfirmDelete
        open={!!toDelete} what={toDelete?.refinish_no ?? ''} busy={deleting}
        onCancel={() => setToDelete(null)} onConfirm={confirmDelete}
      />
    </div>
  );
}
