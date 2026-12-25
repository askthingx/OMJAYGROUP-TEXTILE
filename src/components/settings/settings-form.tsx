'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { saveImageFolder, saveSettings } from '@/app/(app)/settings/actions';
import { ImageFolderCard } from '@/components/settings/image-folder-card';
import { LoginPicture, savePicture, type PicturePick } from '@/components/settings/login-picture';
import { ActionForm } from '@/components/ui/action-form';
import { useT } from '@/components/ui/language-provider';
import { Field } from '@/components/ui/field';
import { card } from '@/components/ui/styles';
import type { settings as settingsTable } from '@/db/schema';
import { DEFAULT_NAME } from '@/lib/brand';

export function SettingsForm({ settings, canRename, pictureVersion, folder }: { settings: typeof settingsTable.$inferSelect | null; canRename: boolean; /** Only the super admin gets the picture card. */ pictureVersion: number | null; /** Super admin only, like the picture. */ folder: { current: string | null; imported: { id: string; name: string }[] } | null }) {
  const t = useT();
  const router = useRouter();
  const [pick, setPick] = useState<PicturePick>(null);
  const [busy, setBusy] = useState(false);
  const [outletId, setOutletId] = useState(folder?.current ?? '');
  const folderChanged = folder !== null && outletId.trim() !== (folder.current ?? '');

  /** What the header button saves besides the form: the outlet folder and the picture. */
  async function saveChosen() {
    setBusy(true);
    if (folderChanged) {
      const result = await saveImageFolder(outletId);
      if (result === 'ok') { toast.success(t('saved')); setOutletId(outletId.trim()); }
      else toast.error(t(result));
    }
    if (pick) {
      const problem = await savePicture(pick);
      if (problem) toast.error(t(problem === 'tooBig' ? 'pictureTooBig' : 'pictureNotImage'));
      else { toast.success(t('pictureSaved')); setPick(null); }
    }
    setBusy(false);
    router.refresh();
  }

  return (
    <>
    <section className={card}>
      <ActionForm action={saveSettings} submitLabel={t('saveChanges')} submitTo="settings-actions" also={{ changed: (pick !== null || folderChanged) && !busy, save: saveChosen }} className="grid gap-3 sm:grid-cols-2">
        <Field label={t('companyName')} name="companyName" defaultValue={settings?.companyName ?? DEFAULT_NAME} readOnly={!canRename} required maxLength={150} />
        <Field label={t('gstin')} name="gstin" defaultValue={settings?.gstin ?? ''} maxLength={15} />
        <Field label={t('address')} name="address" defaultValue={settings?.address ?? ''} maxLength={500} />
        <Field label={t('phone')} name="phone" defaultValue={settings?.phone ?? ''} inputMode="numeric" maxLength={10} />
        <Field label={t('numberPrefix')} name="numberPrefix" defaultValue={settings?.numberPrefix ?? 'MT'} required maxLength={8} />
        <Field label={t('overdueDays')} name="overdueDays" type="number" defaultValue={settings?.overdueDays ?? 30} required />
        <Field label={t('valueAddDays')} name="valueAddAlertDays" type="number" defaultValue={settings?.valueAddAlertDays ?? 5} required />
        <Field label={t('jobDueDays')} name="jobWorkDueDays" type="number" defaultValue={settings?.jobWorkDueDays ?? 7} required />
      </ActionForm>
    </section>
    {pictureVersion !== null && <LoginPicture version={pictureVersion} pick={pick} onPick={setPick} busy={busy} />}
    {folder && <ImageFolderCard {...folder} value={outletId} onChange={setOutletId} />}
    </>
  );
}
