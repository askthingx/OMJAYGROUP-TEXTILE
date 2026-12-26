/**
 * `npm run dev`: the Next.js dev server, plus running any new SQL file of docs/database/changes as soon as it is
 * saved, so no restart is needed. Name a file that is still being written with a leading "_": it is skipped.
 */
import { spawn } from 'node:child_process';
import { watch } from 'node:fs';
import { createRequire } from 'node:module';
import { envPort, freePort } from './env-port.mjs';

const next = createRequire(import.meta.url).resolve('next/dist/bin/next');
const wanted = Number(envPort() ?? 3000);
const port = String(await freePort(wanted));
if (port !== String(wanted)) console.log(`Port ${wanted} is busy, using ${port}.`);
const app = spawn(process.execPath, [next, 'dev', ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, PORT: port } });
app.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => app.kill(signal));

let timer;
let running = false;
let again = false;

/** One run at a time; a save during a run causes one more. The runner itself skips files that already ran. */
function migrate() {
  if (running) return void (again = true);
  running = true;
  const run = spawn(process.execPath, ['--env-file-if-exists=.env', '--env-file-if-exists=.env.local', '--import', 'tsx', 'scripts/migrate.ts'], { stdio: 'inherit' });
  run.on('exit', () => {
    running = false;
    if (again) { again = false; migrate(); }
  });
}

watch('docs/database/changes', (_event, file) => {
  if (!file || !file.endsWith('.sql') || file.startsWith('_')) return;
  // An editor writes a file in several steps: wait until it has been quiet.
  clearTimeout(timer);
  timer = setTimeout(migrate, 1500);
});
