/** Settings from the BKP_ variables, file names and India-time dates. Nothing here belongs to one app. */
import { readFileSync } from 'node:fs';
export type Kind = 'daily' | 'restart';

export const KEEP_DAILY = 7;
const IST = 5.5 * 3600_000; // India has no daylight saving
const DAY = 24 * 3600_000;

/** Time of the daily backup in India: BKP_DAILY_AT as HH:MM, 23:00 when empty. */
function dailyAt(value = process.env.BKP_DAILY_AT?.trim() || '23:00') {
  const [, hours, minutes] = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(value) ?? [];
  if (!hours) throw new Error(`BKP_DAILY_AT must be a time like 23:00, not "${value}".`);
  return Number(hours) * 3600_000 + Number(minutes) * 60_000;
}

/** The calendar date in India, as YYYY-MM-DD. */
export const istDate = (time: number) => new Date(time + IST).toISOString().slice(0, 10);
/** The clock in India, as HH:MM:SS. */
export const istTime = (time: number) => new Date(time + IST).toISOString().slice(11, 19);

/** The latest daily time (India) that is not after `now`. */
export function lastSlot(now: number) {
  const at = dailyAt();
  return Math.floor((now + IST - at) / DAY) * DAY + at - IST;
}

export const nextSlot = (now: number) => lastSlot(now) + DAY;

export function databaseName(url: string) {
  const name = decodeURIComponent(new URL(url).pathname.slice(1));
  if (!name) throw new Error('DATABASE_URL has no database name.');
  return name;
}

/** This app's name in backup folders: "bkpName" of package.json (the repository name). */
export function appName(): string {
  try {
    return String(JSON.parse(readFileSync('package.json', 'utf8')).bkpName ?? '').trim();
  } catch {
    return '';
  }
}

export function names(url: string, prefix = '', name = '') {
  const base = `bkp_${(name || databaseName(url)).replace(/[^\w.-]/g, '_')}`;
  const root = prefix.split('/').map((p) => p.trim()).filter(Boolean);
  return {
    base,
    folder: (kind: Kind) => [...root, kind === 'daily' ? '7_days_backup' : 'restart_backup', base].join('/'),
    file: (date: string, time: string) => `${base}_${date}_${time}-IST.dump.enc`,
  };
}

/** The date inside one of this database's backup names, or null for any other file. */
export function dateOf(file: string, base: string) {
  if (!file.startsWith(`${base}_`)) return null;
  const rest = file.slice(base.length + 1);
  if (rest === 'latest.dump.enc') return ''; // the name used before times were added
  return /^(\d{4}-\d{2}-\d{2})(_\d{2}[-:]\d{2}[-:]\d{2}-IST)?\.dump\.enc$/.exec(rest)?.[1] ?? null;
}

/** Newest first by date and time in the name. Other files are left out. */
export const newestFirst = (files: string[], base: string) => files.filter((f) => dateOf(f, base) !== null).sort((a, b) => {
  const [x, y] = [dateOf(a, base)!, dateOf(b, base)!];
  // Plain character order: on one date a name with a time comes before the older kind without one.
  if (x !== y) return x < y ? 1 : -1;
  return a < b ? 1 : -1;
});

/** To remove after `saved` arrived: restart keeps only it, daily keeps one file for each of the newest 7 dates. */
export function expired(files: string[], base: string, kind: Kind, saved: string) {
  const all = newestFirst([...new Set(files)], base);
  if (kind === 'restart') return all.filter((f) => f !== saved);
  const kept = new Map<string, string>([[dateOf(saved, base)!, saved]]);
  for (const f of all) {
    const date = dateOf(f, base)!;
    if (date && !kept.has(date)) kept.set(date, f);
  }
  const keep = new Set([...kept.keys()].sort().reverse().slice(0, KEEP_DAILY).map((date) => kept.get(date)));
  return all.filter((f) => dateOf(f, base) && !keep.has(f));
}

/** Null (with one log line) when R2 is not set: backup is then off. */
export function readConfig(env: Record<string, string | undefined> = process.env) {
  const get = (name: string) => env[`BKP_${name}`]?.trim() || '';
  const r2 = {
    endpoint: get('R2_ENDPOINT') || (get('R2_ACCOUNT_ID') && `https://${get('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com`),
    accessKeyId: get('R2_ACCESS_KEY_ID'),
    secretAccessKey: get('R2_SECRET_ACCESS_KEY'),
    bucket: get('R2_BUCKET'),
  };
  if (!Object.values(r2).some(Boolean)) {
    console.log('Backup is disabled: the BKP_R2_ settings are empty.');
    return null;
  }
  if (!Object.values(r2).every(Boolean)) throw new Error('R2 is half set: BKP_R2_ACCOUNT_ID (or BKP_R2_ENDPOINT), BKP_R2_ACCESS_KEY_ID, BKP_R2_SECRET_ACCESS_KEY and BKP_R2_BUCKET are all needed.');
  const password = env.BKP_PASSWORD || '';
  if (!password) throw new Error('BKP_PASSWORD is empty. Nothing is uploaded without encryption.');
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL is not set.');
  return { databaseUrl: env.DATABASE_URL, password, r2, prefix: get('PREFIX') || 'backup', name: appName(), monitorUrl: get('MONITOR_URL') };
}

export type Config = NonNullable<ReturnType<typeof readConfig>>;
