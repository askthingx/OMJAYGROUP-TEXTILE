'use client';

import { CheckCheck, Shield, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useT } from '@/components/ui/language-provider';
import { card } from '@/components/ui/styles';
import { allRights, PERMISSION_GRID, permsFor, toggleRight, type Permission, type Perms } from '@/lib/permissions';
import { cn } from '@/lib/utils';

const rights = PERMISSION_GRID.flatMap((group) => group.rights);
type Group = (typeof PERMISSION_GRID)[number];

/** Ticks or unticks a whole row, one right at a time so the rules between rights still hold. */
const setGroup = (current: Perms, group: Group, on: boolean) =>
  group.rights.reduce((next, r) => (next[r.key] === on ? next : toggleRight(next, r.key)), current);

export function PermissionGrid({ granted }: { granted: Permission[] }) {
  const t = useT();
  const [perms, setPerms] = useState(() => permsFor('user', granted));
  const count = rights.filter((r) => perms[r.key]).length;

  return (
    <section className={cn(card, '!p-0')}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Shield aria-hidden className="size-4 text-muted-foreground" />
          {t('rights')}
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">{count} / {rights.length}</span>
        </h3>
        <div className="flex items-center gap-1">
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setPerms(allRights(true))}>
            <CheckCheck className="mr-1 h-3.5 w-3.5" />{t('selectAll')}
          </Button>
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setPerms(allRights(false))}>
            <X className="mr-1 h-3.5 w-3.5" />{t('clearAll')}
          </Button>
        </div>
      </div>

      <div className="divide-y divide-border">
        {PERMISSION_GRID.map((group) => {
          const on = group.rights.filter((r) => perms[r.key]).length;
          const full = on === group.rights.length;
          return (
            <div key={group.title} role="group" aria-label={t(group.title)} className="grid gap-2 px-4 py-3 sm:grid-cols-[13rem_minmax(0,1fr)] sm:items-center">
              <label className="flex cursor-pointer items-center gap-2.5">
                <Checkbox
                  checked={full ? true : on > 0 ? 'indeterminate' : false}
                  onCheckedChange={() => setPerms((current) => setGroup(current, group, !full))}
                />
                <span className="text-sm font-semibold">{t(group.title)}</span>
                <span className="text-xs tabular-nums text-muted-foreground">{on}/{group.rights.length}</span>
              </label>
              <div className="flex flex-wrap gap-2">
                {group.rights.map((right) => (
                  <label
                    key={right.key}
                    className={cn(
                      'flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 transition-colors',
                      perms[right.key] ? 'border-primary/40 bg-primary/5' : 'border-border hover:bg-muted/50',
                    )}
                  >
                    <Checkbox
                      name="permissions" value={right.permission} checked={perms[right.key]}
                      onCheckedChange={() => setPerms((current) => toggleRight(current, right.key))}
                    />
                    <span className="text-xs sm:text-sm">{t(right.label)}</span>
                  </label>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
