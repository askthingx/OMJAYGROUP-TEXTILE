/** File encryption: "BKP1" | 16 byte salt | 12 byte iv | AES-256-GCM data | 16 byte tag. The key is scrypt(password, salt). */
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { appendFile, open, rm, writeFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';

const MAGIC = Buffer.from('BKP1');
const HEADER = MAGIC.length + 16 + 12;
const TAG = 16;
const key = (password: string, salt: Buffer) => scryptSync(password, salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });

export async function encryptFile(from: string, to: string, password: string) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const header = Buffer.concat([MAGIC, salt, iv]);
  const cipher = createCipheriv('aes-256-gcm', key(password, salt), iv).setAAD(header);
  await writeFile(to, header, { mode: 0o600 });
  await pipeline(createReadStream(from), cipher, createWriteStream(to, { flags: 'a' }));
  await appendFile(to, cipher.getAuthTag());
}

/** Fails, leaving no output, on a wrong password or a file that was changed or cut short. */
export async function decryptFile(from: string, to: string, password: string) {
  const header = Buffer.alloc(HEADER);
  const tag = Buffer.alloc(TAG);
  const file = await open(from, 'r');
  let size: number;
  try {
    size = (await file.stat()).size;
    if (size <= HEADER + TAG) throw new Error('Not a backup file: it is too short.');
    await file.read(header, 0, HEADER, 0);
    await file.read(tag, 0, TAG, size - TAG);
  } finally {
    await file.close();
  }
  if (!header.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('Not a backup file.');
  const salt = header.subarray(MAGIC.length, MAGIC.length + 16);
  const decipher = createDecipheriv('aes-256-gcm', key(password, salt), header.subarray(MAGIC.length + 16)).setAAD(header).setAuthTag(tag);
  try {
    await pipeline(createReadStream(from, { start: HEADER, end: size - TAG - 1 }), decipher, createWriteStream(to, { mode: 0o600 }));
  } catch {
    await rm(to, { force: true });
    throw new Error('Cannot decrypt: wrong BKP_PASSWORD, or the file is damaged or was changed.');
  }
}
