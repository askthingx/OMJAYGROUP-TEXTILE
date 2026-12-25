import { saveSettings } from '@/app/(app)/settings/actions';
import { ActionForm } from '@/components/ui/action-form';
import { Field } from '@/components/ui/field';
import { card } from '@/components/ui/styles';
import type { settings as settingsTable } from '@/db/schema';
import { DEFAULT_NAME } from '@/lib/brand';
import type { translator } from '@/lib/i18n';

export function SettingsForm({ settings, t, canRename }: { settings: typeof settingsTable.$inferSelect | null; t: ReturnType<typeof translator>; canRename: boolean }) {
  return (
    <section className={card}>
      <ActionForm action={saveSettings} submitLabel={t('save')} className="grid gap-3 sm:grid-cols-2">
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
  );
}
