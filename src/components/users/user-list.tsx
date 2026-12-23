'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Pencil, Search, ShieldCheck } from 'lucide-react';
import { Icon } from '@/components/ui/icons';
import { useT } from '@/components/ui/language-provider';
import { ghost, input } from '@/components/ui/styles';
import { rightsOver, ROLE_KEYS, type Account } from '@/lib/access-rules';
import { cn } from '@/lib/utils';
import type { listUsers } from '@/services/user.service';
import { DeleteUser } from './delete-user';

type User = Awaited<ReturnType<typeof listUsers>>[number];

const action = 'grid size-9 place-items-center rounded-lg hover:bg-muted';
const pill = 'inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold';
const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata' });

export function UserList({ actor, users }: { actor: Account; users: User[] }) {
  const t = useT();
  const [search, setSearch] = useState('');

  const term = search.trim().toLowerCase();
  const shown = users.filter((u) => [u.name, u.email, u.mobile, t(ROLE_KEYS[u.role])].some((v) => v?.toLowerCase().includes(term)));

  return (
    <>
      <div className="relative max-w-md">
        <Search aria-hidden className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('searchUsers')} aria-label={t('searchUsers')} className={`${input} !h-10 pl-9`} />
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full min-w-[46rem] text-left text-sm">
          <thead>
            <tr className="border-b border-border [&>th]:px-3 [&>th]:py-3 [&>th]:font-semibold">
              <th>{t('user')}</th>
              <th>{t('mobileShort')}</th>
              <th>{t('role')}</th>
              <th>{t('status')}</th>
              <th>{t('createdOn')}</th>
              <th className="text-right">{t('rowActions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {shown.map((u) => {
              const rights = rightsOver(actor, u);
              return (
                <tr key={u.id} className="hover:bg-muted/40 [&>td]:px-3 [&>td]:py-2">
                  <td>
                    <p className="font-semibold">{u.name}{u.id === actor.id && <span className="ml-1 text-xs font-normal text-muted-foreground">({t('you')})</span>}</p>
                    <p className="text-xs text-muted-foreground">{u.email}</p>
                    {rights.seePassword && (
                      <details className="text-xs">
                        <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-muted-foreground hover:text-foreground">
                          <Icon name="eye" className="size-3.5" />{t('password')}
                        </summary>
                        <code className="ml-2 select-all rounded bg-muted px-2 py-0.5">{u.password}</code>
                      </details>
                    )}
                  </td>
                  <td className="tabular-nums">{u.mobile ?? '—'}</td>
                  <td><span className={cn(pill, 'border border-border uppercase')}>{t(ROLE_KEYS[u.role])}{u.isBaseAdmin && ` · ${t('base')}`}</span></td>
                  <td>
                    <span className={cn(pill, u.isActive ? 'bg-[color-mix(in_oklch,var(--tx-ok)_14%,transparent)] text-[var(--tx-ok)]' : 'bg-destructive/10 text-destructive')}>
                      {t(u.isActive ? 'active' : 'inactive')}
                    </span>
                  </td>
                  <td className="tabular-nums text-muted-foreground">{day.format(u.createdAt)}</td>
                  <td>
                    <div className="flex items-center justify-end gap-2">
                      {rights.edit && (
                        <>
                          <Link href={`/users?edit=${u.id}`} scroll={false} aria-label={`${t('edit')} ${u.name}`} title={t('edit')} className={action}>
                            <Pencil className="size-4" />
                          </Link>
                          <Link href={`/users?rights=${u.id}`} className={`${ghost} gap-1.5`}>
                            <ShieldCheck className="size-4" />{t('authorization')}
                          </Link>
                        </>
                      )}
                      {rights.remove && <DeleteUser id={u.id} name={u.name} />}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {shown.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">{t('noUsersFound')}</p>}
      </div>
    </>
  );
}
