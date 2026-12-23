import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { sessionUser } from '@/services/session.service';
import { readSettings } from '@/services/settings.service';

/** Who is asking and the business settings. Once per request. */
export const getContext = cache(async () => {
  const user = await sessionUser();
  if (!user) redirect('/login');

  return { user, settings: await readSettings(), isManager: user.role !== 'user', askPassword: user.isBaseAdmin && user.promptPasswordChange };
});

export type Context = Awaited<ReturnType<typeof getContext>>;
