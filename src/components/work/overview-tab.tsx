'use client';

import { isFinished, stageRangesFor, stageSections, stepGroup } from '@/lib/steps';
import type { StepGroup } from '@/lib/permissions';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Hourglass, Layers, Plus, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { ListPagination, ListSearchBar } from '@/components/ui/list-controls';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { useListQuery } from '@/hooks/use-list-query';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { usePreloadNextPages } from '@/hooks/use-preload-next-pages';
import { DEFAULT_PAGE_SIZE, paginateArray } from '@/lib/pagination';
import { CATEGORIES, categoryKey } from '@/lib/categories';
import { narrowChallan } from '@/lib/narrow-challan';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useKept } from '@/hooks/use-kept';
import { errMsg, apiFetch } from '@/lib/api-client';
import { sectionDef } from '@/lib/sections';
import type { Challan, ChallanItem } from '@/services/challan.service';
import { useApp } from './provider';
import { useSavedRange } from './use-saved-dates';
import { SECTION_ICON } from './process-bar';
import { CountUp, FlowConnector, GlowTile } from './ui-flow';
import { ChallanCard, type ChallanAction } from './challan-card';
import { ChallanFormDialog } from './challan-form-dialog';
import { ChallanTable } from './challan-table';
import { ConfirmDelete } from './confirm-delete';
import { DeliveredSummary, DeliveryHistoryDialog } from './delivery-history';
import { HistoryDialog } from './history-dialog';
import { PartyFilter } from './party-filter';
import { SortPicker, type SortField, type SortState } from './sort-picker';
import { StepDialog } from './step-dialog';
import { jobGroupOfStep } from '@/lib/jobwork';
import { DELIVERED_TOGGLE, DeliveredToggle, EmptyState, ListSkeleton, BAR_MOBILE, PAGINATION_MOBILE, groupDelivered } from './ui-bits';

interface Stats {
  stages: Record<string, { challans: number; pieces: number }>;
  totalChallans: number;
  /** Challans with at least one design in the five stages (a challan in two stages counts once). */
  activeChallans?: number;
  /** Challans with at least one design still in the factory (Awaiting..Value Add, before Delivery). */
  inHouseChallans?: number;
  totalPieces: number;
  deliveredPieces: number;
  inProgressPieces: number;
  refinish: { received: number; completed: number; delivered: number } | null;
  /** Pieces pending in Refinish + From refinish (received + completed). */
  refinishPendingPieces?: number;
}

const AWAITING_COLOR = 'var(--tx-await)';
const num = (n: number) => n.toLocaleString('en-IN');

const SORT_KEY = 'app_challan_sort';
const DEFAULT_SORT: SortState = { key: 'date', dir: 'asc' };
const isSort = (s: unknown): s is SortState =>
  !!s && typeof (s as SortState).key === 'string' && ((s as SortState).dir === 'asc' || (s as SortState).dir === 'desc');
/** Number-aware compare so "1639" orders as 1639, not as text after "1068". */
const cmpNo = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

/**
 * Everything about challans on one screen, laid out like the Sales list: a stats strip, the
 * search / date / stage bar, then a table on desktop and cards on phones, with the paging
 * footer pinned to the bottom of the page. Tap a stage tile to filter. A worker who only
 * handles one department gets the same list as simple "My work" cards.
 */
export function OverviewTab({ reloadKey, onAddChallan, onOpenRefinish }: {
  /** Tapping the Refinish strip goes straight to the Refinish tab. */
  onOpenRefinish?: () => void;
  /** Phone only: puts a labelled Challan button on the date / per-page row. */
  onAddChallan?: () => void;
  /** Bumped by the page after it adds a challan, so this list reloads. */
  reloadKey: number;
}) {
  const { user, perms, isAdmin, t, stepName, steps: cfg, sectionName } = useApp();
  const isMobile = useIsMobile();
  const compact = !isAdmin && !perms.can_view_challan;

  // Search, filters and page stay while a challan is open, so Back shows the same list.
  const keepAs = `work_challans_${user.id}`;
  const query = useListQuery('challans', DEFAULT_PAGE_SIZE, keepAs);
  const { page, pageSize, setTotal } = query;
  const { range, preset, setRange } = useSavedRange('challans');
  const [stage, setStage] = useKept(`${keepAs}_stage`, 'all');
  /** The category picked under the Value Add card: '' = not picked yet, 'all' = all of them. */
  const [category, setCategory] = useKept(`${keepAs}_category`, '');
  const [rows, setRows] = useState<Challan[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);

  const [action, setAction] = useState<ChallanAction | null>(null);
  const [historyOf, setHistoryOf] = useState<{ challan: Challan; stepNo: number | null } | null>(null);
  const [editing, setEditing] = useState<Challan | null>(null);
  const [toDelete, setToDelete] = useState<Challan | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [showDelivered, setShowDelivered] = useKept(`${keepAs}_completed`, false);
  /** The day the delivery history opens on; null = closed. */
  const [historyDay, setHistoryDay] = useState<string | null>(null);
  /** Party filter: 'all' or a party id (only parties that have a challan in the range are offered). */
  const [partyIds, setPartyIds] = useKept<string[]>(`${keepAs}_party`, []);
  // Sort: remembered per device, like the theme / text-size toggles (read after mount, SSR-safe).
  const [sort, setSort] = useState<SortState>(DEFAULT_SORT);
  const sortLoaded = useRef(false);

  // The whole matching list (date range + stage, but no search/page), fetched once — the search
  // box below filters it client-side (no API call per keystroke) instead of the server
  // re-querying on every one.
  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setLoading(true);
    try {
      // "My work" is everything waiting for the worker, however old, so it carries no date range.
      const params = new URLSearchParams(compact ? {} : { from: range.start, to: range.end });
      if (stage !== 'all') params.set('stage', stage);
      const list = await apiFetch<{ challans: Challan[] }>(`/api/challans?${params}`);
      if (seq !== loadSeq.current) return;
      setRows(list.challans);
    } catch (e) {
      if (seq === loadSeq.current) toast.error(errMsg(e, t('failed')));
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [range, stage, compact, t]);

  const partyOptions = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of rows) m.set(c.party.id, c.party.name);
    return [...m.entries()].sort((x, y) => x[1].localeCompare(y[1]));
  }, [rows]);
  // A party that has no challan in the new range any more falls back to "all".
  const activeParties = useMemo(() => partyIds.filter((id) => partyOptions.some(([pid]) => pid === id)), [partyIds, partyOptions]);

  const chosenCategory = stage === 'value_add' && category && category !== 'all' ? Number(category) : null;
  // With a stage card picked, a row shows only the designs at that stage (and of the chosen category).
  const keep = useMemo(() => {
    const range = stage === 'all' ? undefined : stageRangesFor(cfg)[stage];
    if (!range) return undefined;
    return (i: ChallanItem) => i.steps_done >= range[0] && i.steps_done <= range[1] && (chosenCategory === null || i.category === chosenCategory);
  }, [cfg, stage, chosenCategory]);

  const filtered = useMemo(() => {
    const q = query.search.trim().toLowerCase();
    const byParty = activeParties.length === 0 ? rows : rows.filter((c) => activeParties.includes(c.party.id));
    const matching = chosenCategory === null || !keep ? byParty : byParty.filter((c) => c.items.some(keep));
    const list = matching.map((c) => narrowChallan(c, keep));
    if (!q) return list;
    return list.filter((c) =>
      c.challan_no.toLowerCase().includes(q)
      || c.party.name.toLowerCase().includes(q)
      || c.party.mobile.includes(q)
      || c.items.some((i) => i.design_no.toLowerCase().includes(q)));
  }, [rows, query.search, activeParties, keep, chosenCategory]);

  // Client-side sort of the already-filtered list. Date ties break by challan number so the order
  // is always stable. The whole thing runs in the browser — no extra request.
  const sorted = useMemo(() => {
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      let r: number;
      switch (sort.key) {
        case 'challan': r = cmpNo(a.challan_no, b.challan_no); break;
        case 'client': r = a.party.name.localeCompare(b.party.name, undefined, { sensitivity: 'base' }) || cmpNo(a.challan_no, b.challan_no); break;
        case 'pieces': r = (a.total_pieces - b.total_pieces) || cmpNo(a.challan_no, b.challan_no); break;
        case 'design': r = cmpNo(a.items[0]?.design_no ?? '', b.items[0]?.design_no ?? '') || cmpNo(a.challan_no, b.challan_no); break;
        case 'status': r = (a.steps_done - b.steps_done) || cmpNo(a.challan_no, b.challan_no); break;
        case 'date':
        default: r = (a.challan_date < b.challan_date ? -1 : a.challan_date > b.challan_date ? 1 : 0) || cmpNo(a.challan_no, b.challan_no); break;
      }
      return r * dir;
    });
  }, [filtered, sort]);

  const changeSort = (next: SortState) => { query.setPage(1); setSort(next); };

  const sortFields: SortField[] = [
    { key: 'date', label: t('challanDate'), defaultDir: 'asc' },
    { key: 'challan', label: t('challan'), defaultDir: 'asc' },
    { key: 'client', label: t('party'), defaultDir: 'asc' },
    { key: 'pieces', label: t('sortPieces'), defaultDir: 'desc' },
    { key: 'design', label: t('designs'), defaultDir: 'asc' },
    { key: 'status', label: t('status'), defaultDir: 'asc' },
  ];

  // Load the saved sort once (after mount), then keep it in sync — never writing the default back
  // over a saved choice before we've had a chance to read it.
  useEffect(() => {
    try { const raw = localStorage.getItem(SORT_KEY); if (raw) { const s = JSON.parse(raw); if (isSort(s)) setSort(s); } } catch { /* ignore */ }
    sortLoaded.current = true;
  }, []);
  useEffect(() => {
    if (!sortLoaded.current) return;
    try { localStorage.setItem(SORT_KEY, JSON.stringify(sort)); } catch { /* ignore */ }
  }, [sort]);
  // Deleting the last row of the last page must not leave you on a page that no longer exists.
  const lastPage = Math.max(1, Math.ceil(filtered.length / pageSize));
  useEffect(() => { if (!loading && page > lastPage) query.setPage(lastPage); }, [loading, page, lastPage]); // eslint-disable-line react-hooks/exhaustive-deps
  // Drop a chosen party that has no challan in the current dates, so it does not quietly come back later.
  useEffect(() => {
    if (loading) return;
    setPartyIds((cur) => (cur.every((id) => partyOptions.some(([pid]) => pid === id)) ? cur : cur.filter((id) => partyOptions.some(([pid]) => pid === id))));
  }, [loading, partyOptions, setPartyIds]);
  useEffect(() => { setTotal(filtered.length); }, [filtered, setTotal]);

  const pageRows = useMemo(() => paginateArray(sorted, page, pageSize), [sorted, page, pageSize]);
  usePreloadNextPages(sorted, page, pageSize, (c) => c.items);

  // The summary numbers only depend on the date range (and on changes), not on the page,
  // the search text or the stage tile, so those no longer cost a second request each time.
  const statsSeq = useRef(0);
  const loadStats = useCallback(async () => {
    if (compact) return;
    const seq = ++statsSeq.current;
    try {
      const st = await apiFetch<Stats>(`/api/challans/stats?${new URLSearchParams({ from: range.start, to: range.end })}`);
      if (seq === statsSeq.current) setStats(st);
    } catch (e) {
      if (seq === statsSeq.current) toast.error(errMsg(e, t('failed')));
    }
  }, [range, compact, t]);

  useEffect(() => {
    void load();
  }, [load, reloadKey, version]);

  useEffect(() => {
    void loadStats();
  }, [loadStats, reloadKey, version]);

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/challans/${toDelete.id}`, { method: 'DELETE' });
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

  /** Send one step move; `reason` is the undo reason or the optional remark. */
  const run = async (a: ChallanAction, reason: string, jobWorkerId?: string | null) => {
    try {
      await apiFetch(`/api/challans/${a.challan.id}/move`, {
        method: 'POST',
        body: JSON.stringify({
          dir: a.dir, expected: a.challan.steps_done, ...(reason ? { reason } : {}), ...(jobWorkerId ? { jobWorkerId } : {}),
        }),
      });
    } catch (e) {
      // Someone else moved it first: show the list as it really is.
      if (e instanceof Error && /refresh/i.test(e.message)) reload();
      throw e;
    }
    toast.success(`${t('saved')} ✔`);
    reload();
  };

  const submitAction = async (reason: string, jobWorkerId?: string | null) => {
    if (!action) return;
    try {
      await run(action, reason, jobWorkerId);
    } catch (e) {
      // Someone else moved it first: the list has been refreshed, so close this confirmation
      // rather than let a retry send the old step again.
      if (e instanceof Error && /refresh/i.test(e.message)) { setAction(null); toast.error(e.message); return; }
      throw e;
    }
    setAction(null);
  };

  const actionTitle = action
    ? `${action.dir === 'reverse' ? `${t('undo')}: ` : ''}${stepName(action.stepNo)}`
    : '';
  // The department the step actually being confirmed belongs to — gives the
  // PIN dialog its own round icon + colour, same as the stat tiles above and
  // the dedicated challan page's own journey, instead of the plain icon-less
  // card it showed before.
  const actionSec = action ? sectionDef(stepGroup(cfg, action.stepNo)) : null;

  // One tile per main step of the flow, in its own order (its own main steps included).
  const stageTiles: { id: string; name: string; color: string; base: StepGroup | null }[] =
    stageSections(cfg).map((st) => ({ id: st.stage, name: sectionName(st.section, sectionDef(st.base).labelKey), color: sectionDef(st.base).color, base: st.base as StepGroup | null }));
  // Delivery is pulled out of the in-factory group and shown on its own; everything before it (Awaiting +
  // Check..Value Add) is the work still in the factory, summed into the "In Factory" tile.
  const deliveryTile = stageTiles.find((tl) => tl.id === 'delivery') ?? null;
  const inHouseTiles: typeof stageTiles = [
    { id: 'awaiting', name: t('stageAwaiting'), color: AWAITING_COLOR, base: null },
    ...stageTiles.filter((tl) => tl.id !== 'delivery'),
  ];
  // The "In Factory" headline numbers (pieces summed over Awaiting..Value Add; challans de-duplicated server-side).
  const inHousePieces = inHouseTiles.reduce((a, tl) => a + (stats?.stages[tl.id]?.pieces ?? 0), 0);
  const inHouseChallans = stats
    ? (stats.inHouseChallans ?? Math.max(0, (stats.activeChallans ?? 0) - (stats.stages.delivery?.challans ?? 0)))
    : 0;
  const deliveryCounts = (deliveryTile && stats?.stages[deliveryTile.id]) || { challans: 0, pieces: 0 };
  const DeliveryIcon = deliveryTile?.base ? SECTION_ICON[deliveryTile.base] : Hourglass;

  // A row may show only some designs; actions work on the whole challan.
  const whole = (c: Challan) => rows.find((r) => r.id === c.id) ?? c;
  const handlers = {
    onAction: (a: ChallanAction) => setAction({ ...a, challan: whole(a.challan) }),
    onHistory: (c: Challan) => setHistoryOf({ challan: whole(c), stepNo: null }),
    onEdit: (c: Challan) => setEditing(whole(c)),
    onDelete: (c: Challan) => setToDelete(whole(c)),
  };

  return (
    <div className="flex flex-1 flex-col gap-3">
      {/* Holds the pipeline's place until the counts arrive, so nothing below jumps. */}
      {!compact && !stats && <div className="h-[150px] animate-pulse rounded-2xl bg-muted/50 md:h-[210px]" aria-hidden />}
      {!compact && stats && (
        <>
          {/* Pipeline. (The summary "insights" strip is intentionally removed — a dedicated dashboard
              will replace it later.) */}
          <div>
            {/* The pipeline: the in-factory stages as glowing nodes on a live conveyor. */}
            <div className="flex items-stretch overflow-x-auto px-0.5 py-1 no-scrollbar">
              {inHouseTiles.map((tile, i) => {
                const s = stats.stages[tile.id] ?? { challans: 0, pieces: 0 };
                const Icon = tile.base ? SECTION_ICON[tile.base] : Hourglass;
                return (
                  <Fragment key={tile.id}>
                    {i > 0 && <FlowConnector color={tile.color} />}
                    <GlowTile
                      className="flex-1"
                      color={tile.color} name={tile.name} Icon={Icon}
                      value={s.pieces} sub={`${t('pieces')} · ${s.challans}`}
                      active={stage === tile.id}
                      onClick={() => { query.setPage(1); setStage(stage === tile.id ? 'all' : tile.id); }}
                    />
                  </Fragment>
                );
              })}
            </div>

            {/* The "core": the In Factory total (sum of the stages above), with Delivery branched off and the stage mix. */}
            {/* Core + Refinish share one row (split in half on desktop); they stack on phones. */}
            <div className={stats.refinish ? 'mt-2.5 grid items-stretch gap-2 md:mt-3 md:grid-cols-2' : 'mt-2.5 md:mt-3'}>
            <div
              className="tx-glass t-shadow flex h-full flex-wrap items-center gap-x-5 gap-y-3 rounded-[20px] p-3.5 md:p-5"
              style={{ backgroundImage: 'radial-gradient(600px 180px at 12% 0%, color-mix(in oklch, var(--tx-va) 16%, transparent), transparent 70%)' }}
            >
              <span
                className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] text-background md:h-[46px] md:w-[46px]"
                style={{ backgroundImage: 'linear-gradient(135deg, var(--tx-va), var(--tx-deliv))', boxShadow: '0 0 26px -6px var(--tx-va)' }}
              ><Layers className="h-5 w-5 md:h-[22px] md:w-[22px]" /></span>

              <button
                type="button" onClick={() => { query.setPage(1); setStage('all'); }}
                className="rounded-lg text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="block text-[length:var(--tx-fs-10,10px)] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{t('inFactoryTotal')}</span>
                <span className="mt-1 block text-[30px] font-extrabold leading-none tracking-tight md:text-[42px]">
                  <CountUp value={inHousePieces} />
                  <span className="ml-1.5 text-[length:var(--tx-fs-13,13px)] font-semibold tracking-normal text-muted-foreground md:text-[15px]">{t('pieces')} · {inHouseChallans}</span>
                </span>
              </button>

              {deliveryTile && (
                <>
                  <span className="hidden w-px self-stretch bg-[var(--tx-stroke-2)] md:block" aria-hidden />
                  <button
                    type="button" onClick={() => { query.setPage(1); setStage(stage === deliveryTile.id ? 'all' : deliveryTile.id); }}
                    className="flex items-center gap-3 rounded-lg text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] text-white" style={{ backgroundColor: deliveryTile.color, boxShadow: `0 0 20px -4px ${deliveryTile.color}` }}>
                      <DeliveryIcon className="h-[18px] w-[18px]" />
                    </span>
                    <span className="block">
                      <span className="block text-[length:var(--tx-fs-10,10px)] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{t('dlReady')}</span>
                      <span className="mt-0.5 block text-[22px] font-bold leading-none md:text-[26px]" style={{ color: deliveryTile.color }}><CountUp value={deliveryCounts.pieces} /></span>
                      <span className="mt-1 block text-[9.5px] text-muted-foreground">{t('pieces')} · {deliveryCounts.challans}</span>
                    </span>
                  </button>
                </>
              )}

              <DeliveredSummary refreshToken={`${reloadKey}-${version}`} onOpen={setHistoryDay} />

              {/* Stage mix of the in-factory work — each segment in its stage colour. It fills the space left on the right. */}
              {inHousePieces > 0 && (
                <div className="ml-auto hidden min-w-12 flex-1 md:block">
                  <div className="flex h-2 overflow-hidden rounded-full" style={{ backgroundColor: 'var(--tx-track)' }}>
                    {inHouseTiles.map((seg) => {
                      const p = stats.stages[seg.id]?.pieces ?? 0;
                      const pct = (p / inHousePieces) * 100;
                      return pct > 0 ? <span key={seg.id} title={`${seg.name}: ${num(p)}`} style={{ width: `${pct}%`, backgroundColor: seg.color }} /> : null;
                    })}
                  </div>
                </div>
              )}
            </div>
            {stats.refinish && (
              <button
                type="button" onClick={onOpenRefinish} disabled={!onOpenRefinish}
                className="tx-glass t-shadow flex h-full w-full items-center gap-3 rounded-[20px] p-3.5 text-left transition enabled:cursor-pointer enabled:hover:brightness-[0.98] enabled:active:scale-[0.99] md:gap-4 md:p-5"
                style={{ backgroundImage: `radial-gradient(520px 170px at 88% 0%, color-mix(in oklch, ${sectionDef('refinish').color} 15%, transparent), transparent 70%)`, borderColor: `color-mix(in oklch, ${sectionDef('refinish').color} 22%, var(--tx-stroke))` }}
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] text-white md:h-[46px] md:w-[46px]" style={{ backgroundColor: sectionDef('refinish').color, boxShadow: `0 0 22px -5px ${sectionDef('refinish').color}` }}><RotateCcw className="h-4 w-4 md:h-[20px] md:w-[20px]" /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[length:var(--tx-fs-10,10px)] font-semibold uppercase tracking-[0.14em]" style={{ color: sectionDef('refinish').color }}>{t('refinish')}</p>
                  <p className="mt-0.5 truncate text-[length:var(--tx-fs-11,11px)] leading-tight text-muted-foreground md:text-xs">{t('refinishPending')}</p>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-[22px] font-bold leading-none tabular-nums md:text-[26px]" style={{ color: sectionDef('refinish').color }}><CountUp value={stats.refinishPendingPieces ?? 0} /></div>
                  <div className="mt-1 text-[9.5px] text-muted-foreground">{t('pieces')}</div>
                </div>
                {onOpenRefinish && <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />}
              </button>
            )}
            </div>
          </div>
        </>
      )}

      {compact && <h2 className="text-base font-semibold">{t('myWork')}</h2>}

      <ListSearchBar query={query} loading={loading} placeholder={t('searchChallans')} className={BAR_MOBILE} phoneInline hasActiveFilter={chosenCategory !== null || activeParties.length > 0}>
        {!compact && (
          <>
            {stage === 'value_add' && (
              <Select value={category} onValueChange={(v) => { query.setPage(1); setCategory(v); }}>
                <SelectTrigger className="h-9 w-48 max-md:h-8 max-md:w-40 max-md:text-xs" aria-label={t('category')}>
                  <SelectValue placeholder={t('selectCategory')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('allCategories')}</SelectItem>
                  {CATEGORIES.map((c) => <SelectItem key={c} value={String(c)}>{t(categoryKey(c))}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            <SortPicker fields={sortFields} value={sort} onChange={changeSort} className="lg:hidden" />
            {partyOptions.length > 0 && (
              <PartyFilter options={partyOptions} selected={activeParties} onChange={(ids) => { query.setPage(1); setPartyIds(ids); }} />
            )}
            <DateRangePicker
              startDate={range.start} endDate={range.end} preset={preset} align="left" longRanges size={isMobile ? 'sm' : 'default'}
              onApply={(start, end, chosen) => { query.setPage(1); setRange(start, end, chosen); }}
            />
            {onAddChallan && (
              <Button size="sm" className="order-last shrink-0 md:hidden" onClick={onAddChallan}>
                <Plus className="mr-0.5 h-3 w-3" />{t('addChallan')}
              </Button>
            )}
          </>
        )}
      </ListSearchBar>

      {loading && rows.length === 0 ? (
        <ListSkeleton />
      ) : pageRows.length === 0 ? (
        <EmptyState title={query.search ? t('noResults') : compact ? t('nothingToDo') : t('noChallans')} />
      ) : (
        <>
          {/* Phone cards (and the whole list for a worker's "My work") */}
          <div className={compact ? 'space-y-2' : 'grid grid-cols-1 gap-2 md:grid-cols-2 lg:hidden'}>
            {(() => {
              // A worker's "My work" is only what is waiting for them, so it is not grouped.
              if (compact) return pageRows.map((c) => <ChallanCard key={c.id} challan={c} compact {...handlers} />);
              const { list, deliveredCount } = groupDelivered(pageRows, (c) => isFinished(cfg, c.steps_done), showDelivered);
              return list.map((c) => c === DELIVERED_TOGGLE
                ? (
                  <div key="delivered-toggle" className="rounded-lg border border-border md:col-span-2">
                    <DeliveredToggle label={t('completedStatus')} count={deliveredCount} open={showDelivered} onToggle={() => setShowDelivered((v) => !v)} />
                  </div>
                )
                : <ChallanCard key={c.id} challan={c} {...handlers} />);
            })()}
          </div>
          {/* Desktop table */}
          {!compact && <ChallanTable rows={pageRows} sort={sort} onSort={changeSort} showDelivered={showDelivered} onToggleDelivered={() => setShowDelivered((v) => !v)} {...handlers} />}
        </>
      )}

      <ListPagination query={query} className={PAGINATION_MOBILE} />

      <StepDialog
        open={!!action}
        title={actionTitle}
        icon={actionSec ? SECTION_ICON[actionSec.key] : undefined}
        color={actionSec?.color}
        askReason={action?.dir === 'reverse'}
        jobGroup={action?.dir === 'forward' ? jobGroupOfStep(cfg, action.stepNo) : null}
        info={action && action.challan.items.length > 1 ? <p className="text-center text-sm font-semibold">{t('allDesigns')}</p> : undefined}
        onClose={() => setAction(null)}
        onSubmit={submitAction}
      />

      {historyDay && <DeliveryHistoryDialog initialDay={historyDay} onClose={() => setHistoryDay(null)} />}

      <HistoryDialog
        open={!!historyOf} onClose={() => setHistoryOf(null)} kind="challan" stepNo={historyOf?.stepNo ?? null}
        id={historyOf?.challan.id ?? null} title={historyOf?.challan.challan_no ?? ''}
      />
      <ChallanFormDialog
        open={!!editing} onOpenChange={(o) => { if (!o) setEditing(null); }} editing={editing} onSaved={reload}
      />
      <ConfirmDelete
        open={!!toDelete} what={toDelete?.challan_no ?? ''} busy={deleting}
        onCancel={() => setToDelete(null)} onConfirm={confirmDelete}
      />
    </div>
  );
}
