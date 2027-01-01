import assert from 'node:assert/strict';
import { test } from 'node:test';
import { categoryStats } from '../src/lib/category-stats';
import { DEFAULT_CHOICE, parseChoice, resolveChoice, toChoice } from '../src/lib/date-range';
import { DEFAULT_STEP_CONFIG, stageRangesFor } from '../src/lib/steps';
import { narrowChallan } from '../src/lib/narrow-challan';
import type { Challan, ChallanItem } from '../src/services/challan.service';
import { pageNumbers } from '../src/lib/pagination';

const on = (day: string) => new Date(`${day}T12:00:00`);

test('the default is the last 1 year up to today, and moves with the date', () => {
  assert.deepEqual(resolveChoice(DEFAULT_CHOICE, on('2026-12-31')), { start: '2025-12-31', end: '2026-12-31' });
  assert.deepEqual(resolveChoice(DEFAULT_CHOICE, on('2027-03-15')), { start: '2026-03-15', end: '2027-03-15' });
});

test('a saved preset moves with the date, a custom range does not', () => {
  const months = parseChoice(toChoice('2026-10-31', '2026-12-31', 'last2m'));
  assert.deepEqual(resolveChoice(months, on('2027-03-15')), { start: '2027-01-15', end: '2027-03-15' });
  const custom = parseChoice(toChoice('2026-02-01', '2026-02-28', 'custom'));
  assert.deepEqual(resolveChoice(custom, on('2027-03-15')), { start: '2026-02-01', end: '2026-02-28' });
});

test('a damaged saved choice falls back to the default', () => {
  for (const bad of [null, 'x', {}, { preset: 'nope' }, { preset: 'this_year' }, { preset: 'custom', start: '1-1-26', end: '2026-01-02' }]) {
    assert.deepEqual(parseChoice(bad), DEFAULT_CHOICE);
  }
});

test('page buttons: three around the current page, a gap, then the last', () => {
  assert.deepEqual(pageNumbers(1, 11), [1, 2, 3, '…', 11]);
  assert.deepEqual(pageNumbers(2, 11), [1, 2, 3, '…', 11]);
  assert.deepEqual(pageNumbers(3, 11), [2, 3, 4, '…', 11]);
  assert.deepEqual(pageNumbers(11, 11), [8, 9, 10, '…', 11]);
  assert.deepEqual(pageNumbers(1, 1), [1]);
  assert.deepEqual(pageNumbers(4, 4), [1, 2, 3, 4]);
});

// One challan, two designs: category 1 still in Stitch (steps_done 6), category 2 in Value Add (7).
const line = (over: Partial<ChallanItem>) => ({ design_id: 'a', category: 1, pieces: 10, rate: 5, steps_done: 6, done_at: {}, jobs: {}, ...over }) as ChallanItem;
const challan = {
  id: 'c', challan_date: '2026-12-01', steps_done: 6, total_pieces: 40, total_amount: 500, jobs: {},
  items: [line({}), line({ design_id: 'b', category: 2, pieces: 30, rate: 15, steps_done: 7 })],
} as unknown as Challan;

test('a stage card holds the designs whose status is its own', () => {
  assert.deepEqual(stageRangesFor(DEFAULT_STEP_CONFIG), {
    awaiting: [0, 0], check: [1, 3], machine: [4, 5], stitch: [6, 7], value_add: [8, 8], delivery: [9, 9], delivered: [10, 10],
  });
});

test('a row under a stage card shows only the designs at that stage, with their quantity', () => {
  const row = narrowChallan(challan, (i) => i.steps_done === 7);
  assert.deepEqual(row.items.map((i) => i.design_id), ['b']);
  assert.deepEqual([row.total_pieces, row.total_amount, row.steps_done, row.partial], [30, 450, 7, true]);
  assert.equal(challan.items.length, 2);
  assert.equal(narrowChallan(challan, () => true), challan);
  assert.equal(narrowChallan(challan), challan);
});

test('each category is counted on its own, step by step', () => {
  const rows = categoryStats([challan], { total: 10, lastStep: 10, stages: [{ stage: 'stitch', range: [5, 6] }, { stage: 'value_add', range: [7, 8] }] }, true, () => 0);
  assert.deepEqual(rows.map((r) => [r.category, r.pieces, r.money, r.stages.stitch, r.stages.value_add]), [
    [1, 10, 50, 10, 0], [2, 30, 450, 0, 30], [3, 0, 0, 0, 0], [4, 0, 0, 0, 0],
  ]);
});
