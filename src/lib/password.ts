import { createHash, timingSafeEqual } from 'node:crypto';

export const MIN_PASSWORD_LENGTH = 8;

const digest = (value: string) => createHash('sha256').update(value).digest();

/** Compares in constant time, so the answer does not leak how much of a guess was right. */
export const samePassword = (given: string, stored: string) => timingSafeEqual(digest(given), digest(stored));
