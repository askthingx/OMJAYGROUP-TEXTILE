'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getContext } from '@/lib/context';
import * as userService from '@/services/user.service';
import { invalid, type FormState } from '@/validators/common';
import { userInput } from '@/validators/user';

export async function saveUser(_state: FormState, data: FormData): Promise<FormState> {
  const { user } = await getContext();
  const parsed = userInput.safeParse({ ...Object.fromEntries(data), permissions: data.getAll('permissions') });
  if (!parsed.success) {
    const state = invalid(parsed.error);
    // A new account also needs a password; say so along with the other fields.
    const noPassword = !data.get('id') && !data.get('password');
    return noPassword ? { ...state, fields: { ...state?.fields, password: 'required' } } : state;
  }
  const result = await userService.saveUser(user, parsed.data);
  if (result === 'passwordRequired') return { error: 'invalid', fields: { password: 'required' } };
  if (result === 'emailUsed') return { error: 'invalid', fields: { email: result } };
  if (result === 'mobileUsed') return { error: 'invalid', fields: { mobile: result } };
  if (result !== 'ok') return { error: result };
  revalidatePath('/users');
  redirect('/users');
}

export async function removeUser(data: FormData) {
  const { user } = await getContext();
  const id = z.uuid().safeParse(data.get('id'));
  if (id.success) await userService.removeUser(user, id.data);
  revalidatePath('/users');
}

export async function restoreUser(data: FormData) {
  const { user } = await getContext();
  const id = z.uuid().safeParse(data.get('id'));
  // A restore is refused when the email or mobile has since been given to someone else.
  const result = id.success ? await userService.restoreUser(user, id.data) : 'denied';
  revalidatePath('/users');
  redirect(result === 'emailUsed' || result === 'mobileUsed' ? '/users?restore=duplicate' : '/users');
}
