import { redirect } from 'next/navigation';
import { AuthCard } from '@/components/auth/auth-card';
import { ActionForm } from '@/components/ui/action-form';
import { Field } from '@/components/ui/field';
import { PasswordField } from '@/components/ui/password-field';
import { InstallAppButton } from '@/components/pwa/install-app-button';
import { getT } from '@/lib/language';
import { sessionUser } from '@/services/session.service';
import { companyName } from '@/services/settings.service';
import { signIn } from './actions';

export default async function LoginPage() {
  if (await sessionUser()) redirect('/');
  const t = await getT();

  return (
    <AuthCard title={await companyName()} subtitle={t('signInSubtitle')}>
      <ActionForm requireChange={false} action={signIn} submitLabel={t('signIn')} pendingLabel={t('signingIn')} className="grid gap-3 [&>button[type=submit]]:mt-1 [&>button[type=submit]]:justify-self-stretch">
        <Field label={t('loginId')} name="loginId" numberOrEmail pattern=".*[^0-9].*|[0-9]{10}" title={t('badMobile')} placeholder={t('loginIdHint')} autoComplete="username" noAutofill required maxLength={150} />
        <PasswordField label={t('password')} name="password" placeholder={t('passwordHint')} autoComplete="current-password" noAutofill required />
      </ActionForm>
      <InstallAppButton label={t('installApp')} iosSteps={[t('installIosShare'), t('installIosHome'), t('installIosAdd')]} menuHint={t('installMenu')} />
    </AuthCard>
  );
}
