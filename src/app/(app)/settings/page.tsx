import { redirect } from 'next/navigation';
import { SettingsForm } from '@/components/settings/settings-form';
import { PageHeader } from '@/components/ui/page-header';
import { getContext } from '@/lib/context';
import { getT } from '@/lib/language';
import { imageFolderSettings } from '@/services/image-folder.service';
import { loginImageVersion } from '@/services/login-image.service';

export default async function SettingsPage() {
  const { user, settings, isManager } = await getContext();
  if (!isManager) redirect('/');
  const t = await getT();
  return (
    <>
      <PageHeader title={t('settings')} actionsId="settings-actions" />
      <main className="container mx-auto grid max-w-6xl items-start gap-6 px-4 py-4 sm:py-6 lg:grid-cols-2">
        <SettingsForm settings={settings} canRename={user.role === 'super_admin'} pictureVersion={user.role === 'super_admin' ? await loginImageVersion() : null} folder={user.role === 'super_admin' ? await imageFolderSettings() : null} />
      </main>
    </>
  );
}
