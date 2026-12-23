import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { LANGUAGE_COOKIE } from './cookies';
import { isLanguage, translator, type Language } from './i18n';

/** The language chosen on this device; English until one is chosen. */
export const getLanguage = cache(async (): Promise<Language> => {
  const chosen = (await cookies()).get(LANGUAGE_COOKIE)?.value;
  return isLanguage(chosen) ? chosen : 'en';
});

export const getT = async () => translator(await getLanguage());
