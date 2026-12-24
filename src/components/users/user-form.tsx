'use client';

import Link from 'next/link';
import { ShieldCheck, UserRound } from 'lucide-react';
import { saveUser } from '@/app/(app)/users/actions';
import { ActionForm } from '@/components/ui/action-form';
import { Field } from '@/components/ui/field';
import { PasswordField } from '@/components/ui/password-field';
import { useT } from '@/components/ui/language-provider';
import { card, fieldLabel, ghost } from '@/components/ui/styles';
import { ASSIGNABLE_ROLES, ROLE_KEYS, type Role } from '@/lib/access-rules';
import type { Permission } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import { PermissionGrid } from './permission-grid';
import { useUnsavedGuard } from './use-unsaved-guard';

function Choice({ label, name, value, options }: { label: string; name: string; value: string; options: { value: string; label: string }[] }) {
  return (
    <fieldset className="min-w-0">
      <legend className={fieldLabel}>{label}</legend>
      <div className="flex rounded-lg border border-border p-0.5">
        {options.map((option) => (
          <label key={option.value} className="flex h-6 flex-1 cursor-pointer items-center justify-center whitespace-nowrap rounded-md px-1 text-[11px] font-semibold text-muted-foreground has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:outline-2 has-focus-visible:outline-ring">
            <input type="radio" name={name} value={option.value} defaultChecked={option.value === value} className="sr-only" />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Shown in place of the rights grid for an admin, who has every right. */
function AllRights({ className, text }: { className?: string; text: string }) {
  return (
    <div className={cn(card, 'flex-col items-center justify-center gap-3 py-16 text-center', className)}>
      <ShieldCheck aria-hidden className="size-10 text-[var(--tx-ok)]" />
      <p className="text-sm font-semibold">{text}</p>
    </div>
  );
}

export function UserForm({ editing, canResetPassword, currentPassword, granted }: {
  editing?: { id: string; name: string; email: string | null; mobile: string | null; role: Role; isBaseAdmin: boolean; isActive: boolean };
  canResetPassword: boolean;
  currentPassword?: string | null;
  granted: Permission[];
}) {
  const t = useT();
  const guard = useUnsavedGuard();
  // The base admin stays an active admin, so those two cannot be changed.
  const locked = Boolean(editing && (editing.isBaseAdmin || editing.role === 'super_admin'));
  return (
    // Details take 30% and rights 70% on wide screens; they stack on narrow ones.
    <>
      <ActionForm
        key={editing?.id ?? 'new'}
        action={saveUser}
        submitLabel={t('save')}
        className="group grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,7fr)] lg:items-start"
      >
        {(save) => (
          <>
            <input ref={guard.field} type="hidden" name="id" value={editing?.id ?? ''} />

            <section className={cn(card, 'space-y-3 lg:sticky lg:top-3')}>
              <h3 className="flex items-center gap-2 border-b border-border pb-3 text-sm font-semibold">
                <UserRound aria-hidden className="size-4 text-muted-foreground" />{t('userDetails')}
              </h3>
              <Field label={t('name')} name="name" defaultValue={editing?.name} required maxLength={100} />
              <Field label={t('email')} name="email" type="email" defaultValue={editing?.email ?? ''} required maxLength={150} />
              <Field label={t('mobile')} name="mobile" defaultValue={editing?.mobile ?? ''} inputMode="numeric" required maxLength={10} />
              {canResetPassword && (
                <PasswordField label={t(!editing ? 'passwordNew' : currentPassword ? 'password' : 'passwordKeep')} name="password" autoComplete="new-password" required={!editing} defaultValue={currentPassword ?? ''} hint={currentPassword === null ? t('passwordUnknown') : undefined} />
              )}
              {locked ? <input type="hidden" name="isActive" value="true" /> : (
                <div className="grid grid-cols-2 gap-2">
                  <Choice label={t('role')} name="role" value={editing?.role ?? 'user'} options={ASSIGNABLE_ROLES.map((role) => ({ value: role, label: t(ROLE_KEYS[role]) }))} />
                  <Choice label={t('status')} name="isActive" value={String(editing?.isActive ?? true)} options={[{ value: 'true', label: t('active') }, { value: 'false', label: t('inactive') }]} />
                </div>
              )}
              <div className="grid grid-cols-2 gap-2 border-t border-border pt-3">
                <Link href="/users" className={`${ghost} w-full`}>{t('cancel')}</Link>
                {save}
              </div>
            </section>

            {locked ? <AllRights className="flex" text={t('adminsHaveAll')} /> : (
              <div className="min-w-0">
                <AllRights className="hidden group-has-[input[value=admin]:checked]:flex" text={t('adminsHaveAll')} />
                <div className="group-has-[input[value=admin]:checked]:hidden">
                  <PermissionGrid granted={granted} />
                </div>
              </div>
            )}
          </>
        )}
      </ActionForm>
      {guard.dialog}
    </>
  );
}
