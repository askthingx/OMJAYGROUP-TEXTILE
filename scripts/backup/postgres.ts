/** pg_dump and pg_restore (from BKP_PG_BIN or PATH), temporary files and the one-run-at-a-time lock. */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from 'pg';

const children = new Set<ChildProcess>();
const folders = new Set<string>();

// Covers normal end, time limit, Ctrl+C and docker stop.
process.on('exit', () => {
  for (const child of children) child.kill();
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => process.exit(1));

/** Runs `work` with a private folder that is removed afterwards. */
export async function withTempFolder<T>(work: (folder: string) => Promise<T>) {
  // Leftovers of a run that was killed outright.
  for (const name of readdirSync(tmpdir()).filter((n) => n.startsWith('bkp-run-'))) {
    try {
      const old = join(tmpdir(), name);
      if (Date.now() - statSync(old).mtimeMs > 24 * 3600_000) rmSync(old, { recursive: true, force: true });
    } catch {}
  }
  const folder = mkdtempSync(join(tmpdir(), 'bkp-run-'));
  folders.add(folder);
  try {
    return await work(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
    folders.delete(folder);
  }
}

/** The connection address without the password; the password travels in PGPASSWORD only. */
export function connection(databaseUrl: string, database?: string) {
  const url = new URL(databaseUrl);
  const password = url.searchParams.get('password') ?? decodeURIComponent(url.password);
  url.password = '';
  url.searchParams.delete('password');
  // A value only the Node driver knows.
  if (url.searchParams.get('sslmode') === 'no-verify') url.searchParams.set('sslmode', 'require');
  if (database) url.pathname = `/${encodeURIComponent(database)}`;
  return { address: url.toString(), env: { ...process.env, PGCONNECT_TIMEOUT: '15', ...(password && { PGPASSWORD: password }) } };
}

export function run(program: 'pg_dump' | 'pg_restore', args: string[], env = process.env) {
  const bin = process.env.BKP_PG_BIN;
  return new Promise<void>((done, fail) => {
    const child = spawn(bin ? join(bin, program) : program, args, { env, stdio: ['ignore', 'ignore', 'pipe'] });
    children.add(child);
    let errors = '';
    child.stderr.on('data', (data) => { errors = (errors + data).slice(-2000); });
    child.on('error', (error) => {
      children.delete(child);
      fail(new Error(`${program} could not start (${error.message}). Install the PostgreSQL client or set BKP_PG_BIN.`));
    });
    child.on('close', (code) => {
      children.delete(child);
      if (code === 0) done();
      else fail(new Error(`${program} failed: ${errors.trim()}`));
    });
  });
}

/** Writes a dump and checks that pg_restore can read it. */
export async function dump(databaseUrl: string, file: string) {
  const { address, env } = connection(databaseUrl);
  await run('pg_dump', ['--format=custom', '--no-password', '--lock-wait-timeout=60000', `--file=${file}`, `--dbname=${address}`], env);
  await run('pg_restore', ['--list', file]);
}

/**
 * One backup of this database at a time, across containers. Waits up to `minutes` for the other one.
 * Returns null when the database does not exist yet.
 */
export async function lock(databaseUrl: string, minutes: number) {
  const client = new Client({ connectionString: databaseUrl, connectionTimeoutMillis: 15_000 });
  client.on('error', () => {});
  try {
    await client.connect();
  } catch (error) {
    if ((error as { code?: string }).code === '3D000') return null;
    throw error;
  }
  try {
    await client.query(`SET statement_timeout = 0; SET lock_timeout = '${minutes}min'`);
    await client.query("SELECT pg_advisory_lock(hashtext('bkp_backup'))");
  } catch (error) {
    await client.end();
    throw error;
  }
  return () => client.end();
}
