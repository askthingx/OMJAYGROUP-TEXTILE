import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_CHOICE, parseChoice, resolveChoice, toChoice } from '../src/lib/date-range';
import { pageNumbers } from '../src/lib/pagination';

const on = (day: string) => new Date(`${day}T12:00:00`);

test('the default is the whole current year, and moves to the next year', () => {
  assert.deepEqual(resolveChoice(DEFAULT_CHOICE, on('2026-12-31')), { start: '2026-01-01', end: '2026-12-31' });
  assert.deepEqual(resolveChoice(DEFAULT_CHOICE, on('2027-01-01')), { start: '2027-01-01', end: '2027-12-31' });
});

test('a saved preset moves with the date, a custom range does not', () => {
  const months = parseChoice(toChoice('2026-10-31', '2026-12-31', 'last2m'));
  assert.deepEqual(resolveChoice(months, on('2027-03-15')), { start: '2027-01-15', end: '2027-03-15' });
  const custom = parseChoice(toChoice('2026-02-01', '2026-02-28', 'custom'));
  assert.deepEqual(resolveChoice(custom, on('2027-03-15')), { start: '2026-02-01', end: '2026-02-28' });
});

test('a damaged saved choice falls back to the default', () => {
  for (const bad of [null, 'x', {}, { preset: 'nope' }, { preset: 'custom', start: '1-1-26', end: '2026-01-02' }]) {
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
