'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { format, subDays } from 'date-fns';
import { ChevronDown, Clock, Coins, Package, RotateCcw, Truck, Users } from 'lucide-react';
import { toast } from 'sonner';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { errMsg, apiFetch } from '@/lib/api-client';
import { translateReason, type WorkKey } from '@/lib/i18n';
import { sectionDef, type Section } from '@/lib/sections';
import type { DashboardData as Dash } from '@/services/dashboard.service';
import { flowOf, isFinished, lastDoneId, stageSections } from '@/lib/steps';
import { useApp } from './provider';
import { CategoryInner } from './dashboard-category';
import { useSaved, useSavedRange } from './use-saved-dates';
import { EmptyState } from './ui-bits';
import { CountUp } from './ui-flow';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { useSavedSearch } from '@/hooks/use-saved-search';

/**
 * The Dashboard tab: plain-words business numbers for a date range. One page date (top right) plus a small date
 * button on each box; choosing a page date puts every box back on it. Everything that can open something is a
 * button. The dates last set are remembered (in this browser).
 */

type Range = { start: string; end: string };
const fmt = (d: Date) => format(d, 'yyyy-MM-dd');
/** "Last N days", today included. */
const rangeOfDays = (n: number): Range => ({ start: fmt(subDays(new Date(), Math.max(1, n) - 1)), end: fmt(new Date()) });
/** Days of the range so far: days still to come (a range picked past today) are not counted. */
const daysOfRange = ({ start, end }: Range) => {
  const today = fmt(new Date());
  const until = end > today && start <= today ? today : end;
  return Math.max(1, Math.round((Date.parse(`${until}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) + 1);
};
const MAX_DAYS = 3650;
const num = (n: number) => n.toLocaleString('en-IN');
const inr = (n: number) => (n >= 10_000_000 ? `₹${(n / 10_000_000).toFixed(2)} Cr` : n >= 100_000 ? `₹${(n / 100_000).toFixed(1)} L` : `₹${Math.round(n).toLocaleString('en-IN')}`);
/** Money per piece over the pieces that HAVE a rate, so an unpriced design never drags the average down. */
const unit = (x: { money: number | null; ratedPieces: number }) => (x.ratedPieces ? (x.money ?? 0) / x.ratedPieces : 0);
/** False when no piece has a rate. Its money is then unknown, not ₹0. */
const hasRate = (row: { ratedPieces: number }) => row.ratedPieces > 0;
/** True when the money covers only some of the pieces. */
const isPartlyRated = (row: { ratedPieces: number; pieces: number }) => hasRate(row) && row.ratedPieces < row.pieces;
const fill = (s: string, v: Record<string, string | number>) => Object.entries(v).reduce((a, [k, x]) => a.split(`{${k}}`).join(String(x)), s);

/* ---- traffic lights: theme-aware via the --tx-* token layer (bar FILL, readable TEXT, chip BG) ---- */
type Light = 'good' | 'mid' | 'bad';
const light = (d: number, a: number, b: number): Light => (d <= a ? 'good' : d <= b ? 'mid' : 'bad');
const FILL: Record<Light, string> = { good: 'var(--tx-good-fill)', mid: 'var(--tx-mid-fill)', bad: 'var(--tx-bad-fill)' };
const TXT: Record<Light, string> = { good: 'var(--tx-good)', mid: 'var(--tx-mid)', bad: 'var(--tx-bad)' };
const BG: Record<Light | 'grey', string> = { good: 'var(--tx-good-bg)', mid: 'var(--tx-mid-bg)', bad: 'var(--tx-bad-bg)', grey: 'var(--muted)' };

/* The "custom date" highlight: a neutral emphasis built from the theme's own foreground + card, so it
   stays dark on the dark ground (never a light/amber fill) and still works if light mode is enabled. */
const CUSTOM_BG = 'color-mix(in oklch, var(--foreground) 8%, var(--card))';
const CUSTOM_BORDER = 'color-mix(in oklch, var(--foreground) 45%, var(--border))';

/* ---- the main steps, each with the shown steps inside it ---- */
interface Dept { key: Section; stage: string; name: string; steps: number[] }
/** `key` is the built-in main step whose colour it wears; `steps` are 0-based step IDs (the index into the per-step arrays). */
function useDepts(): Dept[] {
  const { steps: cfg, sectionName } = useApp();
  return useMemo(
    () => stageSections(cfg).map((st) => ({ key: st.base as Section, stage: st.stage, name: sectionName(st.section, sectionDef(st.base).labelKey), steps: st.steps.map((id) => id - 1) })),
    [cfg, sectionName],
  );
}
const color = (k: Section) => sectionDef(k).color;
const soft = (k: Section) => `color-mix(in oklch, ${color(k)} 32%, var(--card))`;
/** Which main step a step (0-based ID) belongs to. */
const stepDept = (depts: Dept[], id0: number) => Math.max(0, depts.findIndex((d) => d.steps.includes(id0)));

interface Ctx {
  load: (r: Range) => Promise<Dash>;
  common: Range;
  own: Record<string, Range>;
  setOwn: (id: string, days: number | null) => void;
  /** Which collapsible groups are open (Parties and designs, Money start closed). */
  groups: Record<string, boolean>;
  setGroup: (k: string, open: boolean) => void;
  pick: { dept: number | null; party: string | null; design: string | null };
  setPick: (p: Partial<{ dept: number | null; party: string | null; design: string | null }>) => void;
}
const DashCtx = createContext<Ctx | null>(null);
const useDash = () => { const v = useContext(DashCtx); if (!v) throw new Error('DashCtx'); return v; };

/** Loads one range through the shared cache, so boxes on the same dates share one request. */
function useData(range: Range) {
  const { load } = useDash();
  const key = `${range.start}|${range.end}`;
  const [st, setSt] = useState<{ key: string; data?: Dash; err?: string }>({ key: '' });
  useEffect(() => {
    let live = true;
    load(range).then((data) => { if (live) setSt({ key, data }); }).catch((e) => { if (live) setSt({ key, err: errMsg(e) }); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for `range`
  }, [load, key]);
  return st.key === key ? st : { key, data: undefined, err: undefined };
}

function Card({ id, className, children }: { id?: string; className?: string; children: React.ReactNode }) {
  return <section id={id} className={cn('tx-card t-shadow-sm min-w-0 rounded-[16px] p-3', className)}>{children}</section>;
}

/**
 * "Last [60] days": a number box instead of a calendar. Type a number of days (7, 90, 365 …) and press Enter or leave the box; a
 * wrong entry goes back to the last good one. `compact` is the small one on each box.
 */
function DaysInput({ value, onApply, compact, highlight }: { value: number; onApply: (n: number) => void; compact?: boolean; highlight?: boolean }) {
  const { t } = useApp();
  const [text, setText] = useState(String(value));
  useEffect(() => { setText(String(value)); }, [value]);
  const commit = () => {
    const n = Math.min(MAX_DAYS, parseInt(text, 10));
    if (!Number.isFinite(n) || n < 1) { setText(String(value)); return; }
    setText(String(n));
    if (n !== value) onApply(n);
  };
  return (
    <label
      title={t('dbDaysTitle')}
      // Custom-date highlight stays dark (a faint foreground-on-card lift + brighter border), so it
      // reads on the dark ground and never turns into the light/white box it used to.
      style={highlight ? { borderColor: CUSTOM_BORDER, backgroundColor: CUSTOM_BG } : undefined}
      className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-[10px] border border-border bg-card px-2 text-muted-foreground', compact ? 'h-8 text-[length:var(--tx-fs-11,11px)]' : 'h-9 text-xs')}
    >
      <span>{t('dbLastDays')}</span>
      <Input
        inputMode="numeric" value={text} aria-label={t('dbDaysTitle')} maxLength={4}
        onChange={(e) => setText(e.target.value.replace(/\D/g, ''))} onBlur={commit} onFocus={(e) => e.target.select()}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); commit(); (e.target as HTMLInputElement).blur(); } }}
        className={cn('num h-6 border-0 bg-transparent px-1 text-center font-bold text-foreground shadow-none focus-visible:ring-1', compact ? 'w-10 text-xs' : 'w-12 text-sm')}
      />
      <span>{t('dbDaysWord')}</span>
    </label>
  );
}

/** A box with its own small days box. Shows the page days until one is chosen here. */
function Box({ id, title, help, children, className, noDates }: {
  id: string; title: string; help?: string; className?: string; noDates?: boolean;
  children: (d: Dash, range: Range) => React.ReactNode;
}) {
  const { common, own, setOwn } = useDash();
  const { t } = useApp();
  const range = own[id] ?? common;
  const { data, err } = useData(range);
  return (
    <Card id={`dash-${id}`} className={cn('scroll-mt-16', className)}>
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-[length:var(--tx-fs-13,13px)] font-bold">{title}</h2>
          {help && <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">{help}</p>}
        </div>
        {!noDates && (
          <div className="flex shrink-0 items-center gap-1">
            {own[id] && (
              <button type="button" onClick={() => setOwn(id, null)} title={t('dbUseTop')} aria-label={t('dbUseTop')}
                style={{ borderColor: CUSTOM_BORDER, backgroundColor: CUSTOM_BG }}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] border text-muted-foreground transition hover:text-foreground hover:brightness-125">
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
            <DaysInput compact highlight={!!own[id]} value={daysOfRange(range)} onApply={(n) => setOwn(id, n)} />
          </div>
        )}
      </div>
      {err ? <p className="py-6 text-center text-xs text-red-600">{err}</p>
        : !data ? <div className="h-32 animate-pulse rounded-lg bg-muted/40" aria-hidden />
        : children(data, range)}
    </Card>
  );
}

const prefersReduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A bar that grows from 0 on appear (and when its value changes), with a gradient fill + soft glow. */
function Bar({ pct, fill: f, h = 5 }: { pct: number; fill: string; h?: number }) {
  const target = Math.max(0, Math.min(100, pct));
  const [w, setW] = useState(0);
  useEffect(() => {
    // All setState runs inside rAF (never synchronously in the effect body). Reduced-motion jumps in one
    // frame; otherwise a second rAF lets the 0 width paint first so the grow transition actually plays.
    if (prefersReduced()) {
      const id = requestAnimationFrame(() => setW(target));
      return () => cancelAnimationFrame(id);
    }
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setW(target)));
    return () => cancelAnimationFrame(id);
  }, [target]);
  return (
    <span className="block w-full overflow-hidden rounded-full" style={{ height: h, background: 'var(--tx-track)' }}>
      <i
        className="block h-full rounded-full"
        style={{ width: `${w}%`, backgroundImage: `linear-gradient(90deg, color-mix(in oklch, ${f} 55%, transparent), ${f})`, boxShadow: `0 0 10px -3px ${f}`, transition: 'width 0.8s cubic-bezier(0.2, 0.7, 0.2, 1)' }}
      />
    </span>
  );
}
const Tag = ({ tone, children }: { tone: Light | 'grey'; children: React.ReactNode }) => (
  <span className="inline-block whitespace-nowrap rounded-full px-2 py-px text-[10.5px] font-semibold" style={tone === 'grey' ? { background: 'var(--muted)', color: 'var(--muted-foreground)' } : { background: BG[tone], color: TXT[tone] }}>{children}</span>
);
const Rank = ({ n }: { n: number }) => <span className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-md bg-muted text-[10.5px] font-bold text-muted-foreground">{n}</span>;

/* ================= KPI row ================= */
function Kpis() {
  const { t } = useApp();
  const { common } = useDash();
  const { data } = useData(common);
  if (!data) return <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-[68px] animate-pulse rounded-[14px] bg-muted/40" />)}</div>;
  const k = data.kpis;
  const change = (c: number | null) => (c === null ? null : `${c > 0 ? '+' : ''}${c}%`);
  const allPieces = data.parties.reduce((total, party) => total + party.pieces, 0);
  const ratedPieces = data.parties.reduce((total, party) => total + party.ratedPieces, 0);
  const moneyCoverage = ratedPieces < allPieces ? fill(t('dbRatedOf'), { a: num(ratedPieces), b: num(allPieces) }) : t('dbK1d');
  const items = [
    { l: t('dbK1'), d: moneyCoverage, v: k.money === null ? '—' : inr(k.money), ch: change(k.moneyChange), Icon: Coins, bg: BG.good, fg: TXT.good },
    { l: t('dbK2'), d: t('dbK2d'), v: <CountUp value={k.pieces} />, ch: change(k.piecesChange), Icon: Package, bg: soft('raw_receive'), fg: color('raw_receive') },
    { l: t('dbK3'), d: t('dbK3d'), v: `${k.deliveredPct}%`, ch: null, Icon: Truck, bg: soft('delivery'), fg: color('delivery') },
    { l: t('dbK4'), d: t('dbK4d'), v: k.avgDays === null ? '—' : String(Math.round(k.avgDays)), ch: null, Icon: Clock, bg: soft('machine'), fg: color('machine') },
    { l: t('dbK5'), d: t('dbK5d'), v: <CountUp value={data.parties.length} />, ch: null, Icon: Users, bg: soft('stitch'), fg: color('stitch') },
  ];
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
      {items.map((x) => (
        <div key={x.l} className="tx-card t-shadow-sm grid grid-cols-[32px_minmax(0,1fr)] items-center gap-x-2.5 rounded-[16px] px-3 py-2.5">
          <span className="row-span-3 grid h-8 w-8 place-items-center rounded-[10px]" style={{ background: x.bg, color: x.fg, boxShadow: `0 0 16px -7px ${x.fg}` }}><x.Icon className="h-[17px] w-[17px]" /></span>
          <span className="num text-[19px] font-extrabold leading-tight">{x.v}</span>
          <span className="text-[11.5px] text-muted-foreground">{x.l}</span>
          <span className="text-[length:var(--tx-fs-11,11px)] text-muted-foreground">{x.ch ? <b className={cn('font-bold', x.ch.startsWith('-') ? 'text-red-600' : 'text-green-700')}>{x.ch} </b> : null}{x.ch ? t('dbVsLast') : x.d}</span>
        </div>
      ))}
    </div>
  );
}

/* ================= 5 slowest challans ================= */
function SlowChallans() {
  const { t } = useApp();
  return (
    <Box id="slow" title={t('dbSlowT')} help={t('dbSlowH')}>
      {(d) => <SlowInner d={d} />}
    </Box>
  );
}
function SlowInner({ d }: { d: Dash }) {
  const { t, steps: cfg, stepName } = useApp();
  const depts = useDepts();
  const router = useRouter();
  const [all, setAll] = useState(false);
  const rows = d.slowChallans;
  if (rows.length === 0) return <EmptyState title={t('dbEmpty')} />;
  const m = rows[0].days || 1;
  const header = (
    <div className="hidden grid-cols-[24px_minmax(150px,1.3fr)_minmax(110px,1fr)_minmax(130px,1fr)_minmax(100px,2fr)_50px] gap-3 px-2 pb-1 text-[length:var(--tx-fs-11,11px)] text-muted-foreground md:grid">
      <span /><span>{t('dbColChallan')}</span><span>{t('dbColParty')}</span><span>{t('dbNow')}</span><span /><span className="text-right">{t('dbDays')}</span>
    </div>
  );
  const rowEl = (c: (typeof rows)[number], i: number) => {
    const l = light(c.days, 20, 30);
    const lastNo = lastDoneId(cfg, c.steps_done);
    const stepLabel = isFinished(cfg, c.steps_done) ? t('completedStatus') : lastNo <= 0 ? t('notStarted') : stepName(lastNo);
    const dept = depts[lastNo > 0 ? stepDept(depts, lastNo - 1) : 0] ?? depts[0];
    return (
                <button key={c.id} type="button" onClick={() => router.push(`/challan/${c.id}`)}
                  className="grid w-full grid-cols-[24px_minmax(0,1fr)_46px] items-center gap-x-3 gap-y-1 border-t border-border px-2 py-2 text-left text-[length:var(--tx-fs-13,13px)] hover:bg-muted/40 md:grid-cols-[24px_minmax(150px,1.3fr)_minmax(110px,1fr)_minmax(130px,1fr)_minmax(100px,2fr)_50px]">
                  <Rank n={i + 1} />
                  <span className="truncate font-semibold">{c.challan_no}</span>
                  <span className="col-start-2 row-start-2 truncate md:col-start-auto md:row-start-auto">{c.party}</span>
                  <span className="col-start-2 row-start-3 md:col-start-auto md:row-start-auto"><span className="inline-block rounded-full px-2 py-px text-[10.5px] font-semibold" style={{ background: soft(dept.key) }}>{stepLabel}</span></span>
                  <span className="col-span-2 col-start-2 row-start-4 md:col-span-1 md:col-start-auto md:row-start-auto"><Bar pct={(c.days / m) * 100} fill={FILL[l]} h={6} /></span>
                  <span className="num col-start-3 row-start-1 text-right md:col-start-auto md:row-start-auto"><b className="text-[15px]" style={{ color: TXT[l] }}>{c.days}</b></span>
                </button>
    );
  };
  return (
    <div className="flex flex-col">
      {header}
      <TopList rows={rows.slice(0, TOP_N).map(rowEl)} />
      <SeeAll shown={TOP_N} total={rows.length} onClick={() => setAll(true)} />
      <InfoDialog open={all} onClose={() => setAll(false)} title={t('dbSlowT')} wide>{header}{rows.map(rowEl)}</InfoDialog>
    </div>
  );
}

/**
 * Anything that would fold open inside the page opens here instead, so the page never jumps up and down.
 * (Same pop-up style as "See all".)
 */
function InfoDialog({ open, onClose, title, wide, children }: { open: boolean; onClose: () => void; title: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className={cn('flex max-h-[88vh] flex-col gap-2 overflow-hidden p-4', wide ? 'sm:max-w-5xl' : 'sm:max-w-xl')}>
        <DialogHeader className="space-y-0.5">
          <DialogTitle className="text-base">{title}</DialogTitle>
          <DialogDescription className="sr-only">{title}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-1">{children}</div>
      </DialogContent>
    </Dialog>
  );
}

/* ================= 5 main steps ================= */
function deptAvg(d: Dash, i: number, depts: Dept[]) { return depts[i].steps.reduce((a, s) => a + (d.steps[s]?.avg ?? 0), 0); }
function deptTop(d: Dash, i: number, depts: Dept[]) {
  const tot = new Map<string, { challan_no: string; party: string; days: number }>();
  depts[i].steps.forEach((s) => (d.steps[s]?.top ?? []).forEach((x) => {
    const cur = tot.get(x.challan_no);
    tot.set(x.challan_no, { ...x, days: Math.round(((cur?.days ?? 0) + x.days) * 10) / 10 });
  }));
  return Array.from(tot.values()).sort((a, b) => b.days - a.days);
}
function DeptBoard() {
  const { t } = useApp();
  const depts = useDepts();
  const { pick, setPick } = useDash();
  const [allTop, setAllTop] = useState(false);
  return (
    <Box id="steps" title={t('dbStepT')} help={t('dbStepH')}>
      {(d) => {
        const avgs = depts.map((_, i) => deptAvg(d, i, depts));
        const total = avgs.reduce((a, b) => a + b, 0) || 1, mx = Math.max(...avgs);
        const RANK = { good: 0, mid: 1, bad: 2 } as const;
        // A group whose steps are all hidden has no card.
        const order = depts.map((_, i) => i).filter((i) => depts[i].steps.length > 0).sort((x, y) => RANK[light(avgs[x], 4, 8)] - RANK[light(avgs[y], 4, 8)] || x - y);
        const sel = pick.dept;
        const topAll = sel === null ? [] : deptTop(d, sel, depts);
        const top = topAll.slice(0, TOP_N);
        const topRow = (x: (typeof topAll)[number], i: number) => {
          const tl = light(x.days, 6, 12);
          return (
            <div key={x.challan_no} className="grid grid-cols-[18px_minmax(0,1.4fr)_minmax(0,2fr)_64px] items-center gap-2.5 py-1 text-[12.5px] max-md:grid-cols-[18px_minmax(0,1fr)_60px]">
              <Rank n={i + 1} />
              <span className="truncate"><b>{x.challan_no}</b> <span className="text-muted-foreground">· {x.party}</span></span>
              <span className="max-md:hidden"><Bar pct={(x.days / (topAll[0].days || 1)) * 100} fill={FILL[tl]} /></span>
              <span className="num text-right font-bold" style={{ color: TXT[tl] }}>{x.days} {t('dbDays')}</span>
            </div>
          );
        };
        return (
          <>
            <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-5">
              {order.map((i) => {
                const dep = depts[i], a = avgs[i], l = light(a, 4, 8), share = Math.round((a / total) * 100), on = sel === i;
                return (
                  <button key={dep.stage} type="button" onClick={() => setPick({ dept: on ? null : i })}
                    className={cn('tx-card flex min-w-0 flex-col items-stretch gap-1.5 rounded-[16px] p-3 text-left transition hover:brightness-110', on ? 'shadow-[inset_0_0_0_1.5px_var(--foreground)]' : 't-shadow-sm')}>
                    <span className="flex items-center gap-1.5 text-[length:var(--tx-fs-13,13px)]">
                      <i className="h-2 w-2 shrink-0 rounded-full" style={{ background: color(dep.key), boxShadow: `0 0 8px ${color(dep.key)}` }} />
                      <b className="truncate">{dep.name}</b>
                      <span className="ml-auto text-[length:var(--tx-fs-11,11px)] text-muted-foreground">{dep.steps.length === 1 ? t('dbStepOne') : fill(t('dbStepsN'), { n: dep.steps.length })}</span>
                    </span>
                    <span className="text-xs text-muted-foreground"><b className="num mr-0.5 text-2xl tracking-tight text-foreground">{a.toFixed(1)}</b> {t('dbDays')}</span>
                    <Bar pct={share} fill={soft(dep.key)} />
                    <span className="text-[11.5px] text-muted-foreground">{fill(t('dbShareOf'), { p: share })}</span>
                    {a === mx && a > 0 ? <Tag tone="bad">{t('dbSlowest')}</Tag> : <Tag tone={l}>{t(l === 'good' ? 'dbGood' : l === 'mid' ? 'dbWatch' : 'dbLate')}</Tag>}
                  </button>
                );
              })}
            </div>
            {sel !== null && (
              <div className="mt-2.5 rounded-xl bg-muted/50 px-3 py-2.5">
                <p className="mb-1.5 text-xs text-muted-foreground">{t('dbTop5of')} <b className="text-foreground">{depts[sel].name}</b></p>
                {top.length === 0 ? <p className="text-xs text-muted-foreground">{t('dbNoSteps')}</p> : <TopList rows={top.map(topRow)} />}
                {topAll.length > top.length && (
                  <div className="mt-1.5 flex justify-end">
                    <button type="button" onClick={() => setAllTop(true)} className="rounded-full border border-border bg-muted/50 px-3 py-1 text-xs font-semibold text-foreground transition hover:bg-muted active:scale-[0.97]">{fill(t('dbSeeAll'), { n: topAll.length })}</button>
                  </div>
                )}
                <InfoDialog open={allTop} onClose={() => setAllTop(false)} title={sel === null ? '' : depts[sel].name}>{topAll.map(topRow)}</InfoDialog>
              </div>
            )}
          </>
        );
      }}
    </Box>
  );
}

/* ================= What to do first ================= */
function Notes({ onOpenRefinish }: { onOpenRefinish?: () => void }) {
  const { t, stepName } = useApp();
  const depts = useDepts();
  const { setPick, common, setGroup } = useDash();
  const { data: d } = useData(common);
  const [all, setAll] = useState(false);
  if (!d || d.parties.length === 0) return null;
  const hasMoney = d.hasMoney;
  const avgsRaw = d.steps.map((s) => s.avg ?? 0), si = avgsRaw.indexOf(Math.max(...avgsRaw));
  /* A note that points at a box opens its group and scrolls to the box. */
  const jump = (box: string) => window.setTimeout(() => document.getElementById(`dash-${box}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
  type Note = { tone: Light; title: string; text: string; go?: () => void };
  const L: Note[] = [];
  if (avgsRaw[si] > 0) {
    const name = stepName(si + 1);
    L.push({ tone: 'bad', title: fill(t('dbI1t'), { step: name }), text: fill(t('dbI1'), { step: name, d: avgsRaw[si] }), go: () => { setPick({ dept: stepDept(depts, si) }); jump('steps'); } });
  }
  if (hasMoney) {
    const priced = d.parties.filter((p) => p.money !== null && p.ratedPieces > 0);
    const totP = priced.reduce((a, p) => a + p.ratedPieces, 0), totM = priced.reduce((a, p) => a + (p.money ?? 0), 0), avg = totP ? totM / totP : 0;
    const byRate = [...priced].sort((a, b) => unit(b) - unit(a));
    if (byRate.length > 1 && avg > 0) {
      const b = byRate[0], w = byRate[byRate.length - 1];
      L.push({ tone: 'good', title: fill(t('dbI2t'), { party: b.name }), text: fill(t('dbI2'), { party: b.name, n: num(b.pieces), rate: inr(unit(b)), x: (unit(b) / avg).toFixed(1) }), go: () => { setGroup('pd', true); setPick({ party: b.id }); jump('party'); } });
      // The note says "less than half the average", so it shows only when that is true.
      if (unit(w) < avg / 2) L.push({ tone: 'mid', title: fill(t('dbI6t'), { party: w.name }), text: fill(t('dbI6'), { party: w.name, rate: inr(unit(w)) }), go: () => { setGroup('pd', true); setPick({ party: w.id }); jump('party'); } });
    }
    const dz = d.designs.filter((x) => x.money !== null && x.avgDays !== null && x.ratedPieces > 0);
    const avgR = dz.reduce((a, x) => a + (x.money ?? 0), 0) / Math.max(1, dz.reduce((a, x) => a + x.ratedPieces, 0));
    const avgD = dz.reduce((a, x) => a + (x.avgDays ?? 0), 0) / Math.max(1, dz.length);
    const best = dz.filter((x) => unit(x) >= avgR && (x.avgDays ?? 0) <= avgD).sort((a, b) => unit(b) - unit(a))[0];
    if (best) L.push({ tone: 'good', title: fill(t('dbI4t'), { design: best.design_no }), text: fill(t('dbI4'), { design: best.design_no, rate: inr(unit(best)), d: best.avgDays ?? 0 }), go: () => { setGroup('pd', true); setPick({ design: best.id }); jump('design'); } });
  }
  const top = d.designs[0];
  if (top && top.avgDays !== null) L.push({ tone: 'bad', title: fill(t('dbI3t'), { design: top.design_no }), text: fill(t('dbI3'), { design: top.design_no, n: num(top.pieces), d: top.avgDays }), go: () => { setGroup('pd', true); setPick({ design: top.id }); jump('design'); } });
  if (d.refinishPct > 0) L.push({ tone: 'mid', title: t('dbI5t'), text: fill(t('dbI5'), { p: Math.round(d.refinishPct * 10) / 10 }), go: onOpenRefinish });
  if (L.length === 0) return null;
  const shown = L.slice(0, 3);
  const noteRow = (n: Note, close?: boolean) => (
    <button key={n.title} type="button" onClick={() => { n.go?.(); if (close) setAll(false); }} disabled={!n.go}
      className="grid w-full grid-cols-[8px_minmax(0,1fr)] items-start gap-2 border-t border-border px-2 py-2 text-left first:border-t-0 enabled:hover:bg-muted/40">
      <span className="mt-1 h-2 w-2 rounded-full border" style={{ background: FILL[n.tone], borderColor: TXT[n.tone] }} />
      <span><b className="block text-[12.5px]">{n.title}</b><span className="text-xs leading-snug text-muted-foreground">{n.text}</span></span>
    </button>
  );
  return (
    <Box id="notes" noDates title={t('dbNotesT')} help={t('dbNotesH')}>
      {() => (
        <div className="flex flex-col">
          {shown.map((n) => noteRow(n))}
          {L.length > 3 && (
            <button type="button" onClick={() => setAll(true)} className="mt-2 self-end rounded-full border border-border bg-muted/50 px-3 py-1 text-xs font-semibold text-foreground transition hover:bg-muted active:scale-[0.97]">
              {fill(t('dbMoreN'), { n: L.length - 3 })}
            </button>
          )}
          <InfoDialog open={all} onClose={() => setAll(false)} title={t('dbNotesT')}>{L.map((n) => noteRow(n, true))}</InfoDialog>
        </div>
      )}
    </Box>
  );
}

/* ================= party and design boards ================= */
const Chips = <K extends string>({ value, onChange, opts }: { value: K; onChange: (k: K) => void; opts: [K, WorkKey][] }) => {
  const { t } = useApp();
  return (
    <div className="mb-2 flex flex-wrap gap-1.5">
      {opts.map(([k, label]) => (
        <button key={k} type="button" onClick={() => onChange(k)} className={cn('rounded-full border px-2.5 py-0.5 text-[11.5px]', value === k ? 'border-foreground bg-foreground font-semibold text-background' : 'border-border text-muted-foreground hover:bg-muted/50')}>{t(label)}</button>
      ))}
    </div>
  );
};
/** Only the first few rows show on the dashboard; "See all" opens the whole list in a pop-up with a search box. */
/** A list shows its first 5 rows; rows 6 to 10 are reached by scrolling inside the box; the rest are behind "See all" (a pop-up with every row). */
const TOP_N = 10;
const TOP_VISIBLE = 5;
function TopList({ rows }: { rows: React.ReactNode[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [h, setH] = useState<number | undefined>();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const kids = el.children;
      if (kids.length <= TOP_VISIBLE) { setH(undefined); return; }
      const first = kids[0] as HTMLElement, fifth = kids[TOP_VISIBLE - 1] as HTMLElement;
      setH(fifth.offsetTop + fifth.offsetHeight - first.offsetTop);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [rows.length]);
  // The negative margin and padding let rows that stick out a little (their hover wash) stay inside the scrolling box.
  return <div ref={ref} className="relative -mx-2 overscroll-contain px-2" style={h ? { maxHeight: h, overflowY: 'auto' } : undefined}>{rows}</div>;
}
function AllDialog({ name, open, onClose, title, count, searchLabel, children }: {
  /** The list's own name, under which its search is remembered. */
  name: string; open: boolean; onClose: () => void; title: string; count: number; searchLabel: string;
  children: (q: string) => React.ReactNode;
}) {
  const [q, setQ] = useSavedSearch(name);
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="flex max-h-[85vh] flex-col gap-2 p-4 sm:max-w-xl">
        <DialogHeader className="space-y-0.5">
          <DialogTitle className="text-base">{title} <span className="text-sm font-normal text-muted-foreground">({count})</span></DialogTitle>
          <DialogDescription className="sr-only">{title}</DialogDescription>
        </DialogHeader>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={searchLabel} className="h-9 text-sm" />
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2">{children(q.trim().toLowerCase())}</div>
      </DialogContent>
    </Dialog>
  );
}
const SeeAll = ({ shown, total, onClick }: { shown: number; total: number; onClick: () => void }) => {
  const { t } = useApp();
  if (total <= shown) return null;
  return (
    <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-border pt-2 text-[11.5px] text-muted-foreground">
      <span>{fill(t('dbTopOf'), { a: shown, b: total })}</span>
      <button type="button" onClick={onClick} className="rounded-full border border-border px-3 py-1 font-semibold text-foreground hover:bg-muted/50">{fill(t('dbSeeAll'), { n: total })}</button>
    </div>
  );
};

type PartyRow = Dash['parties'][number];
/** The tag for each client rank, in rank order. */
const PAY_LABEL: WorkKey[] = ['dbPayWell', 'dbPayAvg', 'dbPayLess', 'dbNoRate'];
function PartyInner({ d }: { d: Dash }) {
  const { t } = useApp();
  const { pick, setPick } = useDash();
  const [sort, setSort] = useState<'status' | 'money' | 'per' | 'pcs'>('status');
  const [all, setAll] = useState(false);
  if (d.parties.length === 0) return <EmptyState title={t('dbEmpty')} />;
  const money = d.hasMoney;
  const totP = d.parties.reduce((a, p) => a + p.ratedPieces, 0), totM = d.parties.reduce((a, p) => a + (p.money ?? 0), 0);
  const avg = totP ? totM / totP : 0;
  const rate = (p: PartyRow) => (money ? unit(p) : 0);
  /** Best payer first: 0 pays well, 1 average, 2 pays less, 3 no rate to judge by. */
  const rank = (p: PartyRow) => {
    if (!money) return 1;
    if (!hasRate(p)) return 3;
    if (rate(p) >= avg * 1.15) return 0;
    return rate(p) < avg * 0.7 ? 2 : 1;
  };
  const key = { status: (p: PartyRow) => -rank(p) * 1e12 + (p.money ?? p.pieces), money: (p: PartyRow) => p.money ?? p.pieces, per: rate, pcs: (p: PartyRow) => p.pieces }[sort];
  const rows = [...d.parties].sort((a, b) => key(b) - key(a));
  const mx = Math.max(...rows.map((p) => (money ? p.money ?? 0 : p.pieces)), 1);
  const sel = d.parties.find((p) => p.id === pick.party) ?? rows[0];
  const opts: [typeof sort, WorkKey][] = money ? [['status', 'dbSortStatus'], ['money', 'dbSortMoney'], ['per', 'dbSortPer'], ['pcs', 'dbSortPcs']] : [['pcs', 'dbSortPcs']];
  const row = (p: PartyRow, close?: boolean) => {
    const r = rate(p), tone: Light | 'grey' = !money ? 'grey' : rank(p) === 0 ? 'good' : rank(p) === 2 ? 'bad' : 'grey';
    return (
      <button key={p.id} type="button" onClick={() => { setPick({ party: p.id }); if (close) setAll(false); }}
        className={cn('-mx-2 grid w-[calc(100%+1rem)] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 rounded-[10px] border-t border-border px-2 py-2 text-left first:border-t-0 hover:bg-muted/40', sel.id === p.id && 'bg-muted/60')}>
        <b className="truncate text-[13.5px]">{p.name}</b>
        <b className="num text-sm">{!money ? `${num(p.pieces)} ${t('dbPcs')}` : hasRate(p) ? inr(p.money ?? 0) : '—'}</b>
        <span className="col-span-2"><Bar pct={((money ? p.money ?? 0 : p.pieces) / mx) * 100} fill={soft('raw_receive')} /></span>
        <span className="col-span-2 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted-foreground">
          {money && <Tag tone={tone}>{t(PAY_LABEL[rank(p)])}</Tag>}
          {money && hasRate(p) && <span><b className="num text-foreground">{inr(r)}</b> {t('dbPerPiece')}</span>}
          <span><b className="num text-foreground">{num(p.pieces)}</b> {t('dbPcs')}</span>
          {money && isPartlyRated(p) && <span>{fill(t('dbRatedOf'), { a: num(p.ratedPieces), b: num(p.pieces) })}</span>}
        </span>
      </button>
    );
  };
  return (
    <>
      <Chips value={money ? sort : 'pcs'} onChange={setSort} opts={opts} />
      <TopList rows={rows.slice(0, TOP_N).map((p) => row(p))} />
      <SeeAll shown={TOP_N} total={rows.length} onClick={() => setAll(true)} />
      <AllDialog name="db_parties" open={all} onClose={() => setAll(false)} title={t('dbPartyT')} count={rows.length} searchLabel={t('dbSearchParty')}>
        {(q) => {
          const list = rows.filter((p) => p.name.toLowerCase().includes(q));
          return list.length ? list.map((p) => row(p, true)) : <p className="py-6 text-center text-xs text-muted-foreground">{t('noMatch')}</p>;
        }}
      </AllDialog>
    </>
  );
}
function designStats(d: Dash) {
  const priced = d.designs.filter((x) => x.money !== null && x.ratedPieces > 0);
  const rate = priced.reduce((a, x) => a + (x.money ?? 0), 0) / Math.max(1, priced.reduce((a, x) => a + x.ratedPieces, 0));
  const withDays = d.designs.filter((x) => x.avgDays !== null);
  const days = withDays.reduce((a, x) => a + (x.avgDays ?? 0), 0) / Math.max(1, withDays.length);
  return { rate, days };
}
function quad(x: Dash['designs'][number], s: { rate: number; days: number }, money: boolean): { tone: Light | 'grey'; label: WorkKey } {
  if (money && !hasRate(x)) return { tone: 'grey', label: 'dbNoRate' };
  const rich = money ? unit(x) >= s.rate : true, fast = (x.avgDays ?? s.days) <= s.days;
  return rich && fast ? { tone: 'good', label: 'dbBestQ' } : rich ? { tone: 'mid', label: 'dbPayQ' } : fast ? { tone: 'grey', label: 'dbFastQ' } : { tone: 'bad', label: 'dbWorstQ' };
}
type DesignRow = Dash['designs'][number];
function DesignInner({ d }: { d: Dash }) {
  const { t } = useApp();
  const { pick, setPick } = useDash();
  const [sort, setSort] = useState<'status' | 'pcs' | 'per' | 'slow'>('pcs');
  const [all, setAll] = useState(false);
  if (d.designs.length === 0) return <EmptyState title={t('dbEmpty')} />;
  const money = d.hasMoney, s = designStats(d);
  const per = (x: DesignRow) => (money ? unit(x) : 0);
  // A design with no rate cannot be judged, so it comes after the judged ones.
  const qr = (x: DesignRow) => (money && !hasRate(x) ? 4 : { good: 0, mid: 1, grey: 2, bad: 3 }[quad(x, s, money).tone]);
  const key = { status: (x: DesignRow) => -qr(x) * 1e12 + x.pieces, pcs: (x: DesignRow) => x.pieces, per, slow: (x: DesignRow) => x.avgDays ?? 0 }[sort];
  const rows = [...d.designs].sort((a, b) => key(b) - key(a));
  const mx = Math.max(...rows.map((x) => x.pieces), 1);
  const sel = d.designs.find((x) => x.id === pick.design) ?? rows[0];
  const totalPieces = d.designs.reduce((total, design) => total + design.pieces, 0);
  const opts: [typeof sort, WorkKey][] = money ? [['status', 'dbSortStatus'], ['pcs', 'dbSortPcs'], ['per', 'dbSortPer'], ['slow', 'dbSortSlow']] : [['pcs', 'dbSortPcs'], ['slow', 'dbSortSlow']];
  const row = (x: DesignRow, close?: boolean) => {
    const q = quad(x, s, money), l = light(x.avgDays ?? 0, 20, 30);
    return (
      <button key={x.id} type="button" onClick={() => { setPick({ design: x.id }); if (close) setAll(false); }}
        className={cn('-mx-2 grid w-[calc(100%+1rem)] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 rounded-[10px] border-t border-border px-2 py-2 text-left first:border-t-0 hover:bg-muted/40', sel.id === x.id && 'bg-muted/60')}>
        <b className="truncate text-[13.5px]">{x.design_no}</b>
        <span className="num text-right text-sm">
          <b>{num(x.pieces)} {t('dbPcs')}</b>
          {money && hasRate(x) && <span className="ml-2 text-muted-foreground">{inr(x.money ?? 0)}</span>}
        </span>
        <span className="col-span-2"><Bar pct={(x.pieces / mx) * 100} fill={soft('stitch')} /></span>
        <span className="col-span-2 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted-foreground">
          <Tag tone={q.tone}>{t(q.label)}</Tag>
          {money && hasRate(x) && <span><b className="num text-foreground">{inr(per(x))}</b> {t('dbPerPiece')}</span>}
          {money && isPartlyRated(x) && <span>{fill(t('dbRatedOf'), { a: num(x.ratedPieces), b: num(x.pieces) })}</span>}
          {x.avgDays !== null && <span><b className="num" style={{ color: TXT[l] }}>{x.avgDays}</b> {t('dbAvgDays2')}</span>}
        </span>
      </button>
    );
  };
  return (
    <>
      <Chips value={money || sort === 'pcs' || sort === 'slow' ? sort : 'pcs'} onChange={setSort} opts={opts} />
      <p className="mb-1 text-xs text-muted-foreground">{t('stageTotal')}: <b className="num text-foreground">{num(totalPieces)}</b> {t('dbPcs')}</p>
      <TopList rows={rows.slice(0, TOP_N).map((x) => row(x))} />
      <SeeAll shown={TOP_N} total={rows.length} onClick={() => setAll(true)} />
      <AllDialog name="db_designs" open={all} onClose={() => setAll(false)} title={t('dbDesignT')} count={rows.length} searchLabel={t('dbSearchDesign')}>
        {(q) => {
          const list = rows.filter((x) => x.design_no.toLowerCase().includes(q));
          return list.length ? list.map((x) => row(x, true)) : <p className="py-6 text-center text-xs text-muted-foreground">{t('noMatch')}</p>;
        }}
      </AllDialog>
    </>
  );
}

/* ================= refinish and from refinish ================= */
/** Refinish is rose; "from refinish" (it came back a second time) is the same colour, darker. */
const RF = color('refinish'), RF_SOFT = soft('refinish'), RF_DARK = `color-mix(in oklch, ${color('refinish')} 70%, transparent)`;
type RfRow = { id: string; name: string; rf: number; from: number; pieces: number };
const backOf = (r: RfRow) => r.rf + r.from;
const pctOf = (r: RfRow) => (r.pieces ? (backOf(r) / r.pieces) * 100 : 0);

/** One short line per party or design: name, a two-shade bar (refinish, from refinish), pieces and the share of its own pieces. */
function RfList({ name, rows, searchLabel, title }: { name: string; rows: RfRow[]; searchLabel: string; title: string }) {
  const { t } = useApp();
  const [all, setAll] = useState(false);
  const list = rows.filter((r) => backOf(r) > 0).sort((a, b) => backOf(b) - backOf(a));
  if (list.length === 0) return <p className="py-4 text-center text-xs text-muted-foreground">—</p>;
  const mx = backOf(list[0]) || 1;
  const row = (r: RfRow) => {
    const pct = pctOf(r), l = light(pct, 3, 8);
    return (
      <div key={r.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_auto] items-center gap-2.5 border-t border-border py-1.5 text-[12.5px] first:border-t-0">
        <span className="truncate font-semibold">{r.name}</span>
        <span className="flex h-2 w-full overflow-hidden rounded-full bg-muted/70">
          <i className="block h-full" style={{ width: `${(r.rf / mx) * 100}%`, background: RF_SOFT }} />
          <i className="block h-full" style={{ width: `${(r.from / mx) * 100}%`, background: RF_DARK }} />
        </span>
        <span className="num whitespace-nowrap text-right"><b>{num(backOf(r))}</b> <b className="text-[length:var(--tx-fs-11,11px)]" style={{ color: TXT[l] }}>{Math.round(pct * 10) / 10}%</b></span>
      </div>
    );
  };
  return (
    <>
      <TopList rows={list.slice(0, TOP_N).map((x) => row(x))} />
      <SeeAll shown={TOP_N} total={list.length} onClick={() => setAll(true)} />
      <AllDialog name={name} open={all} onClose={() => setAll(false)} title={title} count={list.length} searchLabel={searchLabel}>
        {(q) => {
          const f = list.filter((r) => r.name.toLowerCase().includes(q));
          return f.length ? f.map(row) : <p className="py-6 text-center text-xs text-muted-foreground">{t('noMatch')}</p>;
        }}
      </AllDialog>
    </>
  );
}
/** A donut with its short legend beside it. */
function RfDonut({ slices, center, sub }: { slices: { id: string; label: string; value: number; fill: string }[]; center: string; sub: string }) {
  return (
    <div className="grid grid-cols-[minmax(110px,150px)_minmax(0,1fr)] items-center gap-2 max-sm:grid-cols-1 max-sm:justify-items-center">
      <Donut slices={slices} center={center} sub={sub} selected={null} onPick={() => undefined} />
      <div className="flex w-full min-w-0 flex-col">
        {slices.map((x) => (
          <span key={x.id} className="grid grid-cols-[12px_minmax(0,1fr)_auto] items-center gap-2 px-1 py-1 text-xs">
            <i className="h-3 w-3 rounded" style={{ background: x.fill, border: `1px solid ${RF}` }} />
            <span className="truncate">{x.label}</span><b className="num">{num(x.value)}</b>
          </span>
        ))}
      </div>
    </div>
  );
}
function RefinishInner({ d }: { d: Dash }) {
  const { t, lang } = useApp();
  const r = d.refinish;
  if (r.count + r.fromCount === 0) return <EmptyState title={t('dbRfNone')} />;
  const back = r.pieces + r.fromPieces, pct = d.kpis.pieces ? (back / d.kpis.pieces) * 100 : 0, l = light(pct, 3, 8);
  const parties: RfRow[] = d.parties.map((p) => ({ id: p.id, name: p.name, rf: p.refinishPieces, from: p.fromRefinishPieces, pieces: p.pieces }));
  const designs: RfRow[] = d.designs.map((x) => ({ id: x.id, name: x.design_no, rf: x.refinishPieces, from: x.fromRefinishPieces, pieces: x.pieces }));
  const REASON_FILL = [RF_SOFT, soft('machine'), soft('stitch'), soft('value_add'), soft('delivery')];
  return (
    <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2 xl:grid-cols-4">
      <div className="min-w-0">
        <RfDonut
          slices={[{ id: 'rf', label: t('dbRfRefinish'), value: r.pieces, fill: RF_SOFT }, { id: 'from', label: t('dbRfFrom'), value: r.fromPieces, fill: RF_DARK }]}
          center={num(back)} sub={t('dbPcs')}
        />
        <p className="mt-2 text-xs"><b style={{ color: TXT[l] }}>{fill(t('dbRfOfRecv'), { p: Math.round(pct * 10) / 10 })}</b> · {t('dbRfPending')} <b className="num">{num(r.pendingPieces)}</b></p>
      </div>
      <div className="min-w-0"><h3 className="mb-1 text-xs font-bold">{t('dbRfPartyT')}</h3><RfList name="db_refinish_parties" rows={parties} title={t('dbRfPartyT')} searchLabel={t('dbSearchParty')} /></div>
      <div className="min-w-0"><h3 className="mb-1 text-xs font-bold">{t('dbRfDesignT')}</h3><RfList name="db_refinish_designs" rows={designs} title={t('dbRfDesignT')} searchLabel={t('dbSearchDesign')} /></div>
      <div className="min-w-0">
        <h3 className="mb-1 text-xs font-bold">{t('dbRfReasonT')}</h3>
        {r.reasons.length === 0 ? <p className="py-4 text-center text-xs text-muted-foreground">—</p> : (
          <RfDonut slices={r.reasons.slice(0, 4).map((x, i) => ({ id: x.reason, label: translateReason(x.reason, lang), value: x.count, fill: REASON_FILL[i] }))} center={String(r.reasons.reduce((a, x) => a + x.count, 0))} sub={t('dbRfRefinish')} />
        )}
      </div>
    </div>
  );
}

/* ================= best business: pays well AND few come back ================= */
function QualityInner({ d }: { d: Dash }) {
  const { t } = useApp();
  const [kind, setKind] = useState<'party' | 'design'>('party');
  const [all, setAll] = useState(false);
  const money = d.hasMoney;
  type Q = { id: string; name: string; pieces: number; ratedPieces: number; money: number | null; back: number };
  const rows: Q[] = kind === 'party'
    ? d.parties.map((p) => ({ id: p.id, name: p.name, pieces: p.pieces, ratedPieces: p.ratedPieces, money: p.money, back: p.refinishPieces + p.fromRefinishPieces }))
    : d.designs.map((x) => ({ id: x.id, name: x.design_no, pieces: x.pieces, ratedPieces: x.ratedPieces, money: x.money, back: x.refinishPieces + x.fromRefinishPieces }));
  const totP = rows.reduce((a, r) => a + r.pieces, 0), totR = rows.reduce((a, r) => a + r.ratedPieces, 0), totM = rows.reduce((a, r) => a + (r.money ?? 0), 0), totB = rows.reduce((a, r) => a + r.back, 0);
  const avgRate = totR ? totM / totR : 0, avgBack = totP ? (totB / totP) * 100 : 0;
  const rate = (r: Q) => (money ? unit(r) : 0);
  const backPct = (r: Q) => (r.pieces ? (r.back / r.pieces) * 100 : 0);
  const quad = (r: Q): { tone: Light | 'grey'; label: WorkKey; rank: number } => {
    if (money && !hasRate(r)) return { tone: 'grey', label: 'dbNoRate', rank: 4 };
    const rich = money ? rate(r) >= avgRate : true, clean = backPct(r) <= avgBack;
    return rich && clean ? { tone: 'good', label: 'dbQBest', rank: 0 } : rich ? { tone: 'mid', label: 'dbQMid', rank: 1 } : clean ? { tone: 'grey', label: 'dbQLess', rank: 2 } : { tone: 'bad', label: 'dbQWorst', rank: 3 };
  };
  const sorted = [...rows].sort((a, b) => quad(a).rank - quad(b).rank || (money ? rate(b) - rate(a) : 0) || backPct(a) - backPct(b));
  if (sorted.length === 0) return <EmptyState title={t('dbEmpty')} />;
  const row = (r: Q) => {
    const q = quad(r), b = Math.round(backPct(r) * 10) / 10;
    return (
      <div key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 border-t border-border py-2 first:border-t-0">
        <b className="truncate text-[13.5px]">{r.name}</b>
        {money && hasRate(r) && <b className="num text-sm">{inr(rate(r))} <span className="text-xs font-normal text-muted-foreground">{t('dbPerPiece')}</span></b>}
        <span className="col-span-2 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted-foreground">
          <Tag tone={q.tone}>{t(q.label)}</Tag>
          <span><b className="num" style={{ color: TXT[light(backPct(r), 3, 8)] }}>{fill(t('dbQBack'), { p: b })}</b></span>
          <span><b className="num text-foreground">{num(r.pieces)}</b> {t('dbPcs')}</span>
        </span>
      </div>
    );
  };
  /* Right half: money earned by each, as bars. The colour of a bar is the same tag as in the list. */
  const TONE_FILL: Record<Light | 'grey', string> = { good: FILL.good, mid: FILL.mid, bad: FILL.bad, grey: 'color-mix(in oklch, var(--muted-foreground) 55%, var(--card))' };
  const chartRows = [...rows].sort((a, b) => (money ? (b.money ?? 0) - (a.money ?? 0) : b.pieces - a.pieces)).slice(0, 6);
  const cmx = Math.max(...chartRows.map((r) => (money ? r.money ?? 0 : r.pieces)), 1);
  const legend: { tone: Light | 'grey'; label: WorkKey }[] = [{ tone: 'good', label: 'dbQBest' }, { tone: 'mid', label: 'dbQMid' }, { tone: 'grey', label: 'dbQLess' }, { tone: 'bad', label: 'dbQWorst' }];
  return (
    <>
      <Chips value={kind} onChange={setKind} opts={[['party', 'dbQParty'], ['design', 'dbQDesign']]} />
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <div className="min-w-0">
          <TopList rows={sorted.slice(0, TOP_N).map((x) => row(x))} />
          <SeeAll shown={TOP_N} total={sorted.length} onClick={() => setAll(true)} />
        </div>
        <div className="min-w-0">
          <h3 className="text-xs font-bold">{t(money ? 'dbK1' : 'dbPcs')}</h3>
          <p className="mb-2 text-[11.5px] text-muted-foreground">{t('dbQChartH')}</p>
          {chartRows.map((r) => {
            const q = quad(r);
            return (
              <div key={r.id} className="grid grid-cols-[minmax(0,0.9fr)_minmax(0,1.6fr)_auto] items-center gap-2.5 py-1.5 text-[12.5px]">
                <span className="truncate font-semibold">{r.name}</span>
                <Bar pct={((money ? r.money ?? 0 : r.pieces) / cmx) * 100} fill={TONE_FILL[q.tone]} h={14} />
                <b className="num whitespace-nowrap text-right">{!money ? num(r.pieces) : hasRate(r) ? inr(r.money ?? 0) : '—'}</b>
              </div>
            );
          })}
          <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-[length:var(--tx-fs-11,11px)] text-muted-foreground">
            {legend.map((x) => <span key={x.label}><i className="mr-1.5 inline-block h-[9px] w-[9px] rounded-[3px] align-[-1px]" style={{ background: TONE_FILL[x.tone] }} />{t(x.label)}</span>)}
          </div>
        </div>
      </div>
      <AllDialog name={`db_quality_${kind}`} open={all} onClose={() => setAll(false)} title={t('dbQT')} count={sorted.length} searchLabel={t(kind === 'party' ? 'dbSearchParty' : 'dbSearchDesign')}>
        {(q) => {
          const f = sorted.filter((r) => r.name.toLowerCase().includes(q));
          return f.length ? f.map(row) : <p className="py-6 text-center text-xs text-muted-foreground">{t('noMatch')}</p>;
        }}
      </AllDialog>
    </>
  );
}

/* ================= three charts ================= */
function Donut({ slices, center, sub, selected, onPick }: { slices: { id: string; value: number; fill: string }[]; center: string; sub: string; selected: string | null; onPick: (id: string) => void }) {
  const tot = slices.reduce((a, s) => a + s.value, 0) || 1, R = 54, C = 2 * Math.PI * R;
  const starts = slices.map((_, i) => slices.slice(0, i).reduce((a, x) => a + (x.value / tot) * C, 0));
  return (
    <svg viewBox="0 0 160 160" width="100%" className="tx-pop-in" style={{ maxWidth: 190, filter: 'drop-shadow(0 4px 12px color-mix(in oklch, var(--foreground) 10%, transparent))' }} role="img" aria-label={sub}>
      <g transform="rotate(-90 80 80)">
        {slices.map((s, i) => {
          const len = (s.value / tot) * C;
          return (
            <circle key={s.id} cx="80" cy="80" r={R} fill="none" stroke={s.fill} strokeWidth={selected === s.id ? 30 : 24}
              strokeDasharray={`${Math.max(0, len - 1.5).toFixed(2)} ${(C - len + 1.5).toFixed(2)}`} strokeDashoffset={(-starts[i]).toFixed(2)}
              className="cursor-pointer [transition:stroke-width_0.2s_ease]" onClick={() => onPick(s.id)} />
          );
        })}
      </g>
      <text x="80" y="76" textAnchor="middle" style={{ fill: 'var(--muted-foreground)', fontSize: 10 }}>{sub}</text>
      <text x="80" y="94" textAnchor="middle" style={{ fill: 'var(--foreground)', fontSize: 15, fontWeight: 800 }}>{center}</text>
    </svg>
  );
}
const AWAIT_FILL = 'color-mix(in oklch, var(--tx-await) 38%, var(--card))';
const PIE_KEYS: Section[] = ['raw_receive', 'machine', 'stitch', 'value_add', 'delivery'];
function PieBox() {
  const { t } = useApp();
  const { pick, setPick } = useDash();
  return (
    <Box id="pie" title={t('dbPieT')} help={t('dbPieH')}>
      {(d) => {
        if (!d.hasMoney) return <p className="py-6 text-center text-xs text-muted-foreground">{t('dbMoneyHidden')}</p>;
        const top = [...d.parties].sort((a, b) => (b.money ?? 0) - (a.money ?? 0)).slice(0, 5);
        const tot = top.reduce((a, p) => a + (p.money ?? 0), 0);
        if (top.length === 0 || tot === 0) return <EmptyState title={t('dbEmpty')} />;
        return (
          <div className="grid grid-cols-[minmax(120px,190px)_minmax(0,1fr)] items-center gap-3 max-sm:grid-cols-1 max-sm:justify-items-center">
            <Donut slices={top.map((p, i) => ({ id: p.id, value: p.money ?? 0, fill: soft(PIE_KEYS[i]) }))} center={inr(tot)} sub={t('dbK1')} selected={pick.party} onPick={(id) => setPick({ party: id })} />
            <div className="flex w-full min-w-0 flex-col">
              {top.map((p, i) => (
                <button key={p.id} type="button" onClick={() => setPick({ party: p.id })} className={cn('grid grid-cols-[12px_minmax(0,1fr)_auto] items-center gap-2 rounded-[9px] px-2 py-1.5 text-left text-xs hover:bg-muted/50', pick.party === p.id && 'bg-muted/60')}>
                  <i className="h-3 w-3 rounded" style={{ background: soft(PIE_KEYS[i]), border: `1px solid ${color(PIE_KEYS[i])}` }} />
                  <span className="truncate">{p.name}</span><b className="num">{Math.round(((p.money ?? 0) / tot) * 100)}%</b>
                </button>
              ))}
            </div>
          </div>
        );
      }}
    </Box>
  );
}
function FlowBox() {
  const { t } = useApp();
  const depts = useDepts();
  const { pick, setPick } = useDash();
  return (
    <Box id="flow" title={t('dbFlowT')} help={t('dbFlowH')}>
      {(d) => {
        const left = Object.values(d.flow.stuck).reduce((a, b) => a + b, 0);
        if (d.flow.came === 0) return <EmptyState title={t('dbEmpty')} />;
        return (
          <>
            <div className="grid grid-cols-[minmax(120px,190px)_minmax(0,1fr)] items-center gap-3 max-sm:grid-cols-1 max-sm:justify-items-center">
              <Donut slices={[{ id: 'aw', value: d.flow.awaiting, fill: AWAIT_FILL }, ...depts.map((dep, i) => ({ id: String(i), value: d.flow.stuck[dep.stage] ?? 0, fill: soft(dep.key) }))]} center={num(left)} sub={t('dbStillWork')} selected={pick.dept === null ? null : String(pick.dept)} onPick={(id) => { if (id !== 'aw') setPick({ dept: Number(id) }); }} />
              <div className="flex w-full min-w-0 flex-col">
                {(
                  <span className="grid grid-cols-[12px_minmax(0,1fr)_auto] items-center gap-2 px-2 py-1.5 text-xs">
                    <i className="h-3 w-3 rounded" style={{ background: AWAIT_FILL, border: '1px solid var(--tx-await)' }} />
                    <span className="truncate">{t('stageAwaiting')}</span><b className="num">{d.flow.awaiting}</b>
                  </span>
                )}
                {depts.map((dep, i) => (
                  <button key={dep.stage} type="button" onClick={() => setPick({ dept: i })} className={cn('grid grid-cols-[12px_minmax(0,1fr)_auto] items-center gap-2 rounded-[9px] px-2 py-1.5 text-left text-xs hover:bg-muted/50', pick.dept === i && 'bg-muted/60')}>
                    <i className="h-3 w-3 rounded" style={{ background: soft(dep.key), border: `1px solid ${color(dep.key)}` }} />
                    <span className="truncate">{dep.name}</span><b className="num">{d.flow.stuck[dep.stage] ?? 0}</b>
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-2.5 text-xs text-muted-foreground">{fill(t('dbFlowLine'), { a: num(d.flow.came), b: num(d.flow.sent) })}</p>
          </>
        );
      }}
    </Box>
  );
}
function PayInner({ d }: { d: Dash }) {
  const { t } = useApp();
  const { pick, setPick } = useDash();
  const [all, setAll] = useState(false);
  if (!d.hasMoney) return <p className="py-6 text-center text-xs text-muted-foreground">{t('dbMoneyHidden')}</p>;
  const s = designStats(d);
  const rows = d.designs.filter((x) => x.money !== null && x.ratedPieces > 0).sort((a, b) => unit(b) - unit(a));
  if (rows.length === 0) return <EmptyState title={t('dbEmpty')} />;
  const mx = unit(rows[0]) || 1;
  const row = (x: DesignRow, close?: boolean) => {
    const q = quad(x, s, true), l = light(x.avgDays ?? 0, 20, 30), rate = unit(x);
    return (
      <button key={x.id} type="button" onClick={() => { setPick({ design: x.id }); if (close) setAll(false); }} className={cn('-mx-2 grid w-[calc(100%+1rem)] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 rounded-[10px] border-t border-border px-2 py-2 text-left first:border-t-0 hover:bg-muted/40', pick.design === x.id && 'bg-muted/60')}>
        <b className="truncate text-[length:var(--tx-fs-13,13px)]">{x.design_no}</b><b className="num text-sm">{inr(rate)}</b>
        <span className="col-span-2"><Bar pct={(rate / mx) * 100} fill={q.tone === 'grey' ? FILL.mid : FILL[q.tone]} h={8} /></span>
        <span className="col-span-2 flex flex-wrap items-center gap-x-2.5 text-xs text-muted-foreground">
          {x.avgDays !== null && <span>{t('dbFinishIn')} <b className="num" style={{ color: TXT[l] }}>{x.avgDays}</b> {t('dbDays')}</span>}
          <Tag tone={q.tone}>{t(q.label)}</Tag>
        </span>
      </button>
    );
  };
  return (
    <>
      {rows.slice(0, 3).map((x) => row(x))}
      {rows.length > 3 && (
        <div className="mt-1.5 flex justify-end">
          <button type="button" onClick={() => setAll(true)} className="rounded-full border border-border bg-muted/50 px-3 py-1 text-xs font-semibold text-foreground transition hover:bg-muted active:scale-[0.97]">{fill(t('dbMoreN'), { n: rows.length - 3 })}</button>
        </div>
      )}
      <p className="mt-1.5 text-[11.5px] text-muted-foreground">{t('dbPerOne')}</p>
      <InfoDialog open={all} onClose={() => setAll(false)} title={t('dbPayT')}>{rows.map((x) => row(x, true))}</InfoDialog>
    </>
  );
}
function PayBox() {
  const { t } = useApp();
  return <Box id="pay" title={t('dbPayT')} help={t('dbPayH')}>{(d) => <PayInner d={d} />}</Box>;
}

/* ================= how long does the work take ================= */
const NUM: Record<Light, string> = { good: 'var(--tx-good)', mid: 'var(--tx-mid)', bad: 'var(--tx-mid)' };
function TimeInner({ d }: { d: Dash }) {
  const { t, steps: cfg, stepName } = useApp();
  const depts = useDepts();
  // Steps in the flow's order (0-based step IDs). The pair always runs forward along that list.
  const flow = flowOf(cfg).map((id) => id - 1);
  const [fPick, setF] = useState(3), [toPick, setTo] = useState(7);
  const fp = flow.includes(fPick) && flow.indexOf(fPick) < flow.length - 1 ? flow.indexOf(fPick) : 0;
  const tp = flow.includes(toPick) && flow.indexOf(toPick) > fp ? flow.indexOf(toPick) : Math.min(fp + 1, flow.length - 1);
  const f = flow[fp], to2 = flow[tp];
  const names = (i: number) => stepName(i + 1);
  const seg = flow.slice(fp + 1, tp + 1);
  const days = (i: number) => d.steps[i]?.avg ?? 0;
  const sum = seg.reduce((a, i) => a + days(i), 0);
  if (d.steps.every((s) => s.avg === null)) return <EmptyState title={t('dbNoSteps')} />;
  const aim = seg.length * 3, l: Light = sum <= aim ? 'good' : sum <= aim * 1.3 ? 'mid' : 'bad';
  const slow = [...seg].sort((a, b) => days(b) - days(a))[0];
  const max = Math.max(...seg.map(days), 0.1);
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,320px)_minmax(0,1fr)] md:gap-6">
      {/* Left: pick the stretch, see the answer */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-1.5">
          {([['dbStretch1', 3, 7], ['dbStretch2', 0, 9]] as [WorkKey, number, number][]).map(([k, a0, b0]) => {
            const a = flow.includes(a0) ? a0 : flow[0], b = flow.includes(b0) ? b0 : flow[flow.length - 1];
            return (
            <button key={k} type="button" onClick={() => { setF(a); setTo(b); }} className={cn('rounded-full border px-3 py-1 text-xs', f === a && to2 === b ? 'border-foreground bg-foreground font-semibold text-background' : 'border-border text-muted-foreground hover:bg-muted/50')}>{t(k)}</button>
            );
          })}
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
          <div className="flex min-w-0 flex-col gap-0.5 text-[11.5px] text-muted-foreground">{t('dbFrom')}
            <Select value={String(f)} onValueChange={(x) => { const v = Number(x); setF(v); if (flow.indexOf(toPick) <= flow.indexOf(v)) setTo(flow[flow.indexOf(v) + 1]); }}>
              <SelectTrigger className="!h-9 w-full text-[length:var(--tx-fs-13,13px)]" aria-label={t('dbFrom')}><SelectValue /></SelectTrigger>
              <SelectContent>{flow.slice(0, -1).map((i, k) => <SelectItem key={i} value={String(i)}>{k + 1}. {names(i)}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <span className="pb-2 text-muted-foreground">→</span>
          <div className="flex min-w-0 flex-col gap-0.5 text-[11.5px] text-muted-foreground">{t('dbTo')}
            <Select value={String(to2)} onValueChange={(x) => setTo(Number(x))}>
              <SelectTrigger className="!h-9 w-full text-[length:var(--tx-fs-13,13px)]" aria-label={t('dbTo')}><SelectValue /></SelectTrigger>
              <SelectContent>{flow.slice(fp + 1).map((i, k) => <SelectItem key={i} value={String(i)}>{fp + k + 2}. {names(i)}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        <div className="rounded-[14px] p-3.5" style={{ background: `color-mix(in oklch, ${NUM[l]} 12%, var(--card))` }}>
          <div className="flex flex-wrap items-baseline gap-2"><span className="num text-[38px] font-extrabold leading-none tracking-tight" style={{ color: NUM[l] }}>{sum.toFixed(1)}</span><span className="text-sm">{t('dbDays')}</span><Tag tone={l}>{t(l === 'good' ? 'dbResQuick' : l === 'mid' ? 'dbResOk' : 'dbResSlow')}</Tag></div>
          <p className="mt-1.5 text-[12.5px] text-muted-foreground">{fill(t('dbResLine'), { a: names(f), b: names(to2), d: sum.toFixed(1) })}</p>
        </div>
      </div>
      {/* Right: one row per step, bar length = days */}
      <div className="flex min-w-0 flex-col gap-2">
        {seg.map((i) => {
          const dep = depts[stepDept(depts, i)].key, hot = i === slow && days(i) > 0;
          return (
            <div key={i} className="grid grid-cols-[minmax(90px,150px)_1fr_auto] items-center gap-2.5 text-[12.5px]">
              <span className={cn('flex min-w-0 items-center gap-1.5', hot && 'font-bold [color:var(--tx-mid)]')}>
                <i className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: soft(dep) }} />
                <span className="truncate">{names(i)}</span>
              </span>
              <span className="h-3 overflow-hidden rounded-full bg-muted/60">
                <i className="block h-full rounded-full" style={{ width: `${Math.max((days(i) / max) * 100, days(i) > 0 ? 4 : 0)}%`, background: hot ? 'var(--tx-mid-fill)' : soft(dep) }} />
              </span>
              <span className={cn('num w-[64px] text-right', hot && 'font-bold [color:var(--tx-mid)]')}><b>{days(i)}</b> <span className="text-[length:var(--tx-fs-11,11px)] text-muted-foreground">{t('dbDays')}</span></span>
            </div>
          );
        })}
        {slow !== undefined && days(slow) > 0 && <p className="mt-1 text-xs text-muted-foreground"><b className="text-foreground">{t('dbSlowPart')}:</b> {names(slow)} · {days(slow)} {t('dbDays')}</p>}
      </div>
    </div>
  );
}

/** A heading that folds its boxes open and shut inside the page. They start closed, so the page opens short. */
function Group({ id, k, children }: { id: string; k: WorkKey; children: React.ReactNode }) {
  const { t } = useApp();
  const { groups, setGroup } = useDash();
  const open = !!groups[id];
  return (
    <div className="flex flex-col gap-3">
      <button type="button" onClick={() => setGroup(id, !open)} aria-expanded={open}
        className="mt-2 flex items-center justify-between border-b border-border pb-1 text-left text-sm font-bold hover:text-foreground/80">
        {t(k)}<ChevronDown className={cn('h-4 w-4 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open && children}
    </div>
  );
}

/** A plain heading that tells people which group of boxes they are in. */
function Heading({ k }: { k: WorkKey }) {
  const { t } = useApp();
  return <h2 className="mt-2 border-b border-border pb-1 text-sm font-bold">{t(k)}</h2>;
}

/* ================= the tab ================= */
/** Each box's own "last N days", as saved. */
function readBoxDays(saved: unknown): Record<string, number> {
  if (!saved || typeof saved !== 'object') return {};
  return Object.fromEntries(Object.entries(saved).filter((e): e is [string, number] => Number.isInteger(e[1]) && e[1] >= 1 && e[1] <= MAX_DAYS));
}
export function DashboardTab({ reloadKey, onOpenRefinish }: { reloadKey: number; onOpenRefinish?: () => void }) {
  const { t } = useApp();
  const isMobile = useIsMobile();
  // The page date and each box's own days stay as the user left them (refresh, tab switch, sign out).
  const { range: common, preset, setRange } = useSavedRange('dashboard');
  const [boxDays, setBoxDays] = useSaved('dashboard-boxes', readBoxDays);
  const own = useMemo(() => Object.fromEntries(Object.entries(boxDays).map(([id, n]) => [id, rangeOfDays(n)])), [boxDays]);
  const [pick, setPickState] = useState<Ctx['pick']>({ dept: null, party: null, design: null });
  const [groups, setGroups] = useState<Record<string, boolean>>({});
  /* One request per date range: boxes on the same dates share it. A save starts a fresh cache. */
  const cache = useRef<{ key: string; map: Map<string, Promise<Dash>> }>({ key: '', map: new Map() });
  const load = useCallback((r: Range) => {
    const scope = String(reloadKey);
    if (cache.current.key !== scope) cache.current = { key: scope, map: new Map() };
    const map = cache.current.map, k = `${r.start}|${r.end}`;
    let p = map.get(k);
    if (!p) {
      p = apiFetch<Dash>(`/api/dashboard?from=${r.start}&to=${r.end}`);
      map.set(k, p);
      p.catch(() => map.delete(k));
    }
    return p;
  }, [reloadKey]);

  const ctx: Ctx = {
    load, common, own,
    setOwn: (id, days) => { const next = { ...boxDays }; if (days) next[id] = days; else delete next[id]; setBoxDays(next); },
    groups, setGroup: (k, open) => setGroups((g) => ({ ...g, [k]: open })),
    pick, setPick: (p) => setPickState((s) => ({ ...s, ...p })),
  };

  return (
    <DashCtx.Provider value={ctx}>
      <div className="flex flex-col gap-3 pb-10 md:pb-12">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-base font-semibold">{t('dbTitle')}</h1>
            <p className="mt-1 flex gap-3 text-[11.5px] text-muted-foreground">
              {([['good', 'dbGood'], ['mid', 'dbWatch'], ['bad', 'dbLate']] as [Light, WorkKey][]).map(([l, k]) => <span key={l}><i className="mr-1.5 inline-block h-[9px] w-[9px] rounded-full align-[-1px]" style={{ background: FILL[l] }} />{t(k)}</span>)}
            </p>
          </div>
          {/* The page date: choosing one puts every box back on it. */}
          <DateRangePicker
            startDate={common.start} endDate={common.end} preset={preset} align="right" longRanges size={isMobile ? 'sm' : 'default'}
            onApply={(start, end, chosen) => { setRange(start, end, chosen); setBoxDays({}); toast.success(`${t('dbTitle')}: ${start} – ${end}`); }}
          />
        </div>
        <Kpis />
        <Heading k="dbHSpeed" />
        <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          <SlowChallans />
          <Notes onOpenRefinish={onOpenRefinish} />
        </div>
        <DeptBoard />
        <Group id="pd" k="dbHPD">
          <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
            <Box id="party" title={t('dbPartyT')} help={t('dbPartyH')}>{(d) => <PartyInner d={d} />}</Box>
            <Box id="design" title={t('dbDesignT')} help={t('dbDesignH')}>{(d) => <DesignInner d={d} />}</Box>
          </div>
        </Group>
        <Group id="money" k="dbHMoney">
          <Box id="quality" title={t('dbQT')} help={t('dbQH')}>{(d) => <QualityInner d={d} />}</Box>
        </Group>
        <Heading k="dbHBack" />
        <Box id="refinish" title={t('dbRfT')} help={t('dbRfH')}>{(d) => <RefinishInner d={d} />}</Box>
        <Heading k="dbHCharts" />
        <div className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-2 xl:grid-cols-3">
          <PieBox /><FlowBox /><PayBox />
        </div>
        <Box id="time" title={t('dbTimeT')} help={t('dbTimeH')}>{(d) => <TimeInner d={d} />}</Box>
        <Heading k="dbHCategory" />
        <Box id="category" title={t('dbCatT')} help={t('dbCatH')}>{(d) => <CategoryInner rows={d.categories} />}</Box>
      </div>
    </DashCtx.Provider>
  );
}
