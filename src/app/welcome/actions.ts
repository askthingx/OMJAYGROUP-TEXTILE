'use server';

import { redirect } from 'next/navigation';
import { getContext } from '@/lib/context';
import * as accountService from '@/services/account.service';
import { firstPasswordInput } from '@/validators/account';
import { invalid, type FormState } from '@/validators/common';

export async function choosePassword(_state: FormState, data: FormData): Promise<FormState> {
  const { user } = await getContext();
  if (user.role === 'user') redirect('/');
  const parsed = firstPasswordInput.safeParse(Object.fromEntries(data));
  if (!parsed.success) return invalid(parsed.error);
  const result = await accountService.changeFirstPassword(user.id, parsed.data.currentPassword, parsed.data.newPassword);
  if (result !== 'ok') return { error: 'invalid', fields: { currentPassword: result } };
  redirect('/');
}

export async function skipPassword() {
  const { user } = await getContext();
  await accountService.keepPassword(user.id);
  redirect('/');
}

