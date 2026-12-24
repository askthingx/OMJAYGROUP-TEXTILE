import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { closeDb, db } from '../src/db';
import { settings, users } from '../src/db/schema';
import { hashPassword } from '../src/lib/password';
import { sealPassword } from '../src/lib/password-view';
import { loginMobile, name, optional, password } from '../src/validators/common';

const email = z.string().trim().toLowerCase().pipe(z.email());
const input = z.object({
  SUPER_ADMIN_NAME: name,
  // The server may set another; without one, this is the super admin's sign-in.
  SUPER_ADMIN_EMAIL: z.preprocess((value) => value || 'admin@thing.com', email),
  // Needed for a new account; an older one without a number gets it filled in.
  SUPER_ADMIN_MOBILE: optional(loginMobile),
  SUPER_ADMIN_PASSWORD: password,
});

/**
 * Creates the one super admin, who adds the admins in the app. Runs before every `npm run dev`, so an
 * account that is already there (found by its email) is left exactly as it is, password included.
 */
async function main() {
  // The setup values may be removed once the account exists.
  if (!['SUPER_ADMIN_NAME', 'SUPER_ADMIN_EMAIL', 'SUPER_ADMIN_PASSWORD'].some((key) => process.env[key])) {
    console.log('Seed skipped: no SUPER_ADMIN_* values set.');
    return;
  }
  const env = input.parse(process.env);

  await db.transaction(async (tx) => {
    const [sameEmail] = await tx.select({ id: users.id, role: users.role, mobile: users.mobile }).from(users)
      .where(and(eq(sql`lower(${users.email})`, env.SUPER_ADMIN_EMAIL), isNull(users.deletedAt)));
    const [superAdmin] = await tx.select({ id: users.id }).from(users).where(eq(users.role, 'super_admin'));
    const mobile = env.SUPER_ADMIN_MOBILE;
    const mobileTaken = mobile ? (await tx.select({ id: users.id }).from(users)
      .where(and(eq(users.mobile, mobile), isNull(users.deletedAt)))).some((u) => u.id !== sameEmail?.id) : false;
    if (mobileTaken) console.warn('SUPER_ADMIN_MOBILE already belongs to another account.');
    if (sameEmail?.role === 'super_admin') {
      if (mobile && !sameEmail.mobile && !mobileTaken) {
        await tx.update(users).set({ mobile }).where(eq(users.id, sameEmail.id));
        console.log('Super admin mobile number added.');
      } else {
        console.log('Super admin already there.');
      }
    } else if (sameEmail) {
      console.warn('Super admin not added: SUPER_ADMIN_EMAIL already belongs to another account.');
    } else if (superAdmin) {
      console.warn('Super admin not added: there is already one with a different email.');
    } else if (!mobile || mobileTaken) {
      console.warn('Super admin not added: set SUPER_ADMIN_MOBILE to an unused 10 digit number.');
    } else {
      await tx.insert(users).values({ name: env.SUPER_ADMIN_NAME, email: env.SUPER_ADMIN_EMAIL, mobile, password: await hashPassword(env.SUPER_ADMIN_PASSWORD), passwordReadable: sealPassword(env.SUPER_ADMIN_PASSWORD), role: 'super_admin', promptPasswordChange: false });
      console.log('Super admin created.');
    }
    await tx.insert(settings).values({ companyName: 'Om Jay Creation' }).onConflictDoNothing();
  });
  console.log('Seed complete.');
}

main()
  .catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; })
  .finally(closeDb);
