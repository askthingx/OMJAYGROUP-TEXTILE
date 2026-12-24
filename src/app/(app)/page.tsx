'use client';

import type { StepGroup } from '@/lib/permissions';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { BarChart3, LayoutGrid, Loader2, Plus, RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import { AppHeader } from '@/components/work/header';
import { NavBar } from '@/components/work/nav-bar';
import { Command, type CommandGroup, type CommandItem } from '@/components/work/command';
import { AccessDenied } from '@/components/ui/access-denied';
import { Button } from '@/components/ui/button';
import { useApp } from '@/components/work/provider';
import { canSeeAnyChallan } from '@/lib/permissions';
import { initialsOf, sectionDef, homeFor } from '@/lib/sections';
import { WorkerStation } from '@/components/work/worker-station';
import { PartyFormDialog, type Party } from '@/components/work/party-dialogs';
import { DesignFormDialog, type Design } from '@/components/work/design-dialogs';
import { ChallanFormDialog } from '@/components/work/challan-form-dialog';
import { DashboardTab } from '@/components/work/dashboard-tab';
import { OverviewTab } from '@/components/work/overview-tab';
import { RefinishTab, type RefinishFormMode } from '@/components/work/refinish-tab';
import { RefinishStation } from '@/components/work/refinish-station';
import { PAGE_COLUMN } from '@/components/work/ui-bits';

type TabId = 'dashboard' | 'overview' | 'refinish';

const subscribeToNothing = () => () => {};
function readSavedTab(): TabId | null {
  try {
    const saved = sessionStorage.getItem('work-tab');
    return saved === 'dashboard' || saved === 'overview' || saved === 'refinish' ? saved : null;
  } catch {
    return null;
  }
}

/**
 * The main page: Overview (cards, stage tiles, every challan) and Refinish. Party /
 * Design / Challan are added from the header buttons; the small list button next to Party and
 * Design opens that master's own page.
 */
export default function HomePage() {
  const router = useRouter();
  const { user, hasAccess, isAdmin, perms, companyName, t, groupName } = useApp();
  // Remember the tab for this browser tab so Back from a challan / party page lands on the same section.
  // The server cannot see this browser's storage, so it draws the default tab and the saved one is applied after.
  const savedTab = useSyncExternalStore(subscribeToNothing, readSavedTab, () => null);
  const [chosenTab, setChosenTab] = useState<TabId | null>(null);
  const pickedTab: TabId = chosenTab ?? savedTab ?? 'dashboard';
  const setTab = (id: TabId) => {
    setChosenTab(id);
    try { sessionStorage.setItem('work-tab', id); } catch { /* storage blocked */ }
  };

  // Quick-add dialogs. `refreshKey` is bumped after any save so the lists reload.
  const [partyForm, setPartyForm] = useState<{ open: boolean; editing: Party | null }>({ open: false, editing: null });
  const [designForm, setDesignForm] = useState<{ open: boolean; editing: Design | null }>({ open: false, editing: null });
  const [challanForm, setChallanForm] = useState(false);
  const [refinishForm, setRefinishForm] = useState<RefinishFormMode | null>(null);
  // The ⌘K command palette.
  const [cmdOpen, setCmdOpen] = useState(false);
  // A floor worker's whole screen wears their department colour (set by the station they are on).
  const [tint, setTint] = useState<string | undefined>();
  const [refreshKey, setRefreshKey] = useState(0);
  const bump = () => setRefreshKey((k) => k + 1);

  // Someone whose only rights are Party / Design (no challan, no step, no refinish) has nothing on this dashboard:
  // send them straight to the Party / Design list they can use.
  const mastersOnly = hasAccess && homeFor(perms, isAdmin).kind === 'none' && (perms.can_view_party || perms.can_view_design);
  useEffect(() => {
    if (mastersOnly) router.replace(`/masters?tab=${perms.can_view_party ? 'party' : 'design'}`);
  }, [mastersOnly, perms.can_view_party, router]);

  // "C" anywhere (not while typing or with the palette open) jumps straight to a new challan — the shortcut shown on the button.
  useEffect(() => {
    if (!perms.can_add_challan) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || cmdOpen) return;
      if (e.key.toLowerCase() !== 'c') return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      e.preventDefault();
      setChallanForm(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [perms.can_add_challan, cmdOpen]);

  // The screens read this browser (saved tab and dates, today), so they are drawn there, not on the server.
  const mounted = useSyncExternalStore(subscribeToNothing, () => true, () => false);

  if (!mounted || mastersOnly) {
    return (
      <div className="flex items-center justify-center h-48">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!hasAccess) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <AppHeader title={companyName} subtitle={user.name} avatarText={initialsOf(companyName)} />
        <AccessDenied />
      </div>
    );
  }

  // Permission-based landing (no roles): a section worker opens straight into their station; everyone
  // else falls through to the overview / refinish tabs below.
  const home = homeFor(perms, isAdmin);
  const isWorker = home.kind === 'section';
  // A refinish-only worker (can act on refinish but can't manage the table) gets their own one-job
  // rose station, just like a step worker. Anyone who can VIEW the refinish list keeps the full table.
  const isRefinishWorker = home.kind === 'refinish' && !perms.can_view_refinish;
  const userName = user.name.trim();
  const monthYear = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const subtitle = home.kind === 'section' && userName
    ? `${userName} · ${groupName(home.section as StepGroup, sectionDef(home.section).labelKey)}`
    : isRefinishWorker && userName
      ? `${userName} · ${t('refinish')}`
      : userName ? `${userName} · ${monthYear}` : monthYear;
  // The brand avatar's initials match the company name in the header.
  const avatarText = initialsOf(companyName);
  const avatarAccent = home.kind === 'section'
    ? sectionDef(home.section).color
    : isRefinishWorker ? sectionDef('refinish').color : undefined;
  // Someone who can only handle refinish has no challan list to look at: skip Overview for them.
  const canOverview = canSeeAnyChallan(perms, isAdmin);
  // The Dashboard (business numbers) is for admins only.
  const canDashboard = isAdmin;
  const tab: TabId = !canOverview && perms.can_view_refinish ? 'refinish' : pickedTab === 'dashboard' && !canDashboard ? 'overview' : pickedTab;
  const canOpenRefinish = perms.can_view_refinish ? () => setTab('refinish') : undefined;

  // The ⌘K palette's commands — already permission-aware, so it only offers what the user may actually do.
  const mastersHref = `/masters?tab=${perms.can_view_party ? 'party' : 'design'}`;
  const canMasters = perms.can_view_party || perms.can_view_design;
  const goItems: CommandItem[] = [
    ...(canDashboard ? [{ id: 'go-dashboard', label: t('dbTab'), Icon: BarChart3, run: () => setTab('dashboard') }] : []),
    ...(canOverview ? [{ id: 'go-overview', label: t('overview'), Icon: LayoutGrid, run: () => setTab('overview') }] : []),
    ...(perms.can_view_refinish ? [{ id: 'go-refinish', label: t('refinish'), Icon: RotateCcw, run: () => setTab('refinish') }] : []),
    ...(canMasters ? [{ id: 'go-masters', label: t('masters'), Icon: SlidersHorizontal, run: () => router.push(mastersHref) }] : []),
  ];
  const createItems: CommandItem[] = [
    ...(perms.can_add_challan ? [{ id: 'new-challan', label: t('addChallan'), Icon: Plus, run: () => setChallanForm(true) }] : []),
    ...(perms.can_add_party ? [{ id: 'new-party', label: t('addParty'), Icon: Plus, run: () => setPartyForm({ open: true, editing: null }) }] : []),
    ...(perms.can_add_design ? [{ id: 'new-design', label: t('addDesign'), Icon: Plus, run: () => setDesignForm({ open: true, editing: null }) }] : []),
  ];
  const commands: CommandGroup[] = [
    { group: t('cmdGoto'), items: goItems },
    { group: t('cmdCreate'), items: createItems },
  ].filter((g) => g.items.length > 0);

  return (
    <div
      className="tx-page flex min-h-screen flex-col overflow-x-clip bg-background"
      style={tint ? { backgroundColor: `color-mix(in oklch, ${tint} 7%, var(--background))` } : undefined}
    >
      <AppHeader
        title={companyName}
        subtitle={subtitle}
        avatarText={avatarText}
        accent={avatarAccent}
        actions={
          <div className="flex items-center gap-2">
            {/* Search / ⌘K — the one way into everything (sections, create, settings). Works on phones too (no shortcut). */}
            <Button size="sm" variant="outline" onClick={() => setCmdOpen(true)} title={`${t('cmdSearch')} (⌘K)`} className="gap-1.5">
              <Search className="h-4 w-4" />
              <span className="hidden md:inline">{t('cmdSearch')}</span>
              <kbd className="hidden rounded border border-border bg-muted px-1 py-0.5 font-mono text-[length:var(--tx-fs-10,10px)] text-muted-foreground md:inline">⌘K</kbd>
            </Button>
            {/* The one primary action stays on the bar; everything else lives in the profile menu. "C" is its shortcut. */}
            {perms.can_add_challan && (
              <Button size="sm" className="hidden gap-1.5 md:inline-flex" onClick={() => setChallanForm(true)} title={`${t('challan')} (C)`}>
                <Plus className="h-4 w-4" />{t('challan')}
                <kbd className="rounded border border-current px-1 py-0.5 font-mono text-[length:var(--tx-fs-10,10px)] opacity-70">C</kbd>
              </Button>
            )}
          </div>
        }
        subBar={isWorker || isRefinishWorker ? undefined : (
          <NavBar active={tab} onSelectTab={setTab} />
        )}
      />
      <div className={PAGE_COLUMN}>
        {isWorker && home.kind === 'section' ? (
          <WorkerStation homeSection={home.section} onTint={setTint} />
        ) : isRefinishWorker ? (
          <RefinishStation onTint={setTint} />
        ) : !canOverview && !perms.can_view_refinish ? (
          <p className="py-16 text-center text-xs text-muted-foreground sm:text-sm">{t('nothingToDo')}</p>
        ) : tab === 'dashboard' ? (
          <DashboardTab reloadKey={refreshKey} onOpenRefinish={canOpenRefinish} />
        ) : tab === 'overview' ? (
          <OverviewTab reloadKey={refreshKey} onOpenRefinish={canOpenRefinish} onAddChallan={perms.can_add_challan ? () => setChallanForm(true) : undefined} />
        ) : (
          <RefinishTab reloadKey={refreshKey} formMode={refinishForm} onFormModeChange={setRefinishForm} />
        )}
      </div>

      <ChallanFormDialog open={challanForm} onOpenChange={setChallanForm} editing={null} onSaved={bump} />
      <PartyFormDialog
        open={partyForm.open}
        onOpenChange={(o) => setPartyForm((s) => ({ ...s, open: o }))}
        editing={partyForm.editing}
        onSaved={bump}
      />
      <DesignFormDialog
        open={designForm.open}
        onOpenChange={(o) => setDesignForm((s) => ({ ...s, open: o }))}
        editing={designForm.editing}
        onSaved={bump}
      />
      <Command open={cmdOpen} onOpenChange={setCmdOpen} commands={commands} />
    </div>
  );
}
