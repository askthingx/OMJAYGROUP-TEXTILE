import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Icon } from '@/components/ui/icons';
import { PageHeader } from '@/components/ui/page-header';
import { button, card, ghost } from '@/components/ui/styles';
import { ImageFolderCard } from '@/components/users/image-folder-card';
import { UserDialog } from '@/components/users/user-dialog';
import { UserForm } from '@/components/users/user-form';
import { UserList } from '@/components/users/user-list';
import { rightsOver } from '@/lib/access-rules';
import { getContext } from '@/lib/context';
import { getT } from '@/lib/language';
import { imageFolderSettings } from '@/services/image-folder.service';
import { listDeletedUsers, listUsers, permissionsOf, viewablePassword } from '@/services/user.service';
import { restoreUser } from './actions';

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ edit?: string; rights?: string; restore?: string }> }) {
  const { user, isManager } = await getContext();
  if (!isManager) redirect('/');
  const t = await getT();

  const list = await listUsers(user);
  const { edit, rights, restore } = await searchParams;
  const editable = (id?: string) => list.find((u) => u.id === id && rightsOver(user, u).edit);
  const editing = editable(edit);
  // Nobody edits their own rights.
  const authorizing = editable(rights === user.id ? undefined : rights);

  if (authorizing) {
    return (
      <>
        <PageHeader title={`${t('authorization')}: ${authorizing.name}`} back="/users" />
        <UserForm editing={authorizing} canResetPassword={rightsOver(user, authorizing).resetPassword} currentPassword={await viewablePassword(user, authorizing)} granted={await permissionsOf(authorizing.id)} />
      </>
    );
  }

  const deleted = user.role === 'super_admin' ? await listDeletedUsers() : [];
  const folder = user.role === 'super_admin' ? await imageFolderSettings() : null;

  return (
    <>
      <PageHeader
        title={t('usersRights')}
        subtitle={`${list.length} ${t('people')}`}
        action={
          <Link href="/users?edit=new" className={`${button} gap-1.5`}>
            <Icon name="plus" /> {t('addUser')}
          </Link>
        }
      />
      {restore === 'duplicate' && <p role="alert" className="font-medium text-destructive">{t('duplicate')}</p>}

      <UserList actor={{ id: user.id, role: user.role, isBaseAdmin: user.isBaseAdmin }} users={list} />

      {folder && <ImageFolderCard {...folder} />}

      {deleted.length > 0 && (
        <details className={card}>
          <summary className="cursor-pointer font-semibold">{t('deletedUsers')} ({deleted.length})</summary>
          <ul className="mt-3 divide-y divide-border">
            {deleted.map((u) => (
              <li key={u.id} className="flex items-center justify-between gap-3 py-2">
                <span>{u.name} <span className="text-xs text-muted-foreground">{u.email ?? u.mobile}</span></span>
                <form action={restoreUser}>
                  <input type="hidden" name="id" value={u.id} />
                  <button className={ghost}>{t('restore')}</button>
                </form>
              </li>
            ))}
          </ul>
        </details>
      )}

      {(editing || edit === 'new') && (
        <UserDialog
          key={editing?.id ?? 'new'}
          editing={editing}
          canResetPassword={!editing || rightsOver(user, editing).resetPassword}
          own={editing?.id === user.id}
          currentPassword={editing ? await viewablePassword(user, editing) : undefined}
          granted={editing ? await permissionsOf(editing.id) : []}
        />
      )}
    </>
  );
}
