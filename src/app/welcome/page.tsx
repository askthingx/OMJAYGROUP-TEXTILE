import { redirect } from 'next/navigation';
import { AuthCard } from '@/components/auth/auth-card';
import { ActionForm } from '@/components/ui/action-form';
import { PasswordField } from '@/components/ui/password-field';
import { getContext } from '@/lib/context';
import { getT } from '@/lib/language';
import { choosePassword, skipPassword } from './actions';

export default async function WelcomePage() {
  const { user, askPassword } = await getContext();
  if (!askPassword) redirect('/');
  const t = await getT();

  return (
    <AuthCard title={`${t('welcome')}, ${user.name}`} subtitle={t('setPassword')}>
      <ActionForm requireChange={false} action={choosePassword} submitLabel={t('changePassword')} className="grid gap-3 [&>button[type=submit]]:mt-1 [&>button[type=submit]]:justify-self-stretch">
        <PasswordField label={t('currentPassword')} name="currentPassword" autoComplete="current-password" required />
        <PasswordField label={t('passwordNew')} name="newPassword" autoComplete="new-password" required />
      </ActionForm>
      <form action={skipPassword} className="mt-3 text-center">
        <button className="text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">{t('skipForNow')}</button>
      </form>
    </AuthCard>
  );
}
