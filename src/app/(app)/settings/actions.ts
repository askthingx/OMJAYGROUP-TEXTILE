'use server';

import { revalidatePath } from 'next/cache';
import { getContext } from '@/lib/context';
import * as imageFolderService from '@/services/image-folder.service';
import * as settingsService from '@/services/settings.service';
import { invalid, type FormState } from '@/validators/common';
import { imageFolderInput } from '@/validators/image-folder';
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

/** Super admin only: the outlet folder new uploads go under; empty means none. */
export async function saveImageFolder(outletId: string): Promise<'ok' | 'badImageFolder' | 'denied'> {
  const { user } = await getContext();
  if (user.role !== 'super_admin') return 'denied';
  const parsed = imageFolderInput.safeParse({ outletId });
  if (!parsed.success) return 'badImageFolder';
  await imageFolderService.saveImageFolder(user.id, parsed.data.outletId);
  revalidatePath('/settings');
  return 'ok';
}
