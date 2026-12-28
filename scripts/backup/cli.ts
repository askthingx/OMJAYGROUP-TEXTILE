/** cli.ts daily | restart | scheduler | list | restore <date|latest|file> <new database> */
import { setTimeout as sleep } from 'node:timers/promises';
import { backup, list, message, restore } from './backup';
import { lastSlot, nextSlot, readConfig } from './config';

/** A backup that hangs must not hold up the app's start: the process ends after `minutes`. */
async function limited(minutes: number, work: () => Promise<unknown>) {
  const timer = setTimeout(() => {
    console.error(`Backup stopped: it took more than ${minutes} minutes.`);
    process.exit(1);
  }, minutes * 60_000);
  try {
    await work();
  } finally {
    clearTimeout(timer);
  }
}

/** Waits by the clock, in short steps, so a server that slept does not drift. */
async function until(time: number) {
  while (Date.now() < time) await sleep(Math.min(time - Date.now(), 5 * 60_000));
}

/**
 * Makes the daily backup of the latest 23:00 (India) where it is missing, at once after being off, then waits
 * for the next 23:00. A failed one is tried again every hour.
 */
async function scheduler() {
  // This service also comes up after a server reboot, when the app itself may not: keep a restart backup then too.
  try {
    const config = readConfig();
    if (config) await limited(5, () => backup(config, 'restart'));
  } catch (error) {
    console.error(`Restart backup: ${message(error)}`);
  }
  for (;;) {
    const now = Date.now();
    let next = nextSlot(now);
    try {
      const config = readConfig();
      // Switched off: stay up, so Docker does not restart this again and again.
      if (!config) for (;;) await sleep(24 * 3600_000);
      await limited(60, () => backup(config, 'daily', lastSlot(now)));
    } catch (error) {
      console.error(`Daily backup: ${message(error)}`);
      next = Math.min(next, Date.now() + 3600_000);
    }
    console.log(`Next daily backup check: ${new Date(next).toISOString()}.`);
    await until(next);
  }
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'scheduler') return scheduler();
  if (!['daily', 'restart', 'list', 'restore'].includes(command)) throw new Error('Commands: daily, restart, scheduler, list, restore.');
  const config = readConfig();
  if (!config) return;
  if (command === 'list') return list(config);
  if (command === 'restore') {
    if (args.length !== 2) throw new Error('Use: npm run bkp:restore -- <YYYY-MM-DD|latest|file> <new database name>');
    return restore(config, args[0], args[1]);
  }
  await limited(command === 'restart' ? 5 : 60, () => backup(config, command as 'daily' | 'restart'));
}

// Ends here even if a network connection is still open.
main().then(
  () => process.exit(),
  (error) => {
    console.error(`Backup: ${message(error)}`);
    process.exit(1);
  },
);
