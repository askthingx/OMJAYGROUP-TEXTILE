'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { AppHeader } from '@/components/work/header';
import { NavBar } from '@/components/work/nav-bar';
import { AccessDenied } from '@/components/ui/access-denied';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useApp } from '@/components/work/provider';
import { initialsOf } from '@/lib/sections';
import { PartyFormDialog, type Party } from '@/components/work/party-dialogs';
import { DesignFormDialog, type Design } from '@/components/work/design-dialogs';
import { PartyList } from '@/components/work/party-list';
import { DesignList } from '@/components/work/design-list';
import { FabricFormDialog, type Fabric } from '@/components/work/fabric-dialog';
import { FabricList } from '@/components/work/fabric-list';
import { JobworkerFormDialog, type Jobworker } from '@/components/work/jobworker-dialog';
import { JobworkerList } from '@/components/work/jobworker-list';
import { PAGE_COLUMN } from '@/components/work/ui-bits';

type TabId = 'party' | 'design' | 'fabric' | 'jobwork';

/**
 * Master Setting: the Client, Design, Fabric and Jobwork lists, as a page of their own (not pop-ups). `?tab=` picks which one
 * opens first. Fabric and Jobwork follow the Design rights. 
 */
function MastersInner() {
  const router = useRouter();
  const search = useSearchParams();
  const { hasAccess, perms, companyName, t } = useApp();

  const [partyForm, setPartyForm] = useState<{ open: boolean; editing: Party | null }>({ open: false, editing: null });
  const [designForm, setDesignForm] = useState<{ open: boolean; editing: Design | null }>({ open: false, editing: null });
  const [fabricForm, setFabricForm] = useState<{ open: boolean; editing: Fabric | null }>({ open: false, editing: null });
  const [jobForm, setJobForm] = useState<{ open: boolean; editing: Jobworker | null }>({ open: false, editing: null });
  const [refreshKey, setRefreshKey] = useState(0);
  const bump = () => setRefreshKey((k) => k + 1);

  const tabs = [
    { id: 'party' as const, label: t('parties'), visible: perms.can_view_party },
    { id: 'design' as const, label: t('designs'), visible: perms.can_view_design },
    { id: 'fabric' as const, label: t('fabrics'), visible: perms.can_view_design },
    { id: 'jobwork' as const, label: t('jobwork'), visible: perms.can_view_design },
  ].filter((x) => x.visible);

  const avatarText = initialsOf(companyName);
  const subtitle = t('masters');
  // The common navbar's three in-page tabs route back to the main shell (with that tab remembered).
  const goMain = (id: 'dashboard' | 'overview' | 'refinish') => {
    try { sessionStorage.setItem('work-tab', id); } catch { /* storage blocked */ }
    router.push('/');
  };

  if (!hasAccess || tabs.length === 0) {
    return (
      <div className="tx-page flex min-h-screen flex-col bg-background">
        <AppHeader title={companyName} subtitle={subtitle} avatarText={avatarText} />
        <AccessDenied />
      </div>
    );
  }

  const asked = search.get('tab');
  const tab: TabId = tabs.some((x) => x.id === asked) ? (asked as TabId) : tabs[0].id;
  const go = (id: TabId) => router.replace(`/masters?tab=${id}`);

  return (
    <div className="tx-page flex min-h-screen flex-col overflow-x-clip bg-background">
      <AppHeader
        title={companyName}
        subtitle={subtitle}
        avatarText={avatarText}
        subBar={<NavBar active="masters" onSelectTab={goMain} />}
      />
      <div className={PAGE_COLUMN}>
        {/* Masters' own sub-tabs sit below the common navbar — the data for the chosen one opens underneath. */}
        {/* On a phone the four fit on ONE line (each shares the width); on desktop they take their natural width. */}
        <div className="flex gap-0.5 border-b sm:gap-1">
          {tabs.map(({ id, label }) => (
            <Button
              key={id} variant="ghost" onClick={() => go(id)}
              className={cn(
                'flex-1 rounded-none border-b-2 px-1 py-2.5 h-auto text-xs font-medium whitespace-nowrap sm:flex-none sm:px-4 sm:py-2 sm:text-sm',
                tab === id ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
            </Button>
          ))}
        </div>
        {tab === 'party' ? (
          <PartyList refreshKey={refreshKey} onAdd={() => setPartyForm({ open: true, editing: null })} onEdit={(p) => setPartyForm({ open: true, editing: p })} />
        ) : tab === 'design' ? (
          <DesignList refreshKey={refreshKey} onAdd={() => setDesignForm({ open: true, editing: null })} onEdit={(d) => setDesignForm({ open: true, editing: d })} />
        ) : tab === 'fabric' ? (
          <FabricList refreshKey={refreshKey} onAdd={() => setFabricForm({ open: true, editing: null })} onEdit={(f) => setFabricForm({ open: true, editing: f })} />
        ) : (
          <JobworkerList refreshKey={refreshKey} onAdd={() => setJobForm({ open: true, editing: null })} onEdit={(j) => setJobForm({ open: true, editing: j })} />
        )}
      </div>

      <PartyFormDialog open={partyForm.open} onOpenChange={(o) => setPartyForm((s) => ({ ...s, open: o }))} editing={partyForm.editing} onSaved={bump} />
      <DesignFormDialog open={designForm.open} onOpenChange={(o) => setDesignForm((s) => ({ ...s, open: o }))} editing={designForm.editing} onSaved={bump} />
      <FabricFormDialog open={fabricForm.open} onOpenChange={(o) => setFabricForm((s) => ({ ...s, open: o }))} editing={fabricForm.editing} onSaved={bump} />
      <JobworkerFormDialog open={jobForm.open} onOpenChange={(o) => setJobForm((s) => ({ ...s, open: o }))} editing={jobForm.editing} onSaved={bump} />
    </div>
  );
}

export default function MastersPage() {
  return (
    <Suspense fallback={<div className="flex h-48 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}>
      <MastersInner />
    </Suspense>
  );
}
