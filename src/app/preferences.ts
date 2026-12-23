'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cookieOptions, LANGUAGE_COOKIE } from '@/lib/cookies';
import { isLanguage, type Language } from '@/lib/i18n';
import { endSession } from '@/services/session.service';

const YEAR = 365 * 24 * 60 * 60;

export async function setLanguage(language: Language) {
  if (isLanguage(language)) (await cookies()).set(LANGUAGE_COOKIE, language, cookieOptions(YEAR));
  revalidatePath('/', 'layout');
}

export async function signOut() {
  await endSession();
  redirect('/login');
}
