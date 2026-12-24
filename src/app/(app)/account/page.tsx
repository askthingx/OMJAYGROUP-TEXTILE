import { ActionForm } from '@/components/ui/action-form';
import { Field } from '@/components/ui/field';
import { PageHeader } from '@/components/ui/page-header';
import { PasswordField } from '@/components/ui/password-field';
import { card } from '@/components/ui/styles';
import { getContext } from '@/lib/context';
import { getT } from '@/lib/language';
import { accountOf } from '@/services/account.service';
import { saveAccount } from './actions';

export default async function AccountPage() {
  const { user } = await getContext();
  const account = await accountOf(user.id);
  const t = await getT();
  // The super admin's details are fixed; only the password can be changed.
  const fixed = user.role === 'super_admin';

  return (
    <>
      <PageHeader title={t('myAccount')} subtitle={t('accountSubtitle')} />
      <section className={card}>
        <ActionForm action={saveAccount} submitLabel={t('save')} className="grid gap-3 sm:grid-cols-2">
          {fixed ? (
            <>
              <Field label={t('name')} value={account.name} disabled />
              <Field label={t('email')} value={account.email ?? ''} disabled />
              <Field label={t('mobile')} value={account.mobile ?? ''} disabled />
            </>
          ) : (
            <>
              <Field label={t('name')} name="name" defaultValue={account.name} required maxLength={100} />
              <Field label={t('email')} name="email" type="email" defaultValue={account.email ?? ''} required maxLength={150} />
              <Field label={t('mobile')} name="mobile" defaultValue={account.mobile ?? ''} inputMode="numeric" required maxLength={10} />
            </>
          )}
          <PasswordField label={t('currentPassword')} name="currentPassword" autoComplete="current-password" required />
          <PasswordField label={t(fixed ? 'passwordNew' : 'passwordKeep')} name="newPassword" autoComplete="new-password" required={fixed} />
        </ActionForm>
      </section>
    </>
  );
}
