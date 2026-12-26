/** `npm start`: `next start` on the PORT of the environment or the .env files. Runs in this process, so signals reach it. */
import { createRequire } from 'node:module';
import { envPort } from './env-port.mjs';

const port = envPort();
if (port) process.env.PORT = port;
else delete process.env.PORT; // an empty "PORT=" line would stop next start

const require = createRequire(import.meta.url);
const next = require.resolve('next/dist/bin/next');
process.argv.splice(1, 1, next, 'start');
require(next);
