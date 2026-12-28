import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { expired, istDate, istTime, lastSlot, names, nextSlot } from '../scripts/backup/config';
import { decryptFile, encryptFile } from '../scripts/backup/crypto';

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
  assert.equal(`${folder('daily')}/${file('2026-01-01', '23:00:05')}`, 'live/7_days_backup/bkp_shop/bkp_shop_2026-01-01_23:00:05-IST.dump.enc');
  const days = Array.from({ length: 9 }, (_, i) => file(`2026-01-0${i + 1}`, '23:00:00'));
  const others = ['other.txt', 'bkp_shop_old_2020-01-01.dump.enc'];
  assert.deepEqual(expired([...days, ...others], base, 'daily', days[8]), [days[1], days[0]]);
  const again = file('2026-01-09', '23:30:00');
  assert.deepEqual(expired([days[7], days[8], again], base, 'daily', again), [days[8]]);
  const [older, newer] = [file('2026-01-01', '10:00:00'), file('2026-01-01', '11:00:00')];
  assert.deepEqual(expired([older, newer, `${base}_latest.dump.enc`, ...others], base, 'restart', newer), [older, `${base}_latest.dump.enc`]);
});

test('encrypted file opens only unchanged and with the password', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'bkp-test-'));
  const [plain, sealed, back] = ['a', 'b', 'c'].map((n) => join(folder, n));
  try {
    writeFileSync(plain, 'data '.repeat(100_000));
    await encryptFile(plain, sealed, 'secret');
    await decryptFile(sealed, back, 'secret');
    assert.deepEqual(readFileSync(back), readFileSync(plain));
    await assert.rejects(decryptFile(sealed, back, 'wrong'));
    const changed = readFileSync(sealed);
    changed[100] ^= 1;
    writeFileSync(sealed, changed);
    await assert.rejects(decryptFile(sealed, back, 'secret'));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
