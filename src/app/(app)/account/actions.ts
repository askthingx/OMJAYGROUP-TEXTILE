'use server';

import { revalidatePath } from 'next/cache';
import { getContext } from '@/lib/context';
import * as accountService from '@/services/account.service';
import { accountInput, firstPasswordInput } from '@/validators/account';
import { invalid, type FormState } from '@/validators/common';

export async function saveAccount(_state: FormState, data: FormData): Promise<FormState> {
  const { user } = await getContext();
  // The super admin may change only their password; anything else sent is ignored.
  if (user.role === 'super_admin') {
    const password = firstPasswordInput.safeParse(Object.fromEntries(data));
    if (!password.success) return invalid(password.error);
    const changed = await accountService.changeFirstPassword(user.id, password.data.currentPassword, password.data.newPassword);
    return changed === 'ok' ? { ok: true } : { error: 'invalid', fields: { currentPassword: changed } };
  }
  const parsed = accountInput.safeParse(Object.fromEntries(data));
  if (!parsed.success) return invalid(parsed.error);
  const result = await accountService.updateAccount(user.id, parsed.data);
  if (result === 'wrongPassword') return { error: 'invalid', fields: { currentPassword: result } };
  if (result !== 'ok') return { error: 'invalid', fields: { [result === 'emailUsed' ? 'email' : 'mobile']: result } };
  revalidatePath('/', 'layout');
  return { ok: true };
}
