import { compare, hash } from 'bcryptjs';

export const MIN_PASSWORD_LENGTH = 8;

/** Passwords are stored only as bcrypt hashes, the same kind the old app made, so its users keep theirs. */
export const hashPassword = (password: string) => hash(password, 10);

/** Compared against when there is no such account, so a wrong login takes as long as a wrong password. */
const NOBODY = '$2b$10$CwTycUXWue0Thq9StjUM0uJ8.5pN0WjnCq8DPd0XJQkq5pDqy7c1e';

export async function samePassword(given: string, stored: string | undefined) {
  const matches = await compare(given, stored ?? NOBODY);
  return Boolean(stored) && matches;
}
