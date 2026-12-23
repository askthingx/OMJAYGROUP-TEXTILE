import { redirect } from 'next/navigation';
import { SettingsForm } from '@/components/settings/settings-form';
import { PageHeader } from '@/components/ui/page-header';
import { getContext } from '@/lib/context';
import { getT } from '@/lib/language';

export default async function SettingsPage() {
  const { settings, isManager } = await getContext();
  if (!isManager) redirect('/');
  const t = await getT();
  return (
    <>
      <PageHeader title={t('settings')} subtitle={t('settingsSubtitle')} />
      <SettingsForm settings={settings} t={t} />
    </>
  );
}
