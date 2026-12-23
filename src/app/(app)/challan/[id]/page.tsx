'use client';

import { isFinished, shownProgress, stepGroup } from '@/lib/steps';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ChevronLeft, Eye, Info, MoreVertical, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { sectionDef, OK_COLOR } from '@/lib/sections';
import { errMsg, apiFetch } from '@/lib/api-client';
import type { Challan } from '@/services/challan.service';
import { useApp } from '@/components/work/provider';
import { ChallanAge, LATE_CARD, isValueAddLate, money } from '@/components/work/challan-age';
import { ChallanLabels } from '@/components/work/challan-labels';
import { cn } from '@/lib/utils';
import { DesignLines } from '@/components/work/design-lines';
import { DesignSwitch } from '@/components/work/design-switch';
import { ChallanJourney } from '@/components/work/challan-journey';
import { CountUp } from '@/components/work/ui-flow';
import { SECTION_ICON } from '@/components/work/process-bar';
import { StepDialog } from '@/components/work/step-dialog';
import { HistoryDialog } from '@/components/work/history-dialog';
import { RemarkDialog } from '@/components/work/remark-dialog';
import { ChallanFormDialog } from '@/components/work/challan-form-dialog';
import { ConfirmDelete } from '@/components/work/confirm-delete';
import { ChallanStatus } from '@/components/work/challan-status';
import type { ChallanAction } from '@/components/work/challan-card';
import { jobGroupOfStep } from '@/lib/jobwork';

/**
 * The dedicated challan page (replaces the old inline dropdown). A calm top bar (back · number · stage ·
 * menu), a summary card, then the whole 10-step / 5-department journey, each step updatable right here
 *. Reached by tapping any challan on the dashboard.
 */
export default function ChallanDetailPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = params?.id;
  const { alerts, perms, isAdmin, t, steps: cfg, stepName } = useApp();

  const [challan, setChallan] = useState<Challan | null>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);

  const [view, setView] = useState<string | null>(null); // null = All designs, else a design id
  const [action, setAction] = useState<ChallanAction | null>(null);
  const [historyStep, setHistoryStep] = useState<{ stepNo: number | null; designNo?: string | null } | null>(null);
  const [editing, setEditing] = useState<Challan | null>(null);
  const [remarkFor, setRemarkFor] = useState<{ stepNo: number; current: string } | null>(null);
  const [toDelete, setToDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    if (!id) return;
    const seq = ++loadSeq.current;
    setLoading(true);
    try {
      const c = await apiFetch<Challan>(`/api/challans/${id}`);
      if (seq !== loadSeq.current) return;
      // An answer from before the per-design change has no per-design fields: read it as "every design at the challan's step".
      setChallan({
        ...c,
        items: c.items.map((i) => ({ ...i, steps_done: i.steps_done ?? c.steps_done, reverse_counts: i.reverse_counts ?? {}, remarks: i.remarks ?? {} })),
      });
    } catch (e) {
      if (seq === loadSeq.current) { setChallan((cur) => (cur && cur.id === id ? cur : null)); toast.error(errMsg(e, t('failed'))); }
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [id, t]);

  useEffect(() => { void load(); }, [load, version]);

  const run = async (a: ChallanAction, reason: string, jobWorkerId?: string | null) => {
    try {
      // The step those designs are at: one design's own count, or the slowest level for "All".
      const at = a.designId ? a.challan.items.find((i) => i.design_id === a.designId)?.steps_done ?? 0 : a.challan.steps_done;
      await apiFetch(`/api/challans/${a.challan.id}/move`, {
        method: 'POST',
        body: JSON.stringify({ dir: a.dir, expected: at, ...(a.designId ? { designId: a.designId } : {}), ...(reason ? { reason } : {}), ...(jobWorkerId ? { jobWorkerId } : {}) }),
      });
    } catch (e) {
      if (e instanceof Error && /refresh/i.test(e.message)) reload();
      throw e;
    }
    toast.success(`${t('saved')} ✔`);
    reload();
  };

  const saveRemark = async (remark: string) => {
    if (!remarkFor || !challan) return;
    try {
      await apiFetch(`/api/challans/${challan.id}/remark`, {
        method: 'PATCH',
        body: JSON.stringify({ stepNo: remarkFor.stepNo, remark, ...(viewId ? { designId: viewId } : {}) }),
      });
    } catch (e) {
      toast.error(errMsg(e, t('failed')));
      throw e;
    }
    toast.success(`${t('saved')} ✔`);
    reload();
  };

  const submitAction = async (reason: string, jobWorkerId?: string | null) => {
    if (!action) return;
    try {
      await run(action, reason, action.jobWorkerId !== undefined ? action.jobWorkerId : jobWorkerId);
    } catch (e) {
      if (e instanceof Error && /refresh/i.test(e.message)) { setAction(null); toast.error(e.message); return; }
      throw e;
    }
    setAction(null);
  };

  const confirmDelete = async () => {
    if (!challan) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/challans/${challan.id}`, { method: 'DELETE' });
      toast.success(t('deletedDone'));
      setToDelete(false);
      router.push('/');
    } catch (e) {
      toast.error(errMsg(e, t('failed')));
      setToDelete(false);
    } finally {
      setDeleting(false);
    }
  };

  const actionTitle = action
    ? `${action.dir === 'reverse' ? `${t('undo')}: ` : ''}${stepName(action.stepNo)}`
    : '';
  // Which design the step is for (on a challan with 2+ designs), on its own line under the title.
  const actionFor = action && action.challan.items.length > 1
    ? action.designId ? action.challan.items.find((i) => i.design_id === action.designId)?.design_no ?? '' : t('allDesigns')
    : '';
  // The department the step actually being confirmed belongs to — not
  // `sec` below (that's the NEXT forward step, which can be the wrong
  // department for a reverse on the last step of a group). Gives the PIN
  // dialog its own round icon + colour, same as the overview tiles and the
  // journey's own department headers, instead of the plain icon-less card
  // it showed before.
  const actionSec = action ? sectionDef(stepGroup(cfg, action.stepNo)) : null;

  const done = challan?.steps_done ?? 0;
  const finished = isFinished(cfg, done);
  // A design picked earlier that is gone after a reload falls back to "All".
  const viewId = challan && challan.items.length > 1 && challan.items.some((i) => i.design_id === view) ? view : null;
  const viewDone = viewId ? challan?.items.find((i) => i.design_id === viewId)?.steps_done ?? 0 : done;
  const canHistory = isAdmin || perms.can_view_challan;
  const prog = shownProgress(cfg, viewDone);
  const pct = Math.round((prog.done / prog.total) * 100);
  const canEdit = perms.can_edit_challan && !(done > 0 && !!challan?.has_refinish);
  const hasMenu = canHistory || canEdit || perms.can_delete_challan;

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-background">
      <div className="tx-header sticky top-0 z-20">
        <div className="mx-auto flex w-full max-w-lg items-center gap-2 px-3 py-2.5 md:max-w-2xl lg:max-w-4xl">
        <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0 text-muted-foreground" onClick={() => router.push('/')} aria-label={t('overview')}>
          <ChevronLeft className="h-5 w-5" />
        </Button>
        <div className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="num min-w-0 truncate text-xs font-bold leading-tight sm:text-sm">{challan?.challan_no ?? '…'}</span>
            {challan?.notes && (
              <Popover>
                <PopoverTrigger asChild>
                  <button type="button" title={t('notes')} aria-label={t('notes')} className="inline-grid h-5 w-5 shrink-0 place-items-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground">
                    <Eye className="h-3.5 w-3.5" />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-64 max-w-[calc(100vw-2rem)]">
                  <p className="mb-1 text-xs font-semibold text-foreground">{t('notes')}</p>
                  <p className="text-xs font-normal text-muted-foreground [overflow-wrap:anywhere]">{challan.notes}</p>
                </PopoverContent>
              </Popover>
            )}
          </span>
          {challan && <p className="truncate text-[length:var(--tx-fs-11,11px)] text-muted-foreground">{challan.party.name}</p>}
        </div>
        {challan && <ChallanStatus challan={challan} />}
        {challan && hasMenu && (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0 text-muted-foreground" aria-label={t('actions')}><MoreVertical className="h-5 w-5" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {canHistory && <DropdownMenuItem onClick={() => setHistoryStep({ stepNo: null })}><Info className="mr-2 h-4 w-4" />{t('history')}</DropdownMenuItem>}
              {canEdit && <DropdownMenuItem onClick={() => setEditing(challan)}><Pencil className="mr-2 h-4 w-4" />{t('edit')}</DropdownMenuItem>}
              {perms.can_delete_challan && (
                <DropdownMenuItem className="text-destructive" disabled={challan.has_refinish && !isAdmin} onClick={() => setToDelete(true)}>
                  <Trash2 className="mr-2 h-4 w-4" />{t('delete')}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        </div>
      </div>

      {/* Capped at `max-w-lg` on mobile — that's the real target, keep it
          exactly as is. On a wide desktop viewport that same cap left most
          of the screen as dead blank space either side of a narrow phone-
          width card, so it grows on larger breakpoints instead — still one
          centered column, just a wider one, not a layout redesign. */}
      <div className="mx-auto w-full max-w-lg flex-1 px-3 py-3 md:max-w-2xl lg:max-w-4xl">
        {loading && !challan ? (
          <p className="py-16 text-center text-xs text-muted-foreground sm:text-sm">{t('loading')}</p>
        ) : !challan ? (
          <p className="py-16 text-center text-xs text-muted-foreground sm:text-sm">{t('notFound')}</p>
        ) : (
          <div className="space-y-3">
            <div className={cn('tx-glass t-shadow rounded-[20px] p-3.5 md:p-4', isValueAddLate(cfg, challan, alerts.valueAddDays) && LATE_CARD)}>
              {challan.labels.length > 0 && <ChallanLabels labels={challan.labels} className="mb-2.5" />}
              {/* Top line: total pieces + total price only — the per-design photos live in the rows below. */}
              <div className="flex items-end justify-between gap-3">
                <span className="flex items-baseline gap-1.5">
                  <span className="text-[30px] font-bold leading-[0.9] md:text-[34px]"><CountUp value={challan.total_pieces} /></span>
                  <span className="text-xs font-medium text-muted-foreground">{t('pieces')}</span>
                </span>
                {isAdmin && challan.total_amount !== null && (
                  <span className="num text-lg font-bold md:text-xl">{money(challan.total_amount)}</span>
                )}
              </div>
              <DesignLines items={challan.items} variant="list" className="mt-3" />
              <div className="mt-3 flex items-center gap-2.5">
                <div className="h-2 flex-1 overflow-hidden rounded-full" style={{ backgroundColor: 'var(--tx-track)' }}>
                  <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${pct}%`, backgroundImage: `linear-gradient(90deg, color-mix(in oklch, ${OK_COLOR} 55%, transparent), ${OK_COLOR})`, boxShadow: `0 0 10px -3px ${OK_COLOR}` }} />
                </div>
                <span className="num text-[length:var(--tx-fs-11,11px)] font-semibold text-muted-foreground">{prog.done} / {prog.total}</span>
              </div>
              <p className="mt-2 text-[length:var(--tx-fs-11,11px)] text-muted-foreground"><ChallanAge date={challan.challan_date} finished={finished} /> · <span className="num">{challan.challan_date}</span></p>
            </div>

            {challan.items.length > 1 && <DesignSwitch items={challan.items} value={viewId} onChange={setView} />}
            <ChallanJourney challan={challan} designId={viewId} onAction={setAction} onEditRemark={(stepNo, current) => setRemarkFor({ stepNo, current })} onStepHistory={(_c, stepNo) => setHistoryStep({ stepNo, designNo: challan.items.find((i) => i.design_id === viewId)?.design_no ?? null })} />
          </div>
        )}
      </div>

      <StepDialog
        open={!!action} title={actionTitle} askReason={action?.dir === 'reverse'} jobGroup={action?.dir === 'forward' && action.jobWorkerId === undefined ? jobGroupOfStep(cfg, action.stepNo) : null}
        icon={actionSec ? SECTION_ICON[actionSec.key] : undefined} color={actionSec?.color}
        info={actionFor ? <p className="text-center text-sm font-semibold tabular-nums">{actionFor}</p> : undefined}
        onClose={() => setAction(null)} onSubmit={submitAction}
      />
      <RemarkDialog
        open={!!remarkFor} title={remarkFor ? stepName(remarkFor.stepNo) : ''} initial={remarkFor?.current ?? ''}
        onClose={() => setRemarkFor(null)} onSave={saveRemark}
      />
      <HistoryDialog
        open={!!historyStep} onClose={() => setHistoryStep(null)} kind="challan" stepNo={historyStep?.stepNo ?? null} designNo={historyStep?.designNo ?? null}
        id={challan?.id ?? null} title={challan?.challan_no ?? ''}
      />
      <ChallanFormDialog open={!!editing} onOpenChange={(o) => { if (!o) setEditing(null); }} editing={editing} onSaved={reload} />
      <ConfirmDelete open={toDelete} what={challan?.challan_no ?? ''} busy={deleting} onCancel={() => setToDelete(false)} onConfirm={confirmDelete} />
    </div>
  );
}
