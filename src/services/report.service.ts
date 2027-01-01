import 'server-only';
import { DEFAULT_STEP_CONFIG, isFinished } from '@/lib/steps';
import { listChallans, type Challan } from './challan.service';
import { listRefinishes } from './refinish.service';

/** One challan in a client report. `steps_done` is raw so the UI localizes the status label itself. */
export interface ReportOrder {
  id: string;
  challan_no: string;
  challan_date: string;
  /** The designs on this challan, with the pieces of each. */
  designs: { design_no: string; pieces: number }[];
  pieces: number;
  amount: number | null;
  steps_done: number;
  delivered: boolean;
  /** Days from the challan date to today (India). */
  ageDays: number;
  /** Days from the challan date to when it was delivered; null until delivered. */
  turnaroundDays: number | null;
}

export interface ReportDesign {
  design_no: string;
  pieces: number;
  amount: number | null;
  /** How many of this client's challans in the range carried this design. */
  orders: number;
}

export interface ClientReport {
  range: { from: string; to: string };
  /** True when at least one order has a priced design, so the UI knows to show ₹ columns. */
  hasMoney: boolean;
  totals: {
    orders: number;
    pieces: number;
    amount: number | null;
    deliveredOrders: number;
    deliveredPieces: number;
    pendingPieces: number;
    avgTurnaroundDays: number | null;
  };
  /** Pieces that came back for refinish in the range, and that as a % of the pieces worked. */
  returns: { count: number; pieces: number; rate: number };
  byDesign: ReportDesign[];
  orders: ReportOrder[];
}

const DAY = 86_400_000;

/** Everything worked for one party in a date range, composed from the same lists the screens show. */
export async function clientReport(partyId: string, from: string, to: string): Promise<ClientReport> {
  const cfg = DEFAULT_STEP_CONFIG;
  const [challanRes, refinishRes] = await Promise.all([
    listChallans({ page: 1, from, to, partyId }),
    listRefinishes({ page: 1, from, to, partyId }),
  ]);
  const challans = challanRes.challans;
  const refinish = refinishRes.refinish;

  const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
  const ageOf = (cd: string) => Math.max(0, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${cd}T00:00:00Z`)) / DAY));
  // The delivery timestamp is the latest of the done-step times recorded on the challan.
  const deliveredAt = (c: Challan): number | null => {
    const ts = Object.values(c.done_at ?? {}).map((s) => Date.parse(s)).filter((n) => Number.isFinite(n));
    return ts.length ? Math.max(...ts) : null;
  };

  let pieces = 0, amount = 0, priced = false;
  let deliveredOrders = 0, deliveredPieces = 0, pendingPieces = 0;
  const designMap = new Map<string, { pieces: number; amount: number; priced: boolean; orders: Set<string> }>();
  const turns: number[] = [];

  const orders: ReportOrder[] = challans.map((c) => {
    pieces += c.total_pieces;
    if (c.total_amount !== null) { amount += c.total_amount; priced = true; }
    const delivered = isFinished(cfg, c.steps_done);
    if (delivered) { deliveredOrders++; deliveredPieces += c.total_pieces; } else { pendingPieces += c.total_pieces; }

    for (const it of c.items) {
      const d = designMap.get(it.design_no) ?? { pieces: 0, amount: 0, priced: false, orders: new Set<string>() };
      d.pieces += it.pieces;
      if (it.rate !== null && it.rate !== undefined) { d.amount += it.pieces * Number(it.rate); d.priced = true; }
      d.orders.add(c.id);
      designMap.set(it.design_no, d);
    }

    let turnaroundDays: number | null = null;
    if (delivered) {
      const da = deliveredAt(c);
      if (da !== null) {
        turnaroundDays = Math.max(0, Math.round((da - Date.parse(`${c.challan_date}T00:00:00+05:30`)) / DAY));
        turns.push(turnaroundDays);
      }
    }

    return {
      id: c.id, challan_no: c.challan_no, challan_date: c.challan_date,
      designs: c.items.map(({ design_no, pieces }) => ({ design_no, pieces })),
      pieces: c.total_pieces, amount: c.total_amount, steps_done: c.steps_done,
      delivered, ageDays: ageOf(c.challan_date), turnaroundDays,
    };
  });

  const returnedPieces = refinish.reduce((a, r) => a + r.total_pieces, 0);
  const byDesign: ReportDesign[] = [...designMap.entries()]
    .map(([design_no, d]) => ({ design_no, pieces: d.pieces, amount: d.priced ? Math.round(d.amount * 100) / 100 : null, orders: d.orders.size }))
    .sort((a, b) => b.pieces - a.pieces || a.design_no.localeCompare(b.design_no, undefined, { numeric: true }));

  return {
    range: { from, to },
    hasMoney: priced,
    totals: {
      orders: challans.length,
      pieces,
      amount: priced ? Math.round(amount * 100) / 100 : null,
      deliveredOrders, deliveredPieces, pendingPieces,
      avgTurnaroundDays: turns.length ? Math.round((turns.reduce((a, b) => a + b, 0) / turns.length) * 10) / 10 : null,
    },
    returns: {
      count: refinish.length,
      pieces: returnedPieces,
      rate: pieces ? Math.round((returnedPieces / pieces) * 1000) / 10 : 0,
    },
    byDesign,
    orders,
  };
}
