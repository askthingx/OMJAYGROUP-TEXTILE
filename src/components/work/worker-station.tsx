'use client';

import { isFinished, lastDoneId, nextStepId, stageSections, stepGroup, stepSection, undoBlockedByRefinish, type StepConfig } from '@/lib/steps';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, Check, Info, Play, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { PermKey } from '@/lib/permissions';
import { sectionDef, sectionMode, type Section, OK_COLOR } from '@/lib/sections';
import { errMsg, apiFetch } from '@/lib/api-client';
import type { Challan } from '@/services/challan.service';
import { useApp } from './provider';
import { DesignPhoto } from './design-photo';
import { ProcessStatus } from './challan-card';
import { HistoryDialog } from './history-dialog';
import { StepDialog } from './step-dialog';
import { jobGroupOfStep } from '@/lib/jobwork';
import { ProcessBar, SECTION_ICON, type Station } from './process-bar';
import { CountTile, EmptyState, ListSkeleton } from './ui-bits';

type Counts = { challans: number; pieces: number };
interface Stats { stages: Record<string, Counts>; lineStages?: Record<string, Counts>; }

const num = (n: number) => n.toLocaleString('en-IN');

/** Does this challan currently sit in `section` for the worker — waiting here, or just finished here? */
function inSection(challan: Challan, section: string, cfg: StepConfig): boolean {
  const done = challan.steps_done;
  const next = nextStepId(cfg, done), last = lastDoneId(cfg, done);
  if (next !== null && stepSection(cfg, next) === section) return true;
  if (done >= 1 && last > 0 && stepSection(cfg, last) === section) return true;
  return false;
}

/**
 * The worker's home, in the warm premium language: a coloured station band, three counts, the one job
 * to do next as a photo-forward card with a big coloured action, a line of what is heading toward them,
 * and a floating 5-step bar. Phone = one job at a time; iPad/PC = queue + chosen job. Step move + PIN
 * reuse the shared flow. Routed here when `home` is a section.
 */
export function WorkerStation({ homeSection, onTint }: { homeSection: Section; onTint?: (color: string | undefined) => void }) {
  const { perms, isAdmin, t, stepName, actionName, steps: cfg, sectionName } = useApp();
  // One station per main step of the flow (its own main steps included) that the user may work at or look at, in the flow's order.
  const sections: Station[] = stageSections(cfg)
    .map((st) => ({ st, mode: sectionMode(perms, isAdmin, st.base as Section) }))
    .filter((x) => x.mode !== 'hidden')
    .map(({ st, mode }) => ({
      key: st.section, stage: st.stage, base: st.base as Section, mode, steps: st.steps,
      name: sectionName(st.section, sectionDef(st.base).labelKey), color: sectionDef(st.base).color,
    }));
  const [pickedKey, setActive] = useState<string>(homeSection);
  // The home main step may be gone (all its steps hidden): fall back to the first station.
  const current = sections.find((x) => x.key === pickedKey) ?? sections[0];
  const active = current?.key ?? pickedKey;
  const def = { color: current?.color ?? sectionDef(homeSection).color, stage: current?.stage ?? 'check', name: current?.name ?? '' };
  const Icon = SECTION_ICON[current?.base ?? homeSection];
  const multi = sections.length > 1;
  const myPos = sections.findIndex((x) => x.key === active);
  const upstream = myPos > 0 ? sections[myPos - 1] : null;

  useEffect(() => {
    onTint?.(def.color);
    return () => onTint?.(undefined);
  }, [onTint, def.color]);

  const [rows, setRows] = useState<Challan[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const reload = () => setVersion((v) => v + 1);

  const [action, setAction] = useState<{ challan: Challan; dir: 'forward' | 'reverse'; stepNo: number } | null>(null);
  const [historyOf, setHistoryOf] = useState<Challan | null>(null);

  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setLoading(true);
    try {
      const list = await apiFetch<{ challans: Challan[] }>(`/api/challans?${new URLSearchParams({ page: '1', pageSize: '500' })}`);
      if (seq !== loadSeq.current) return;
      setRows(list.challans);
    } catch (e) {
      if (seq === loadSeq.current) toast.error(errMsg(e, t('failed')));
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [t]);

  const loadStats = useCallback(async () => {
    try {
      const st = await apiFetch<Stats>(`/api/challans/stats?${new URLSearchParams()}`);
      setStats(st);
    } catch { /* counts are a nicety */ }
  }, []);

  useEffect(() => { void load(); }, [load, version]);
  useEffect(() => { void loadStats(); }, [loadStats, version]);

  const run = async (a: NonNullable<typeof action>, reason: string, jobWorkerId?: string | null) => {
    try {
      await apiFetch(`/api/challans/${a.challan.id}/move`, {
        method: 'POST',
        body: JSON.stringify({ dir: a.dir, expected: a.challan.steps_done, ...(reason ? { reason } : {}), ...(jobWorkerId ? { jobWorkerId } : {}) }),
      });
    } catch (e) {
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
      if (e instanceof Error && /refresh/i.test(e.message)) { setAction(null); toast.error(e.message); return; }
      throw e;
    }
    setAction(null);
  };

  const actionTitle = action
    ? action.dir === 'reverse'
      ? `${t('undo')}: ${stepName(action.stepNo)}`
      : actionName(action.stepNo)
    : '';

  const canAct = useCallback((kind: 'add' | 'reverse', stepNo: number) => isAdmin || perms[`can_${kind}_${stepGroup(cfg, stepNo)}` as PermKey], [isAdmin, perms, cfg]);
  const canDoNext = useCallback((c: Challan) => nextStepId(cfg, c.steps_done) !== null && canAct('add', nextStepId(cfg, c.steps_done) as number), [canAct, cfg]);

  const queue = (multi ? rows.filter((c) => inSection(c, active, cfg)) : rows).slice().sort((a, b) => a.challan_date.localeCompare(b.challan_date));

  // Only the steps the flow shows count; a challan is "ready" when its next step is the first of mine, "in progress" when it is a later one.
  const stepNos = current?.steps ?? [];
  const readyCount = queue.filter((c) => stepNos.length > 0 && nextStepId(cfg, c.steps_done) === stepNos[0]).length;
  const doingCount = queue.filter((c) => { const nx = nextStepId(cfg, c.steps_done); return nx !== null && stepNos.includes(nx) && nx !== stepNos[0]; }).length;
  // "Done" = challans past this main step: every later main step of the flow, and the finished ones.
  const laterStages = [...sections.slice(myPos + 1).map((x) => x.stage), 'delivered'];
  const doneCount = stats?.lineStages ? laterStages.reduce((a, k) => a + (stats.lineStages?.[k]?.challans ?? 0), 0) : 0;

  const upDef = upstream;
  const comingBase = upDef && stats?.lineStages ? stats.lineStages[upDef.stage] : undefined;
  const waiting = stats?.lineStages?.awaiting;
  // Challans not received yet (Awaiting) are heading for the first main step, and then on to the one after it.
  const coming = comingBase && upDef && myPos === 1 && waiting ? { challans: comingBase.challans + waiting.challans, pieces: comingBase.pieces + waiting.pieces } : comingBase;

  const counts: Record<string, number | undefined> = {};
  const src = stats?.lineStages ?? stats?.stages;
  if (src) for (const [k, v] of Object.entries(src)) counts[k] = v.challans;
  // The first main step's worker still sees challans waiting to be received as theirs.
  if (sections[0]) counts[sections[0].stage] = (counts[sections[0].stage] ?? 0) + (counts.awaiting ?? 0);

  const nextToDo = queue.find(canDoNext) ?? queue[0] ?? null;
  const selected = queue.find((c) => c.id === selectedId) ?? nextToDo;

  const openAction = (challan: Challan, dir: 'forward' | 'reverse') =>
    setAction({ challan, dir, stepNo: dir === 'forward' ? nextStepId(cfg, challan.steps_done) ?? 0 : lastDoneId(cfg, challan.steps_done) });

  const jobProps = {
    color: def.color,
    canDoNext,
    onDo: (c: Challan) => openAction(c, 'forward'),
    onUndo: (c: Challan) => openAction(c, 'reverse'),
    onHistory: setHistoryOf,
    canReverse: (c: Challan) => c.steps_done >= 1 && !undoBlockedByRefinish(cfg, c.has_refinish, lastDoneId(cfg, c.steps_done), isAdmin) && canAct('reverse', lastDoneId(cfg, c.steps_done)),
  };

  return (
    <div className="relative flex flex-1 flex-col gap-3 pb-24">
      {/* Coloured station band */}
      <div className="t-shadow flex items-center gap-3 rounded-[20px] px-4 py-3.5 text-white" style={{ backgroundColor: def.color }}>
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[14px] bg-white/20">
          <Icon className="h-6 w-6" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-lg font-bold leading-tight sm:text-xl">{def.name}</p>
          <p className="truncate text-xs text-white/85">{t('myWork')}</p>
        </div>
      </div>

      {/* Ready / doing / done today */}
      <div className="grid grid-cols-3 gap-2">
        <CountTile value={readyCount} label={t('ready')} accent={def.color} />
        <CountTile value={doingCount} label={t('doing')} />
        <CountTile value={doneCount} label={t('doneToday')} />
      </div>

      {loading && rows.length === 0 ? (
        <ListSkeleton rows={2} />
      ) : queue.length === 0 ? (
        <EmptyState title={t('nothingToDo')} />
      ) : (
        <>
          <div className="md:hidden">
            {nextToDo ? <JobCard challan={nextToDo} {...jobProps} /> : <EmptyState title={t('nothingToDo')} />}
          </div>

          <div className="hidden gap-3.5 md:grid md:grid-cols-[300px_1fr] md:items-start">
            <div className="space-y-2">
              {queue.map((c) => {
                const dot = sectionDef(stepGroup(cfg, nextStepId(cfg, c.steps_done) ?? lastDoneId(cfg, c.steps_done) ?? 10)).color;
                const isSel = selected?.id === c.id;
                return (
                  <button
                    key={c.id} type="button" onClick={() => setSelectedId(c.id)}
                    className={cn('flex w-full items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition', isSel ? 't-shadow-sm border-foreground bg-card' : 'bg-card/50 hover:bg-card')}
                  >
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: dot }} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-semibold sm:text-sm">{c.party.name}</span>
                      <span className="block truncate text-[length:var(--tx-fs-11,11px)] text-muted-foreground">{c.challan_no}</span>
                    </span>
                    <span className="num shrink-0 text-xs font-bold tabular-nums text-muted-foreground">{c.total_pieces}</span>
                  </button>
                );
              })}
            </div>
            <div>{selected ? <JobCard challan={selected} large {...jobProps} /> : null}</div>
          </div>
        </>
      )}

      {/* Coming toward this station */}
      {upDef && coming && coming.pieces > 0 && (
        <div className="flex items-center gap-2 rounded-[12px] bg-muted px-3 py-2.5 text-xs text-muted-foreground">
          <ArrowDown className="h-4 w-4 shrink-0" style={{ color: upDef.color }} />
          <span className="truncate"><b className="num text-foreground">{num(coming.pieces)} {t('pieces')}</b> · {upDef.name} · {t('comingToYou')}</span>
        </div>
      )}

      {/* Floating 5-step bar */}
      <div className="mt-auto pb-24 md:sticky md:bottom-4 md:z-10 md:px-1 md:pb-0">
        <ProcessBar sections={sections} active={active} counts={counts} onSelect={(k) => { setActive(k); setSelectedId(null); }} />
      </div>

      <StepDialog
        open={!!action} title={actionTitle} color={def.color} info={action && action.challan.items.length > 1 ? <p className="text-center text-sm font-semibold">{t('allDesigns')}</p> : undefined} icon={action?.dir === 'reverse' ? Undo2 : Play} askReason={action?.dir === 'reverse'} jobGroup={action?.dir === 'forward' ? jobGroupOfStep(cfg, action.stepNo) : null}
        onClose={() => setAction(null)} onSubmit={submitAction}
      />
      <HistoryDialog open={!!historyOf} onClose={() => setHistoryOf(null)} kind="challan" stepNo={null} id={historyOf?.id ?? null} title={historyOf?.challan_no ?? ''} />
    </div>
  );
}


/** The job to do: its design photos, party, pieces, and one big coloured action (plus undo / history). */
function JobCard({ challan, color, large, canDoNext, onDo, onUndo, onHistory, canReverse }: {
  challan: Challan;
  color: string;
  large?: boolean;
  canDoNext: (c: Challan) => boolean | undefined;
  onDo: (c: Challan) => void;
  onUndo: (c: Challan) => void;
  onHistory: (c: Challan) => void;
  canReverse: (c: Challan) => boolean | undefined;
}) {
  const { t, steps: cfg, actionName: actionLabel } = useApp();
  const finished = isFinished(cfg, challan.steps_done);
  const nextNo = nextStepId(cfg, challan.steps_done) ?? 0;
  const doable = canDoNext(challan);

  return (
    <div className="t-shadow-sm space-y-3.5 rounded-[20px] border border-border bg-card p-3.5">
      <div className="flex items-center gap-2.5">
        <div className="flex shrink-0 gap-1.5">
          {challan.items.slice(0, 3).map((i) => (
            <DesignPhoto key={i.design_id} thumbUrl={i.thumbUrl} photoUrl={i.photoUrl} designNo={i.design_no} all={challan.items} className="h-14 w-14 rounded-[14px]" />
          ))}
        </div>
        <span className="flex-1" />
        <div className="text-right">
          <div className="num text-[32px] font-bold leading-[0.9]" style={{ color }}>{challan.total_pieces}</div>
          <div className="text-[length:var(--tx-fs-10,10px)] text-muted-foreground">{t('pieces')}</div>
        </div>
      </div>

      <div>
        <p className="truncate text-sm font-bold leading-tight">{challan.party.name}</p>
        <p className="num truncate text-[length:var(--tx-fs-11,11px)] text-muted-foreground">{challan.challan_no} · {challan.items.length} {t('designs')}</p>
      </div>

      {large && <ProcessStatus challan={challan} />}

      <div className="flex items-center gap-2">
        {doable ? (
          <button
            type="button" onClick={() => onDo(challan)} style={{ backgroundColor: color }}
            className="t-shadow-sm flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-[16px] text-base font-bold text-white transition hover:brightness-95 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/25"
          >
            <Play className="h-5 w-5 shrink-0 fill-current" />
            <span className="truncate">{actionLabel(nextNo)}</span>
          </button>
        ) : finished ? (
          <span
            className="flex h-11 flex-1 items-center justify-center gap-2 rounded-[14px] text-sm font-bold"
            style={{ backgroundColor: `color-mix(in oklch, ${OK_COLOR} 13%, var(--card))`, color: OK_COLOR }}
          >
            <Check className="h-[18px] w-[18px]" strokeWidth={3} /> {t('allDone')}
          </span>
        ) : (
          <span className="flex h-11 flex-1 items-center justify-center rounded-[14px] bg-muted text-center text-sm text-muted-foreground">{actionLabel(nextNo)}</span>
        )}
        {canReverse(challan) && (
          <Button variant="outline" className="h-11 shrink-0 rounded-[13px] px-3 text-destructive" title={t('undo')} onClick={() => onUndo(challan)}>
            <Undo2 className="h-[18px] w-[18px]" />
          </Button>
        )}
        {large && (
          <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 rounded-[13px] text-muted-foreground" title={t('history')} onClick={() => onHistory(challan)}>
            <Info className="h-5 w-5" />
          </Button>
        )}
      </div>
    </div>
  );
}
