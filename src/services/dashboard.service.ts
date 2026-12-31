import 'server-only';
import { categoryStats, type CategoryStat } from '@/lib/category-stats';
import { istToday } from '@/lib/dates';
import { TOTAL_STEPS } from '@/lib/permissions';
import { allStepIds, flowOf, stageRangesFor, stageSections, DEFAULT_STEP_CONFIG } from '@/lib/steps';
import { listChallans } from './challan.service';
import { deliveryDays, listRefinishes } from './refinish.service';

const DAY = 86_400_000;
const day0 = (d: string) => new Date(`${d}T00:00:00+05:30`).getTime();
const r1 = (n: number) => Math.round(n * 10) / 10;

export interface DashboardData {
  /** False for someone who may not see rates: every amount is null and the screen hides money. */
  hasMoney: boolean;
  kpis: {
    money: number | null; pieces: number; deliveredPct: number; avgDays: number | null;
    /** Change against the same number of days just before the range, in percent (null = nothing to compare). */
    moneyChange: number | null; piecesChange: number | null;
  };
  /** The 5 challans that took the most days (received date to delivered, or to today while still open). */
  slowChallans: { id: string; challan_no: string; party: string; days: number; steps_done: number }[];
  /** Average days each of the 10 steps took (null = no record yet), and the 5 slowest challans at that step. */
  steps: { avg: number | null; top: { challan_no: string; party: string; days: number }[] }[];
  /**
   * `ratedPieces` = pieces that have a rate (money per piece is money / ratedPieces, so an unpriced design never drags it down).
   * `refinishPieces` / `fromRefinishPieces` = pieces of that party or design that came back for refinish.
   */
  parties: { id: string; name: string; pieces: number; ratedPieces: number; money: number | null; designs: number; challans: number; refinish: number; fromRefinish: number; refinishPieces: number; fromRefinishPieces: number }[];
  designs: { id: string; design_no: string; pieces: number; ratedPieces: number; money: number | null; avgDays: number | null; challans: number; refinish: number; fromRefinish: number; refinishPieces: number; fromRefinishPieces: number }[];
  /** `awaiting` = pieces on a challan whose first step (Receive) is not done yet; `stuck` = pieces in the five main steps. */
  flow: { came: number; sent: number; awaiting: number; stuck: Record<string, number> };
  refinishPct: number;
  /** Each design category on its own, end to end. */
  categories: CategoryStat[];
  /** Refinish (and from refinish) of the challans in the range. A "from refinish" is one made from an earlier refinish. */
  refinish: {
    count: number; fromCount: number; pieces: number; fromPieces: number; pendingPieces: number;
    /** Average days from raising a refinish to it being delivered, over the delivered ones. */
    avgDays: number | null;
    reasons: { reason: string; count: number }[];
  };
}

/** Every number on the Dashboard tab for one date range. */
export async function readDashboard(from: string, to: string, hasMoney: boolean): Promise<DashboardData> {
  const cfg = DEFAULT_STEP_CONFIG;
  const RANGES = stageRangesFor(cfg), flow = flowOf(cfg), total = flow.length, lastId = flow[total - 1], slots = Math.max(TOTAL_STEPS, ...allStepIds(cfg));
  const challans = await challansIn(from, to);
  // "This Year" runs to 31 December: compare the days so far with the same number of days before, not a whole year.
  const today = istToday();
  const until = to > today && from <= today ? today : to;
  const prevLen = Math.max(1, Math.round((day0(until) - day0(from)) / DAY) + 1);
  const prevTo = new Date(day0(from) - DAY + 5.5 * 3600_000).toISOString().slice(0, 10);
  const prevFrom = new Date(day0(from) - prevLen * DAY + 5.5 * 3600_000).toISOString().slice(0, 10);
  const prev = await challansIn(prevFrom, prevTo);

  const ids = challans.map((c) => c.id);
  const now = Date.now();
  const stepDays: number[][] = Array.from({ length: slots }, () => []);
  const stepTop: Map<string, { challan_no: string; party: string; days: number }>[] = Array.from({ length: slots }, () => new Map());

  const parties = new Map<string, DashboardData['parties'][number] & { designSet: Set<string> }>();
  const designs = new Map<string, DashboardData['designs'][number] & { daySum: number; dayN: number; challanSet: Set<string> }>();
  const slow: DashboardData['slowChallans'] = [];
  let money = 0, pieces = 0, sent = 0, awaiting = 0, deliveredChallans = 0, deliveredDaySum = 0;
  // Pieces still in each main step, by stage key.
  const stages = stageSections(cfg, true);
  const stuck: Record<string, number> = Object.fromEntries(stages.map((st) => [st.stage, 0]));

  for (const c of challans) {
    const pname = c.party.name;
    const start = day0(c.challan_date);
    let challanDone = c.items.length > 0, lastDone = 0;
    const p = parties.get(c.party.id) ?? { id: c.party.id, name: pname, pieces: 0, ratedPieces: 0, money: hasMoney ? 0 : null, designs: 0, challans: 0, refinish: 0, fromRefinish: 0, refinishPieces: 0, fromRefinishPieces: 0, designSet: new Set<string>() };
    parties.set(c.party.id, p);
    p.challans += 1;

    for (const it of c.items) {
      const steps = it.steps_done;
      const dno = it.design_no;
      const amount = it.rate === null || it.rate === undefined ? 0 : it.pieces * Number(it.rate);
      const rated = it.rate === null || it.rate === undefined ? 0 : it.pieces;
      pieces += it.pieces; money += amount; p.pieces += it.pieces; p.ratedPieces += rated;
      if (hasMoney && p.money !== null) p.money += amount;
      p.designSet.add(it.design_id);

      const d = designs.get(it.design_id) ?? { id: it.design_id, design_no: dno, pieces: 0, ratedPieces: 0, money: hasMoney ? 0 : null, avgDays: null, challans: 0, refinish: 0, fromRefinish: 0, refinishPieces: 0, fromRefinishPieces: 0, daySum: 0, dayN: 0, challanSet: new Set<string>() };
      designs.set(it.design_id, d);
      d.pieces += it.pieces; d.ratedPieces += rated; if (hasMoney && d.money !== null) d.money += amount; d.challanSet.add(c.id);

      // Where the pieces are now.
      if (steps >= total) sent += it.pieces;
      else if (steps <= 0 && RANGES.awaiting[0] === 0) awaiting += it.pieces;
      else for (const st of stages) { const [lo, hi] = RANGES[st.stage]; if (steps >= lo && steps <= hi) stuck[st.stage] += it.pieces; }

      // Days each step took for this design: from the step before it (or from the challan date) to the step itself.
      // Starting at the challan date, like "days for one challan", keeps the two numbers on the same clock.
      const at = (s: number) => (it.done_at[s] ? Date.parse(it.done_at[s]) : undefined);
      let prevT = start;
      // The steps this design has finished, in order (step IDs).
      for (const s of flow.slice(0, Math.min(steps, total))) {
        const t = at(s);
        if (t === undefined) continue;                 // a step with no record (an old challan): skip, keep the last time
        const days = Math.max(0, (t - prevT) / DAY);
        stepDays[s - 1].push(days);
        const top = stepTop[s - 1], cur = top.get(c.id);
        if (!cur || days > cur.days) top.set(c.id, { challan_no: c.challan_no, party: pname, days: r1(days) });
        prevT = Math.max(prevT, t);
      }
      if (steps >= total) {
        const end = at(lastId);
        if (end !== undefined) {
          const days = Math.max(0, (end - start) / DAY);
          d.daySum += days; d.dayN += 1;
          lastDone = Math.max(lastDone, end);
        } else challanDone = false;
      } else challanDone = false;
    }

    const end = challanDone && lastDone ? lastDone : now;
    const days = Math.max(0, Math.floor((end - start) / DAY));
    slow.push({ id: c.id, challan_no: c.challan_no, party: pname, days, steps_done: c.steps_done });
    if (challanDone && lastDone) { deliveredChallans += 1; deliveredDaySum += days; }
    p.designs = p.designSet.size;
  }

  const refinish = await addRefinish(ids, parties, designs);
  const categories = categoryStats(
    challans,
    { total, lastStep: lastId, stages: stages.map((st) => ({ stage: st.stage, range: RANGES[st.stage] })) },
    hasMoney,
    (designId) => { const d = designs.get(designId); return d ? d.refinishPieces + d.fromRefinishPieces : 0; },
  );

  const prevMoney = prev.reduce((a, c) => a + c.items.reduce((x, i) => x + (i.rate === null ? 0 : i.pieces * Number(i.rate)), 0), 0);
  const prevPieces = prev.reduce((a, c) => a + c.items.reduce((x, i) => x + i.pieces, 0), 0);
  const change = (cur: number, before: number) => (before > 0 ? Math.round(((cur - before) / before) * 100) : null);
  const refinishCount = refinish.count + refinish.fromCount;

  return {
    hasMoney,
    kpis: {
      money: hasMoney ? Math.round(money) : null, pieces,
      deliveredPct: pieces ? Math.round((sent / pieces) * 100) : 0,
      avgDays: deliveredChallans ? r1(deliveredDaySum / deliveredChallans) : null,
      moneyChange: hasMoney ? change(money, prevMoney) : null, piecesChange: change(pieces, prevPieces),
    },
    slowChallans: slow.sort((a, b) => b.days - a.days).slice(0, 100),
    steps: stepDays.map((arr, i) => ({
      avg: arr.length ? r1(arr.reduce((a, b) => a + b, 0) / arr.length) : null,
      top: Array.from(stepTop[i].values()).sort((a, b) => b.days - a.days).slice(0, 100),
    })),
    parties: Array.from(parties.values()).map(({ designSet, ...p }) => { void designSet; return { ...p, money: p.money === null ? null : Math.round(p.money) }; }).sort((a, b) => b.pieces - a.pieces),
    designs: Array.from(designs.values()).map((d) => ({
      id: d.id, design_no: d.design_no, pieces: d.pieces, ratedPieces: d.ratedPieces, money: d.money === null ? null : Math.round(d.money),
      avgDays: d.dayN ? r1(d.daySum / d.dayN) : null, challans: d.challanSet.size, refinish: d.refinish, fromRefinish: d.fromRefinish,
      refinishPieces: d.refinishPieces, fromRefinishPieces: d.fromRefinishPieces,
    })).sort((a, b) => b.pieces - a.pieces),
    flow: { came: pieces, sent, awaiting, stuck },
    categories,
    refinishPct: pieces ? r1((refinishCount / Math.max(1, challans.length)) * 100) : 0,
    refinish,
  };
}

async function challansIn(from: string, to: string) {
  return (await listChallans({ page: 1, from, to })).challans;
}

type RfCounter = { id: string; refinish: number; fromRefinish: number; refinishPieces: number; fromRefinishPieces: number };

/**
 * Refinish (and from refinish) of the challans in the range, counted per party and per design, plus the
 * overall picture. Tied to the SAME challans the rest of the dashboard counts.
 */
async function addRefinish(challanIds: string[], parties: Map<string, RfCounter>, designs: Map<string, RfCounter>): Promise<DashboardData['refinish']> {
  const { refinish: rows } = await listRefinishes({ page: 1, challanIds });
  const out: DashboardData['refinish'] = { count: 0, fromCount: 0, pieces: 0, fromPieces: 0, pendingPieces: 0, avgDays: null, reasons: [] };
  const reasons = new Map<string, number>();
  for (const r of rows) {
    const isFrom = !!r.source;
    if (isFrom) out.fromCount += 1; else out.count += 1;
    const cnt = isFrom ? 'fromRefinish' : 'refinish', pcs = isFrom ? 'fromRefinishPieces' : 'refinishPieces';
    const p = parties.get(r.party.id);
    if (p) p[cnt] += 1;
    for (const it of r.items) {
      if (isFrom) out.fromPieces += it.pieces; else out.pieces += it.pieces;
      if (it.status !== 'delivered') out.pendingPieces += it.pieces;
      if (p) p[pcs] += it.pieces;
      const d = designs.get(it.design_id);
      if (d) { d[pcs] += it.pieces; d[cnt] += 1; }
    }
    const why = (r.reason ?? '').trim();
    if (why) reasons.set(why, (reasons.get(why) ?? 0) + 1);
  }
  const days = await deliveryDays(rows.filter((r) => r.status === 'delivered').map((r) => r.id));
  out.avgDays = days.length ? r1(days.reduce((a, b) => a + b, 0) / days.length) : null;
  out.reasons = Array.from(reasons.entries()).map(([reason, count]) => ({ reason, count })).sort((x, y) => y.count - x.count).slice(0, 5);
  return out;
}
