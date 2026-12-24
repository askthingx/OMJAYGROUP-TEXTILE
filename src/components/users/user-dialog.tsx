'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { saveUser } from '@/app/(app)/users/actions';
import { ActionForm } from '@/components/ui/action-form';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { useT } from '@/components/ui/language-provider';
import { PasswordField } from '@/components/ui/password-field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { fieldLabel, ghost } from '@/components/ui/styles';
import { Switch } from '@/components/ui/switch';
import { ASSIGNABLE_ROLES, ROLE_KEYS, type Role } from '@/lib/access-rules';
import type { Permission } from '@/lib/permissions';
import { useUnsavedGuard } from './use-unsaved-guard';

/** Add or edit a person's details. Rights are on the Authorization screen; the ones held are sent back unchanged. */
export function UserDialog({ editing, canResetPassword, currentPassword, own, granted }: {
  editing?: { id: string; name: string; email: string | null; mobile: string | null; role: Role; isBaseAdmin: boolean; isActive: boolean };
  canResetPassword: boolean;
  /** Filled in behind the dots; null when not known. */
  currentPassword?: string | null;
  /** Your own account: role and status stay. */
  own?: boolean;
  granted: Permission[];
}) {
  const t = useT();
  const router = useRouter();
  const guard = useUnsavedGuard();
  const [active, setActive] = useState(editing?.isActive ?? true);
  // The base admin stays an active admin, and nobody changes their own role or status.
  const locked = Boolean(editing && (own || editing.isBaseAdmin || editing.role === 'super_admin'));
  // The super admin's details are fixed.
  const fixed = editing?.role === 'super_admin';
  return (
    <Dialog open onOpenChange={(open) => { if (!open) guard.leave(() => router.push('/users', { scroll: false })); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(editing ? 'editUser' : 'addUser')}</DialogTitle>
          <DialogDescription>{editing?.name ?? t('userDetails')}</DialogDescription>
        </DialogHeader>
        <ActionForm action={saveUser} submitLabel={t('save')} className="grid gap-3">
          {(save) => (
            <>
              <input ref={guard.field} type="hidden" name="id" value={editing?.id ?? ''} />
              {granted.map((permission) => <input key={permission} type="hidden" name="permissions" value={permission} />)}
              {fixed ? (
                <>
                  <Field label={t('name')} value={editing.name} disabled />
                  <Field label={t('email')} value={editing.email ?? ''} disabled />
                  <Field label={t('mobile')} value={editing.mobile ?? ''} disabled />
                </>
              ) : (
                <>
                  <Field label={t('name')} name="name" defaultValue={editing?.name} required maxLength={100} />
                  <Field label={t('email')} name="email" type="email" defaultValue={editing?.email ?? ''} required maxLength={150} />
                  <Field label={t('mobile')} name="mobile" defaultValue={editing?.mobile ?? ''} inputMode="numeric" required maxLength={10} />
                </>
              )}
              {canResetPassword && (
                <PasswordField label={t(!editing ? 'passwordNew' : currentPassword ? 'password' : 'passwordKeep')} name="password" autoComplete="new-password" required={!editing} defaultValue={currentPassword ?? ''} hint={currentPassword === null ? t('passwordUnknown') : undefined} />
              )}
              <input type="hidden" name="isActive" value={String(locked || active)} />
              {!locked && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className={fieldLabel}>{t('role')}</span>
                    <Select name="role" defaultValue={editing?.role ?? 'user'}>
                      <SelectTrigger aria-label={t('role')} className="w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {ASSIGNABLE_ROLES.map((role) => <SelectItem key={role} value={role}>{t(ROLE_KEYS[role])}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <span className={fieldLabel}>{t('status')}</span>
                    <label className="flex h-9 w-fit cursor-pointer select-none items-center gap-2 text-sm font-semibold">
                      <Switch checked={active} onCheckedChange={setActive} className="data-[state=checked]:bg-[var(--tx-ok)]" />
                      <span className={active ? undefined : 'text-muted-foreground'}>{t(active ? 'active' : 'inactive')}</span>
                    </label>
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2 pt-1 sm:flex sm:justify-end">
                <Link href="/users" scroll={false} className={ghost}>{t('cancel')}</Link>
                <div>{save}</div>
              </div>
            </>
          )}
        </ActionForm>
      </DialogContent>
      {guard.dialog}
    </Dialog>
  );
}
