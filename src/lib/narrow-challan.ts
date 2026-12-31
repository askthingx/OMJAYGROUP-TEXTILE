import type { Challan, ChallanItem } from '@/services/challan.service';

/**
 * A list row while a stage card or a category is picked: only the designs that match, with their own
 * quantity, amount and status. The row is marked `partial`; the challan itself is not changed.
 */
export function narrowChallan(challan: Challan, keep?: (item: ChallanItem) => boolean): Challan {
  if (!keep) return challan;
  const items = challan.items.filter(keep);
  if (items.length === 0 || items.length === challan.items.length) return challan;
  const priced = items.filter((i) => i.rate !== null);
  return {
    ...challan,
    items,
    partial: true,
    steps_done: Math.min(...items.map((i) => i.steps_done)),
    total_pieces: items.reduce((sum, i) => sum + i.pieces, 0),
    total_amount: priced.length ? Math.round(priced.reduce((sum, i) => sum + i.pieces * (i.rate as number), 0) * 100) / 100 : null,
    // The first design that has a job for a main step wins, as on the whole challan.
    jobs: Object.assign({}, ...items.map((i) => i.jobs).reverse()),
  };
}
