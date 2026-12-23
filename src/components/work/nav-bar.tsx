'use client';

import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { canSeeAnyChallan } from '@/lib/permissions';
import { useApp } from './provider';

export type Tab = 'dashboard' | 'overview' | 'refinish';
export type NavActive = Tab | 'masters';

/**
 * The one common navbar shared by every work screen (main and Masters), so the shell looks and
 * works the same everywhere. The three in-page tabs are driven by `onSelectTab` (the main page switches
 * state; the Masters page routes back to it). Masters is a dropdown onto its own sub-pages. It's
 * permission-aware, so it only shows what the user may open.
 */
export function NavBar({ active, onSelectTab }: {
  active?: NavActive;
  onSelectTab: (id: Tab) => void;
}) {
  const { perms, isAdmin, t } = useApp();
  const router = useRouter();

  const tabs: { id: Tab; label: string; visible: boolean }[] = [
    { id: 'dashboard', label: t('dbTab'), visible: isAdmin },
    { id: 'overview', label: t('overview'), visible: canSeeAnyChallan(perms, isAdmin) },
    { id: 'refinish', label: t('refinish'), visible: perms.can_view_refinish },
  ];
  const shownTabs = tabs.filter((x) => x.visible);
  const canMasters = perms.can_view_party || perms.can_view_design;
  // The Masters page defaults to the first list the user may see; the other three are switched from its own sub-tab row.
  const mastersHref = `/masters?tab=${perms.can_view_party ? 'party' : 'design'}`;

  const tabCls = (on: boolean) => cn(
    'rounded-none border-b-2 px-3 py-2.5 h-auto text-xs font-medium whitespace-nowrap shrink-0 sm:px-4 sm:py-2 sm:text-sm',
    on ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
  );

  return (
    <div className="flex items-center gap-0.5 border-b -mb-px overflow-x-auto no-scrollbar sm:gap-1">
      {shownTabs.map(({ id, label }) => (
        <Button key={id} variant="ghost" onClick={() => onSelectTab(id)} className={tabCls(active === id)}>{label}</Button>
      ))}
      {canMasters && (
        <Button variant="ghost" onClick={() => router.push(mastersHref)} className={tabCls(active === 'masters')}>{t('masters')}</Button>
      )}
    </div>
  );
}
