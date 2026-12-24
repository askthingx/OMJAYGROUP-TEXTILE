/**
 * The copy of a password that whoever may reset it can see again. Signing in never uses it: that is the bcrypt hash.
 * Encrypted with PASSWORD_VIEW_KEY (AES-256-GCM); without the key nothing is kept and nothing is shown.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const viewKey = () => {
  const secret = process.env.PASSWORD_VIEW_KEY?.trim();
  return secret ? createHash('sha256').update(secret).digest() : null;
};

export const passwordViewOn = () => viewKey() !== null;

export function sealPassword(password: string) {
  const key = viewKey();
  if (!key) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(password, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
}

/** Null when it cannot be read: nothing kept, no key, or another key. */
export function openPassword(sealed: string | null | undefined) {
  const key = viewKey();
  if (!key || !sealed) return null;
  try {
    const raw = Buffer.from(sealed, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
