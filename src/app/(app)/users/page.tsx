import { redirect } from 'next/navigation';
import { PageHeader } from '@/components/ui/page-header';
import { UserDialog } from '@/components/users/user-dialog';
import { UserForm } from '@/components/users/user-form';
import { UserList } from '@/components/users/user-list';
import { rightsOver } from '@/lib/access-rules';
import { getContext } from '@/lib/context';
import { getT } from '@/lib/language';
import { listUsers, permissionsOf, viewablePassword } from '@/services/user.service';

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ edit?: string; rights?: string }> }) {
  const { user, isManager } = await getContext();
  if (!isManager) redirect('/');
  const t = await getT();

  const list = await listUsers(user);
  const { edit, rights } = await searchParams;
  const editable = (id?: string) => list.find((u) => u.id === id && rightsOver(user, u).edit);
  const editing = editable(edit);
  // Nobody edits their own rights.
  const authorizing = editable(rights === user.id ? undefined : rights);

  if (authorizing) {
    return (
      <>
        <PageHeader title={`${t('authorization')}: ${authorizing.name}`} back="/users" />
        <main className="container mx-auto flex flex-col gap-5 px-4 py-4 sm:py-6">
          <UserForm editing={authorizing} canResetPassword={rightsOver(user, authorizing).resetPassword} currentPassword={await viewablePassword(user, authorizing)} granted={await permissionsOf(authorizing.id)} />
        </main>
      </>
    );
  }

  return (
    <>
      <PageHeader title={t('usersRights')} />
      <main className="container mx-auto flex flex-col gap-5 px-4 py-4 sm:py-6">
        <UserList actor={{ id: user.id, role: user.role, isBaseAdmin: user.isBaseAdmin }} users={list} />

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
      </main>
    </>
  );
}
