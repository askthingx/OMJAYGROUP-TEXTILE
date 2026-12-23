'use server';

import { redirect } from 'next/navigation';
import { signInWithPassword } from '@/services/auth.service';
import { credentials } from '@/validators/auth';
import type { FormState } from '@/validators/common';

export async function signIn(_state: FormState, data: FormData): Promise<FormState> {
  const parsed = credentials.safeParse(Object.fromEntries(data));
  if (!parsed.success) return { error: 'badLogin' };
  const result = await signInWithPassword(parsed.data.loginId, parsed.data.password);
  if (result !== 'ok') return { error: result };
  redirect('/');
}
