import { redirect } from 'next/navigation';
import { AuthCard } from '@/components/auth/auth-card';
import { ExportDataButton } from '@/components/legacy-import/export-data-button';
import { ActionForm } from '@/components/ui/action-form';
import { Field } from '@/components/ui/field';
import { PasswordField } from '@/components/ui/password-field';
import { InstallAppButton } from '@/components/pwa/install-app-button';
import { getT } from '@/lib/language';
import { importAvailable } from '@/services/legacy-import';
import { sessionUser } from '@/services/session.service';
import { companyName } from '@/services/settings.service';
import { signIn } from './actions';

export default async function LoginPage() {
  if (await sessionUser()) redirect('/');
  const t = await getT();

  return (
    <>
      {/* One-time copy of the old app's data; gone once marked done, or with LEGACY_DATABASE_URL removed. */}
      {(await importAvailable()) && <div className="fixed right-4 top-4 z-10"><ExportDataButton /></div>}
      <AuthCard title={await companyName()} subtitle={t('signInSubtitle')}>
        <ActionForm requireChange={false} action={signIn} submitLabel={t('signIn')} pendingLabel={t('signingIn')} className="grid gap-3 [&>button[type=submit]]:mt-1 [&>button[type=submit]]:justify-self-stretch">
          <Field label={t('loginId')} name="loginId" numberOrEmail pattern=".*[^0-9].*|[0-9]{10}" title={t('badMobile')} placeholder={t('loginIdHint')} autoComplete="username" noAutofill required maxLength={150} />
          <PasswordField label={t('password')} name="password" placeholder={t('passwordHint')} autoComplete="current-password" noAutofill required />
        </ActionForm>
        <InstallAppButton label={t('installApp')} iosHint={t('installIos')} menuHint={t('installMenu')} />
      </AuthCard>
    </>
  );
}
