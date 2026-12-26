import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { parseEnv } from 'node:util';

/**
 * PORT for `npm run dev` and `npm start`: the shell's (or Docker's) value, else .env.local, else .env.
 * Next.js reads the .env files only after its server has started, too late for the port.
 */
export function envPort() {
  if (process.env.PORT) return process.env.PORT;
  for (const file of ['.env.local', '.env']) {
    const port = existsSync(file) && parseEnv(readFileSync(file, 'utf8')).PORT;
    if (port) return port;
  }
}

const free = (port, host) =>
  new Promise((done) => {
    const probe = createServer()
      .once('error', (error) => done(error.code !== 'EADDRINUSE'))
      .once('listening', () => probe.close(() => done(true)));
    probe.listen(port, host);
  });

/** For `npm run dev` only: the wanted port, or the next free one. `npm start` never moves, a proxy points at it. */
export async function freePort(wanted) {
  for (let port = wanted; port < wanted + 20; port++) if ((await free(port, '0.0.0.0')) && (await free(port, '::'))) return port;
  return wanted;
}
