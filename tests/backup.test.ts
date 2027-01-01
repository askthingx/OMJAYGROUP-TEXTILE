import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expired, istDate, istTime, lastSlot, names, nextSlot, readConfig } from '../scripts/backup/config';

test('daily time is 23:00 in India', () => {
  const at = (iso: string) => Date.parse(iso);
  assert.equal(lastSlot(at('2026-12-28T23:00:00+05:30')), at('2026-12-28T23:00:00+05:30'));
  assert.equal(lastSlot(at('2026-12-28T22:59:59+05:30')), at('2026-12-27T23:00:00+05:30'));
  assert.equal(nextSlot(at('2026-12-31T23:30:00+05:30')), at('2027-01-01T23:00:00+05:30'));
  assert.equal(istDate(at('2026-12-28T19:00:00Z')), '2026-12-29');
});

test('names, and what is removed after a new file', () => {
  const { base, folder, file } = names('postgres://u:p@localhost/shop', '/live/');
  assert.equal(istTime(Date.parse('2026-01-01T17:30:05Z')), '23:00:05');
  assert.equal(`${folder('daily')}/${file('2026-01-01', '23:00:05')}`, 'live/7_days_backup/shop/BKP_shop_2026-01-01_23:00:05-IST.dump');
  // One folder per repository inside each of the two folders.
  assert.equal(names('postgres://u:p@localhost/shop', '', 'MY-REPO').folder('restart'), 'restart_backup/MY-REPO');
  const r2 = { BKP_R2_ENDPOINT: 'x', BKP_R2_ACCESS_KEY_ID: 'x', BKP_R2_SECRET_ACCESS_KEY: 'x', BKP_R2_BUCKET: 'x' };
  assert.equal(readConfig({ ...r2, DATABASE_URL: 'postgres://u:p@localhost/shop' })!.prefix, 'PROJECT_DB_BACKUP');
  const days = Array.from({ length: 9 }, (_, i) => file(`2026-01-0${i + 1}`, '23:00:00'));
  const others = ['other.txt', 'BKP_shop_old_2020-01-01.dump'];
  assert.deepEqual(expired([...days, ...others], base, days[8]), [days[1], days[0]]);
  const again = file('2026-01-09', '23:30:00');
  assert.deepEqual(expired([days[7], days[8], again], base, again), [days[8]]);
  const [older, newer] = [file('2026-01-01', '10:00:00'), file('2026-01-01', '11:00:00')];
  assert.deepEqual(expired([older, newer, ...others], base, newer), [older]);
});
