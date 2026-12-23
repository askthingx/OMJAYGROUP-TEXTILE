'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Plus, RotateCcw, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { errMsg, apiFetch } from '@/lib/api-client';
import { sectionDef, OK_COLOR } from '@/lib/sections';
import { translateReason, type WorkKey } from '@/lib/i18n';
import type { Refinish } from '@/services/refinish.service';
import { useApp } from './provider';
import { DesignPhoto } from './design-photo';
import { StepDialog } from './step-dialog';
import { RefinishFormDialog } from './refinish-form-dialog';
import { CountTile, EmptyState, ListSkeleton } from './ui-bits';

const rose = sectionDef('refinish').color;

/** The three refinish statuses run received → completed → delivered. */
const NEXT_LABEL: Partial<Record<string, WorkKey>> = { received: 'markCompleted', completed: 'markDelivered' };
const RF_LABEL: Record<string, WorkKey> = { received: 'rfReceived', completed: 'rfCompleted', delivered: 'rfDelivered' };

type Move = { row: Refinish; dir: 'forward' | 'reverse' };

/**
 * The refinish worker's home, in the same one-job-at-a-time language as the step worker's station but
 * in the refinish rose: a coloured band, three status counts, the one piece of returned work to handle
 * next (photos, party, reason, a big "Mark completed / delivered" button), and the PIN. No step bar —
 * refinish is a loop outside the line. A refinish MANAGER (can_view_refinish) gets the full table instead.
 */
export function RefinishStation({ onTint }: { onTint?: (color: string | undefined) => void }) {
  const { perms, t, lang } = useApp();
  const [rows, setRows] = useState<Refinish[]>([]);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);
  const [move, setMove] = useState<Move | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    onTint?.(rose);
    return () => onTint?.(undefined);
  }, [onTint]);

  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setLoading(true);
    try {
      // Everything started from a challan (not a refinish-of-refinish), all statuses: the counts need
      // delivered too, and the one job to do is the oldest that is not yet delivered.
      const list = await apiFetch<{ refinish: Refinish[] }>(`/api/refinish?${new URLSearchParams({ source: 'none' })}`);
      if (seq !== loadSeq.current) return;
      setRows(list.refinish);
    } catch (e) {
      if (seq === loadSeq.current) toast.error(errMsg(e, t('failed')));
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [t]);

  useEffect(() => { void load(); }, [load, version]);

  const received = rows.filter((r) => r.status === 'received').length;
  const completed = rows.filter((r) => r.status === 'completed').length;
  const delivered = rows.filter((r) => r.status === 'delivered').length;

  const queue = rows.filter((r) => r.status !== 'delivered').slice().sort((a, b) => a.created_at.localeCompare(b.created_at));
  const job = queue[0] ?? null;
  const nextLabelKey = job ? NEXT_LABEL[job.status] : undefined;

  const run = async (m: Move, reason: string) => {
    try {
      await apiFetch(`/api/refinish/${m.row.id}/move`, {
        method: 'POST',
        body: JSON.stringify({ dir: m.dir, expected: m.row.status, ...(reason ? { reason } : {}) }),
      });
    } catch (e) {
      if (e instanceof Error && /refresh/i.test(e.message)) reload();
      throw e;
    }
    toast.success(`${t('saved')} ✔`);
    reload();
  };

  const submitMove = async (reason: string) => {
    if (!move) return;
    try {
      await run(move, reason);
    } catch (e) {
      if (e instanceof Error && /refresh/i.test(e.message)) { setMove(null); toast.error(e.message); return; }
      throw e;
    }
    setMove(null);
  };

  const moveTitle = move
    ? move.dir === 'reverse'
      ? `${t('undo')}: ${t(RF_LABEL[move.row.status])}`
      : t(NEXT_LABEL[move.row.status] ?? 'confirm')
    : '';

  return (
    <div className="flex flex-1 flex-col gap-3 pb-6">
      {/* Rose station band */}
      <div className="t-shadow flex items-center gap-2.5 rounded-[16px] px-3.5 py-2.5 text-white" style={{ backgroundColor: rose }}>
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[11px] bg-white/20"><RotateCcw className="h-[18px] w-[18px]" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold leading-tight">{t('refinish')}</p>
          <p className="text-[length:var(--tx-fs-11,11px)] text-white/85">{t('refinishPending')}</p>
        </div>
        {perms.can_add_refinish && (
          <button type="button" onClick={() => setCreateOpen(true)} title={t('addRefinish')} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/20 transition hover:bg-white/30">
            <Plus className="h-[18px] w-[18px]" />
          </button>
        )}
      </div>

      {/* received / completed / delivered */}
      <div className="grid grid-cols-3 gap-2">
        <CountTile value={received} label={t('rfReceived')} accent={rose} />
        <CountTile value={completed} label={t('rfCompleted')} />
        <CountTile value={delivered} label={t('rfDelivered')} accent={OK_COLOR} />
      </div>

      {loading ? (
        <ListSkeleton rows={2} />
      ) : !job ? (
        <EmptyState title={t('nothingToDo')} />
      ) : (
        <div className="t-shadow-sm space-y-3 rounded-[16px] border border-border bg-card p-3">
          <div className="flex items-center gap-2.5">
            <div className="flex shrink-0 gap-1.5">
              {job.items.slice(0, 3).map((i) => (
                <DesignPhoto key={i.design_id} thumbUrl={i.thumbUrl} photoUrl={i.photoUrl} designNo={i.design_no} all={job.items} className="h-12 w-12 rounded-[10px]" />
              ))}
            </div>
            <span className="flex-1" />
            <div className="text-right">
              <div className="num text-[26px] font-bold leading-[0.9]" style={{ color: rose }}>{job.total_pieces}</div>
              <div className="text-[length:var(--tx-fs-10,10px)] text-muted-foreground">{t('pieces')}</div>
            </div>
          </div>

          <div>
            <p className="truncate text-sm font-bold leading-tight">{job.party.name}</p>
            <p className="num truncate text-[length:var(--tx-fs-11,11px)] text-muted-foreground">
              {job.refinish_no} · {job.source ? `${t('fromRefinish')} ${job.source.refinish_no}` : job.challan.challan_no}
            </p>
          </div>

          {job.reason && (
            <div className="rounded-[11px] bg-muted px-3 py-2 text-[length:var(--tx-fs-12,12px)] text-muted-foreground [overflow-wrap:anywhere]">
              ↩ {t('reason')}: {translateReason(job.reason, lang)}
            </div>
          )}

          <div className="flex items-center gap-2">
            {nextLabelKey && perms.can_advance_refinish ? (
              <button
                type="button" onClick={() => setMove({ row: job, dir: 'forward' })} style={{ backgroundColor: rose }}
                className="t-shadow-sm flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-[14px] text-base font-bold text-white transition hover:brightness-95 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/25"
              >
                <Check className="h-[18px] w-[18px] shrink-0" strokeWidth={3} />
                <span className="truncate">{t(nextLabelKey)}</span>
              </button>
            ) : (
              <span className="flex h-11 flex-1 items-center justify-center rounded-[14px] bg-muted text-sm text-muted-foreground">{nextLabelKey ? t(nextLabelKey) : t('allDone')}</span>
            )}
            {job.status !== 'received' && perms.can_reverse_refinish && !job.used_as_source && (
              <Button variant="outline" className="h-11 shrink-0 rounded-[13px] px-3 text-destructive" title={t('undo')} onClick={() => setMove({ row: job, dir: 'reverse' })}>
                <Undo2 className="h-[18px] w-[18px]" />
              </Button>
            )}
          </div>
        </div>
      )}

      <StepDialog
        open={!!move} title={moveTitle} color={rose} icon={RotateCcw} askReason={move?.dir === 'reverse'}
        onClose={() => setMove(null)} onSubmit={submitMove}
      />
      <RefinishFormDialog open={createOpen} mode="challan" editing={null} onOpenChange={setCreateOpen} onSaved={reload} />
    </div>
  );
}

