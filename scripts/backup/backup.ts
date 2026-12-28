/** Making and restoring backups. */
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { Client, escapeIdentifier } from 'pg';
import { dateOf, expired, istDate, istTime, names, newestFirst, type Config, type Kind } from './config';
import { decryptFile, encryptFile } from './crypto';
import { connection, dump, lock, run, withTempFolder } from './postgres';
import { storages, type Storage, type Stored } from './storage';

export function message(error: unknown) {
  const status = (error as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
  return (error instanceof Error ? error.message : String(error)) + (status ? ` (HTTP ${status})` : '');
}

const hash = async (path: string) => {
  const sum = createHash('sha256');
  for await (const part of createReadStream(path)) sum.update(part);
  return sum.digest('hex');
};

/** A short network or storage problem must not cost a backup. */
async function retry(label: string, work: () => Promise<void>, tries = 3) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work();
    } catch (error) {
      if (attempt >= tries) throw error;
      console.error(`${label}: attempt ${attempt} of ${tries} failed, trying again. ${message(error)}`);
      await sleep(attempt * 3000);
    }
  }
}

/**
 * `slot` is given by the scheduler: the file takes that day's date, and a place that already has a file made
 * since then is left alone. Throws when any place failed; the others are still done.
 */
export async function backup(config: Config, kind: Kind, slot?: number) {
  const { base, folder: folderOf, file } = names(config.databaseUrl, config.prefix, config.name);
  const unlock = await lock(config.databaseUrl, kind === 'daily' ? 30 : 2);
  if (!unlock) return console.log('The database does not exist yet: nothing to back up.');
  try {
    const folder = folderOf(kind);
    const now = Date.now();
    const date = istDate(slot ?? now);
    const name = file(date, istTime(now));
    const failed: string[] = [];
    const fail = (storage: Storage, error: unknown) => {
      failed.push(storage.label);
      console.error(`${storage.label}: ${kind} backup FAILED. ${message(error)}`);
    };

    const targets: { storage: Storage; previous?: Stored }[] = [];
    await Promise.all(storages(config).map(async (storage) => {
      try {
        const files = await storage.list(folder);
        // Restart: the newest of all. Daily: the newest of the same date.
        const match = newestFirst(files.map((f) => f.name), base).find((f) => kind === 'restart' || dateOf(f, base) === date);
        const previous = files.find((f) => f.name === match);
        if (!(slot && previous && previous.modified >= slot)) targets.push({ storage, previous });
      } catch (error) {
        fail(storage, error);
      }
    }));

    if (targets.length) {
      await withTempFolder(async (temp) => {
        const plain = join(temp, 'database.dump');
        // The local copy has a plain name: Windows cannot hold the ":" of the stored one.
        const sealed = join(temp, 'database.dump.enc');
        await dump(config.databaseUrl, plain);
        await encryptFile(plain, sealed, config.password);
        // Nothing is uploaded, so nothing old is replaced, unless the sealed file opens to exactly the dump.
        const opened = join(temp, 'opened.dump');
        await decryptFile(sealed, opened, config.password);
        if (await hash(opened) !== await hash(plain)) throw new Error('The encrypted file does not open to the same data. Nothing was uploaded.');
        const { size } = statSync(sealed);
        await Promise.all(targets.map(async ({ storage, previous }) => {
          try {
            if (kind === 'restart' && previous && size < previous.size / 2) {
              throw new Error(`The new file (${size} bytes) is under half of the kept one (${previous.size} bytes), so it was NOT replaced. If that is right, delete ${folder}/${previous.name} there.`);
            }
            await retry(storage.label, async () => {
              await storage.put(folder, name, sealed);
              // Read back what is really stored. The older backups go only after it is exactly what was sent.
              const stored = join(temp, `stored-${storage.label}`);
              if (await storage.get(folder, name, stored) && await hash(stored) === await hash(sealed)) return;
              await storage.remove(folder, name);
              throw new Error('The stored file is not the one that was sent. It was removed and the old one kept.');
            });
            console.log(`${storage.label}: saved ${folder}/${name} (${size} bytes).`);
            for (const old of expired((await storage.list(folder)).map((f) => f.name), base, kind, name)) {
              await storage.remove(folder, old);
              console.log(`${storage.label}: removed old ${old}.`);
            }
          } catch (error) {
            fail(storage, error);
          }
        }));
      });
    }

    if (failed.length) throw new Error(`Backup failed for ${failed.join(' and ')}.`);
    // Only the daily run reports, so the monitor notices a missing night.
    if (kind === 'daily' && targets.length && config.monitorUrl) {
      await fetch(config.monitorUrl, { signal: AbortSignal.timeout(10_000) }).catch((error) => console.error(`Monitor ping failed: ${message(error)}`));
    }
  } finally {
    await unlock().catch(() => {});
  }
}

export async function list(config: Config) {
  const { folder } = names(config.databaseUrl, config.prefix, config.name);
  for (const storage of storages(config)) {
    for (const kind of ['daily', 'restart'] as const) {
      try {
        const files = (await storage.list(folder(kind))).sort((a, b) => a.name.localeCompare(b.name));
        console.log(`${storage.label}  ${folder(kind)}${files.length ? '' : '  (empty)'}`);
        for (const f of files) console.log(`  ${f.name}  ${f.size} bytes  saved ${istDate(f.modified)} ${istTime(f.modified)} IST`);
      } catch (error) {
        console.error(`${storage.label}: ${message(error)}`);
        process.exitCode = 1;
      }
    }
  }
}

/** Loads a backup into a database that does not exist yet, so a live one can never be overwritten. */
export async function restore(config: Config, which: string, database: string) {
  // `which` can also be a backup file on this computer, for example one downloaded from R2.
  const local = existsSync(which);
  if (!local && which !== 'latest' && !/^\d{4}-\d{2}-\d{2}$/.test(which)) throw new Error('Give a date (YYYY-MM-DD), "latest" or the path of a downloaded .dump.enc file.');
  const { base, folder: folderOf } = names(config.databaseUrl, config.prefix, config.name);
  const folder = folderOf(which === 'latest' ? 'restart' : 'daily');
  await withTempFolder(async (temp) => {
    const sealed = join(temp, 'database.dump.enc');
    const plain = join(temp, 'database.dump');
    let found = false;
    if (local) {
      await decryptFile(which, plain, config.password);
      console.log(`Taken from the file ${which}.`);
      found = true;
    }
    for (const storage of local ? [] : storages(config)) {
      try {
        const files = newestFirst((await storage.list(folder)).map((f) => f.name), base);
        const name = files.find((f) => which === 'latest' || dateOf(f, base) === which);
        if (!name || !(await storage.get(folder, name, sealed))) continue;
        await decryptFile(sealed, plain, config.password);
        console.log(`Taken from ${storage.label}.`);
        found = true;
        break;
      } catch (error) {
        console.error(`${storage.label}: ${message(error)}`);
      }
    }
    if (!found) throw new Error(`No usable backup for "${which}" found in ${folder}.`);

    const maintenance = new URL(config.databaseUrl);
    maintenance.pathname = '/postgres';
    const server = new Client({ connectionString: maintenance.toString() });
    await server.connect();
    try {
      // Fails when the name is taken.
      await server.query(`CREATE DATABASE ${escapeIdentifier(database)}`);
      try {
        const { address, env } = connection(config.databaseUrl, database);
        await run('pg_restore', ['--no-password', '--no-owner', '--no-privileges', '--exit-on-error', `--dbname=${address}`, plain], env);
      } catch (error) {
        await server.query(`DROP DATABASE ${escapeIdentifier(database)}`);
        throw error;
      }
    } finally {
      await server.end();
    }
    console.log(`Restored into the new database "${database}".`);
  });
}
