'use server';

import { revalidatePath } from 'next/cache';
import { getContext } from '@/lib/context';
import * as settingsService from '@/services/settings.service';
import { invalid, type FormState } from '@/validators/common';
import { settingsInput } from '@/validators/settings';

export async function saveSettings(_state: FormState, data: FormData): Promise<FormState> {
  const { user, isManager } = await getContext();
  if (!isManager) return { error: 'denied' };
  // Only the super admin renames the business; anyone else's save keeps the name as it is.
  const sent = Object.fromEntries(data);
  if (user.role !== 'super_admin') sent.companyName = await settingsService.companyName();
  const parsed = settingsInput.safeParse(sent);
  if (!parsed.success) return invalid(parsed.error);
  await settingsService.saveSettings(user.id, parsed.data);
  revalidatePath('/', 'layout');
  return { ok: true };
}
