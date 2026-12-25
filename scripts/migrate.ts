/**
 * Runs the SQL files of docs/database/changes that this database has not had yet, in name order (the names start with
 * the date). migration_history records each one. Runs before `npm run dev`, `npm start` and in Docker; a failed file
 * is rolled back as a whole and stops the start.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client, escapeIdentifier } from 'pg';

const folder = join(__dirname, '..', 'docs', 'database', 'changes');

/**
 * The statement in a file that would delete data, if it has one. Such a file is never run by itself: a restart must
 * not be able to lose anything.
 */
function destructive(sql: string) {
  const code = sql.replace(/--[^\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/'(?:[^']|'')*'/g, "''");
  return code.split(';').map((s) => s.trim()).find((s) =>
    /\b(DROP\s+(TABLE|SCHEMA|DATABASE)|TRUNCATE|DELETE\s+FROM)\b|\bDROP\b[\s\S]*\bCASCADE\b/i.test(s)
    || (/\bALTER\s+TABLE\b/i.test(s) && /\bDROP\s+(?!CONSTRAINT\b|DEFAULT\b|NOT\b|IDENTITY\b|EXPRESSION\b)/i.test(s)));
}

/**
 * The one deletion the owner asked to run by itself: the table of the removed outlet folder feature. Both the file
 * name and its whole content must match, so no other statement, and no other file, gets through.
 */
const APPROVED = { file: '2026-12-25-settings-drop-old-outlets.sql', sql: 'DROP TABLE IF EXISTS old_outlets' };
const approved = (file: string, sql: string) =>
  file === APPROVED.file && sql.replace(/--[^\n]*/g, ' ').replace(/;/g, ' ').replace(/\s+/g, ' ').trim() === APPROVED.sql;

/** Connects, first creating the database when the server does not have it yet. */
async function connect(connectionString: string) {
  const client = new Client({ connectionString });
  try {
    await client.connect();
    return client;
  } catch (error) {
    if ((error as { code?: string }).code !== '3D000') throw error;
  }
  const url = new URL(connectionString);
  const name = decodeURIComponent(url.pathname.slice(1));
  url.pathname = '/postgres';
  const server = new Client({ connectionString: url.toString() });
  await server.connect();
  try {
    await server.query(`CREATE DATABASE ${escapeIdentifier(name)}`);
    console.log(`Database ${name} created.`);
  } catch (error) {
    // Another server starting at the same moment created it first.
    if (!['42P04', '23505'].includes((error as { code?: string }).code ?? '')) throw error;
  } finally {
    await server.end();
  }
  const created = new Client({ connectionString });
  await created.connect();
  return created;
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set.');
  const client = await connect(process.env.DATABASE_URL);
  try {
    // Two servers starting together take turns. Released when the connection closes.
    await client.query("SELECT pg_advisory_lock(hashtext('migration_history'))");
    await client.query(`CREATE TABLE IF NOT EXISTS migration_history (
      filename text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
    const { rows } = await client.query<{ filename: string; checksum: string }>('SELECT filename, checksum FROM migration_history');
    const done = new Map(rows.map((r) => [r.filename, r.checksum]));

    // Files starting with "_" (the template) are not changes.
    for (const file of readdirSync(folder).filter((f) => f.endsWith('.sql') && !f.startsWith('_')).sort()) {
      // Line endings differ between Windows and Linux copies of the same file.
      const sql = readFileSync(join(folder, file), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
      const checksum = createHash('sha256').update(sql).digest('hex');
      if (done.has(file)) {
        if (done.get(file) !== checksum) console.warn(`${file} was edited after it ran; the edit is NOT applied. Put new changes in a new file.`);
        continue;
      }
      const harmful = approved(file, sql) ? undefined : destructive(sql);
      if (harmful) throw new Error(`${file} was NOT run: it would delete data ("${harmful.slice(0, 80)}"). Take that statement out; if it is really wanted, back up and run it by hand.`);
      try {
        await client.query('BEGIN');
        // A file's own BEGIN; / COMMIT; lines would end this transaction before the history row is written.
        await client.query(sql.replace(/^[ \t]*(BEGIN|COMMIT)[ \t]*;[ \t]*$/gim, ''));
        await client.query('INSERT INTO migration_history (filename, checksum) VALUES ($1, $2)', [file, checksum]);
        await client.query('COMMIT');
        console.log(`Applied ${file}`);
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw new Error(`${file} failed and was rolled back: ${(error as Error).message}`);
      }
    }
    console.log('Database is up to date.');
  } finally {
    await client.end();
  }
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
