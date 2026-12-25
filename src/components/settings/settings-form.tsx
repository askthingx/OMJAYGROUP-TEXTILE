'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { saveSettings } from '@/app/(app)/settings/actions';
import { LoginPicture, savePicture, type PicturePick } from '@/components/settings/login-picture';
import { ActionForm } from '@/components/ui/action-form';
import { useT } from '@/components/ui/language-provider';
import { Field } from '@/components/ui/field';
import { card } from '@/components/ui/styles';
import type { settings as settingsTable } from '@/db/schema';
import { DEFAULT_NAME } from '@/lib/brand';

export function SettingsForm({ settings, canRename, pictureVersion }: { settings: typeof settingsTable.$inferSelect | null; canRename: boolean; /** Only the super admin gets the picture card. */ pictureVersion: number | null }) {
  const t = useT();
  const router = useRouter();
  const [pick, setPick] = useState<PicturePick>(null);
  const [busy, setBusy] = useState(false);

  async function saveChosen() {
    if (!pick) return;
    setBusy(true);
    const problem = await savePicture(pick);
    setBusy(false);
    if (problem) { toast.error(t(problem === 'tooBig' ? 'pictureTooBig' : 'pictureNotImage')); return; }
    toast.success(t('pictureSaved'));
    setPick(null);
    router.refresh();
  }

  return (
    <>
    <section className={card}>
      <ActionForm action={saveSettings} submitLabel={t('saveChanges')} submitTo="settings-actions" also={{ changed: pick !== null && !busy, save: saveChosen }} className="grid gap-3 sm:grid-cols-2">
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
    </>
  );
}
