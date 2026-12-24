'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getContext } from '@/lib/context';
import * as imageFolderService from '@/services/image-folder.service';
import * as userService from '@/services/user.service';
import { invalid, type FormState } from '@/validators/common';
import { imageFolderInput } from '@/validators/image-folder';
import { userInput } from '@/validators/user';

export async function saveUser(_state: FormState, data: FormData): Promise<FormState> {
  const { user } = await getContext();
  // The super admin's own details are fixed, so only the password is read.
  if (user.role === 'super_admin' && data.get('id') === user.id) {
    const own = userInput.pick({ password: true }).safeParse(Object.fromEntries(data));
    if (!own.success) return invalid(own.error);
    await userService.saveOwnPassword(user, own.data.password);
    redirect('/users');
  }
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
  // Your own name also shows in the header.
  revalidatePath(parsed.data.id === user.id ? '/' : '/users', 'layout');
  redirect('/users');
}

export async function saveImageFolder(_state: FormState, data: FormData): Promise<FormState> {
  const { user } = await getContext();
  if (user.role !== 'super_admin') return { error: 'denied' };
  const parsed = imageFolderInput.safeParse(Object.fromEntries(data));
  if (!parsed.success) return invalid(parsed.error);
  await imageFolderService.saveImageFolder(user.id, parsed.data.outletId);
  revalidatePath('/users');
  return { ok: true };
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
