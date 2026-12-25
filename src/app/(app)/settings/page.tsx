import { redirect } from 'next/navigation';
import { SettingsForm } from '@/components/settings/settings-form';
import { PageHeader } from '@/components/ui/page-header';
import { getContext } from '@/lib/context';
import { getT } from '@/lib/language';

export default async function SettingsPage() {
  const { user, settings, isManager } = await getContext();
  if (!isManager) redirect('/');
  const t = await getT();
  return (
    <>
      <PageHeader title={t('settings')} />
      <main className="container mx-auto flex flex-col gap-5 px-4 py-4 sm:py-6">
        <SettingsForm settings={settings} t={t} canRename={user.role === 'super_admin'} />
      </main>
    </>
  );
}
