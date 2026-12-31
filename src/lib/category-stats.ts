import { asCategory, CATEGORIES, type Category } from '@/lib/categories';

const DAY = 86_400_000;

export interface CategoryStat {
  /** null = designs that have no category yet. */
  category: Category | null;
  challans: number;
  designs: number;
  pieces: number;
  money: number | null;
  /** Where the pieces are now: not started, in each main step (by stage key), or delivered. */
  awaiting: number;
  stages: Record<string, number>;
  delivered: number;
  /** Average days from the challan date to delivery, over the delivered designs. */
  avgDays: number | null;
  refinishPieces: number;
}

interface Line { design_id: string; category: number | null; pieces: number; rate: number | null; steps_done: number; done_at: Record<number, string> }

/** The end to end picture of each category, counted per design line. */
export function categoryStats(
  challans: { id: string; challan_date: string; items: Line[] }[],
  flow: { total: number; lastStep: number; stages: { stage: string; range: [number, number] }[] },
  hasMoney: boolean,
  refinishPiecesOf: (designId: string) => number,
): CategoryStat[] {
  const groups = new Map([...CATEGORIES, null].map((category) => [category, {
    category, challanIds: new Set<string>(), designIds: new Set<string>(), pieces: 0, money: 0, awaiting: 0, delivered: 0,
    stages: Object.fromEntries(flow.stages.map((s) => [s.stage, 0])) as Record<string, number>, days: 0, timed: 0, refinishPieces: 0,
  }]));

  for (const challan of challans) {
    for (const line of challan.items) {
      const g = groups.get(asCategory(line.category))!;
      g.challanIds.add(challan.id);
      // Refinish is counted per design, so it is added once however many challans carry the design.
      if (!g.designIds.has(line.design_id)) g.refinishPieces += refinishPiecesOf(line.design_id);
      g.designIds.add(line.design_id);
      g.pieces += line.pieces;
      g.money += line.pieces * (line.rate ?? 0);
      if (line.steps_done >= flow.total) {
        g.delivered += line.pieces;
        const end = line.done_at[flow.lastStep];
        if (end) {
          g.days += Math.max(0, (Date.parse(end) - Date.parse(`${challan.challan_date}T00:00:00+05:30`)) / DAY);
          g.timed += 1;
        }
      } else if (line.steps_done <= 0) {
        g.awaiting += line.pieces;
      } else {
        for (const { stage, range: [from, to] } of flow.stages) if (line.steps_done >= from && line.steps_done <= to) g.stages[stage] += line.pieces;
      }
    }
  }

  return [...groups.values()]
    .filter((g) => g.category !== null || g.pieces > 0)
    .map(({ challanIds, designIds, money, days, timed, ...g }) => ({
      ...g,
      challans: challanIds.size,
      designs: designIds.size,
      money: hasMoney ? Math.round(money) : null,
      avgDays: timed ? Math.round((days / timed) * 10) / 10 : null,
    }));
}
