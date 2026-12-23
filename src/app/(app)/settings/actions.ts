'use server';

import { revalidatePath } from 'next/cache';
import { getContext } from '@/lib/context';
import * as settingsService from '@/services/settings.service';
import { invalid, type FormState } from '@/validators/common';
import { settingsInput } from '@/validators/settings';

export async function saveSettings(_state: FormState, data: FormData): Promise<FormState> {
  const { user, isManager } = await getContext();
  if (!isManager) return { error: 'denied' };
  const parsed = settingsInput.safeParse(Object.fromEntries(data));
  if (!parsed.success) return invalid(parsed.error);
  await settingsService.saveSettings(user.id, parsed.data);
  revalidatePath('/', 'layout');
  return { ok: true };
}
