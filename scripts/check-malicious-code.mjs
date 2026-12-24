/**
 * Tripwire for injected or obfuscated code, for example a payload appended to the end of a normal
 * file by a bad package or editor extension. Run with `npm run check:malicious`; `build` runs it first.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const self = fileURLToPath(import.meta.url);
const SKIP = new Set(['node_modules', '.next', '.git']);
const MAX_LINE_LENGTH = 1000;

const runsText = /\beval\s*\(|\bnew\s+Function\s*\(/;
const CHECKS = [
  ['very long line (minified or hidden code)', (text) => text.split('\n').some((line) => line.length > MAX_LINE_LENGTH)],
  ['escaped-character obfuscation', (text) => /(\\u00[0-9a-f]{2}|\\x[0-9a-f]{2}){8,}/i.test(text)],
  ['starts a detached process', (text) => /\b(spawn|spawnSync|exec|execSync|execFile)\s*\(/.test(text) && /detached\s*:\s*(true|!0)/.test(text)],
  ['runs code built from text', (text) => runsText.test(text)],
  ['child_process inside the app', (text, file) => file.startsWith('src') && /['"](node:)?child_process['"]/.test(text)],
];

function* sourceFiles(folder) {
  for (const entry of readdirSync(folder)) {
    if (SKIP.has(entry)) continue;
    const path = join(folder, entry);
    if (statSync(path).isDirectory()) yield* sourceFiles(path);
    else if (/\.(c|m)?(j|t)sx?$/.test(entry)) yield path;
  }
}

let failed = false;
for (const path of sourceFiles(root)) {
  if (path === self) continue;
  const text = readFileSync(path, 'utf8');
  const file = relative(root, path);
  for (const [problem, found] of CHECKS) {
    if (found(text, file)) {
      console.error(`${file}: ${problem}`);
      failed = true;
    }
  }
}

if (failed) {
  console.error('Possible malicious code. Read the whole of each file, especially its end.');
  process.exit(1);
}
console.log('No suspicious code found.');
