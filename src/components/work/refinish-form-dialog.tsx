'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Loader2, Minus, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { WorkKey } from '@/lib/i18n';
import { errMsg, apiFetch } from '@/lib/api-client';
import { totalSteps } from '@/lib/steps';
import { sectionDef } from '@/lib/sections';
import type { Challan } from '@/services/challan.service';
import type { Party } from '@/services/party.service';
import type { Refinish } from '@/services/refinish.service';
import { useApp } from './provider';
import { DesignPhoto } from './design-photo';
import { SearchPicker, type PickerOption } from './search-picker';
import { FormScreen, focusSameSlotSoon } from './form-screen';
import { clearDraft, draftKey, readDraft, useDraftWriter } from './use-draft';
import { NumberField, initialCustomNo } from './number-field';
import { ConfirmDelete } from './confirm-delete';

const REASONS: WorkKey[] = ['rfReasonDefect', 'rfReasonDesign', 'rfReasonFinish', 'reasonOther'];
const rose = sectionDef('refinish').color;
const num = (n: number) => n.toLocaleString('en-IN');

const usualPieces = (max: number) => {
  const raw = max * 0.6;
  const nearestTen = Math.round(raw / 10) * 10;
  const picked = nearestTen >= 10 && nearestTen < max ? nearestTen : Math.round(raw);
  return Math.max(1, Math.min(max, picked));
};

export type RefinishFormMode = 'challan' | 'refinish';

interface SourceItem { design_id: string; design_no: string; pieces: number; thumbUrl: string | null; photoUrl: string | null }
interface Source { id: string; no: string; sub: string; items: SourceItem[] }
const STATUS_LABEL = { received: 'rfReceived', completed: 'rfCompleted', delivered: 'rfDelivered' } as const;

/** New / edit refinish — a full screen. Pick the party, the source (a finished challan or an earlier
 *  delivered refinish), why it came back, and which designs + how many pieces. */
export function RefinishFormDialog({ open, mode, onOpenChange, editing, onSaved }: {
  open: boolean;
  mode: RefinishFormMode;
  onOpenChange: (o: boolean) => void;
  editing: Refinish | null;
  onSaved: () => void;
}) {
  const { t, refreshNumber, steps: stepCfg } = useApp();
  const [parties, setParties] = useState<Party[]>([]);
  const [sources, setSources] = useState<Source[]>([]);
  const [partyId, setPartyId] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [customNo, setCustomNo] = useState<string | null>(null);
  const [reasonKey, setReasonKey] = useState<WorkKey | ''>('');
  const [otherReason, setOtherReason] = useState('');
  const [notes, setNotes] = useState('');
  const [loadingSources, setLoadingSources] = useState(false);
  const [saving, setSaving] = useState(false);
  const [freshForm, setFreshForm] = useState(0);
  /** The design someone tapped X on, waiting for "Yes, remove". */
  const [removing, setRemoving] = useState<string | null>(null);
  const reasonTrigger = useRef<HTMLButtonElement>(null);
  const fromRefinish = mode === 'refinish';
  const numberKind = fromRefinish ? 'fromrf' : 'refinish';

  // A new refinish keeps what was typed (client, source, pieces, reason, notes) if the form is closed and opened again.
  type Draft = { partyId: string; sourceId: string; picked: Record<string, number>; reasonKey: WorkKey | ''; otherReason: string; notes: string };
  const dKey = !editing ? draftKey(`refinish-${numberKind}`) : null;
  const armed = useRef(false);
  useEffect(() => {
    if (!open) return;
    if (dKey) armed.current = true;
    setPartyId(editing?.party.id ?? '');
    setSourceId(editing ? (editing.source?.id ?? editing.challan.id) : '');
    setPicked(editing ? Object.fromEntries(editing.items.map((i) => [i.design_id, i.pieces])) : {});
    setSources([]); setCustomNo(editing ? editing.refinish_no : initialCustomNo(numberKind));
    // Editing: the saved reason is shown (one of the usual ones, else under "Other") and can be changed.
    const saved = editing?.reason ?? '';
    const usual = REASONS.find((k) => k !== 'reasonOther' && t(k) === saved);
    setReasonKey(!saved ? '' : usual ?? 'reasonOther'); setOtherReason(saved && !usual ? saved : ''); setNotes(editing?.notes ?? '');
    const draft = editing ? null : readDraft<Draft>(dKey);
    if (draft) {
      setPartyId(draft.partyId ?? ''); setSourceId(draft.sourceId ?? ''); setPicked(draft.picked ?? {});
      setReasonKey(draft.reasonKey ?? ''); setOtherReason(draft.otherReason ?? ''); setNotes(draft.notes ?? '');
    }
    if (!editing) refreshNumber(numberKind);
    apiFetch<{ parties: Party[] }>(`/api/parties?activeOnly=1&readyFor=${fromRefinish ? 'refinish' : 'challan'}`)
      .then((d) => setParties(d.parties))
      .catch((e) => toast.error(errMsg(e, t('failed'))));
  }, [open, editing, fromRefinish, numberKind, refreshNumber, t, dKey]);
  useDraftWriter(dKey, open, { partyId, sourceId, picked, reasonKey, otherReason, notes }, armed);

  useEffect(() => {
    if (!open || !partyId) return;
    let cancelled = false;
    setLoadingSources(true);
    const qs = new URLSearchParams({ partyId, page: '1', pageSize: '500' });
    if (fromRefinish) qs.set('status', 'delivered'); else qs.set('stage', 'delivered');
    const load: Promise<Source[]> = fromRefinish
      ? apiFetch<{ refinish: Refinish[] }>(`/api/refinish?${qs}`).then((d) =>
          d.refinish.filter((r) => r.status === 'delivered' && (!r.used_as_source || r.id === editing?.source?.id))
            .map((r) => ({ id: r.id, no: r.refinish_no, sub: `${r.total_pieces} ${t('pieces')} · ${t(STATUS_LABEL[r.status])}`, items: r.items })))
      : (async () => {
          const rows = (await apiFetch<{ challans: Challan[] }>(`/api/challans?${qs}`)).challans.filter((c) => c.steps_done >= totalSteps(stepCfg));
          const exact = editing && !editing.source
            ? await apiFetch<Challan>(`/api/challans/${editing.challan.id}`).catch(() => null) : null;
          const all = exact && !rows.some((c) => c.id === exact.id) ? [exact, ...rows] : rows;
          return all.map((c): Source => ({ id: c.id, no: c.challan_no, sub: `${c.total_pieces} ${t('pieces')} · ${c.challan_date}`, items: c.items }));
        })();
    load.then((l) => { if (!cancelled) setSources(l); }).catch((e) => { if (!cancelled) toast.error(errMsg(e, t('failed'))); }).finally(() => { if (!cancelled) setLoadingSources(false); });
    return () => { cancelled = true; };
  }, [open, partyId, editing, fromRefinish, t, stepCfg]);

  const partyOptions = useMemo<PickerOption[]>(() => parties.map((p) => ({ id: p.id, label: p.name, sub: p.mobile })), [parties]);
  const sourceOptions = useMemo<PickerOption[]>(() => sources.map((c) => ({ id: c.id, label: c.no, sub: c.sub })), [sources]);
  const party = parties.find((p) => p.id === partyId);
  const source = sources.find((c) => c.id === sourceId);
  const itemOptions = useMemo<PickerOption[]>(() => (source?.items ?? []).map((i) => ({ id: i.design_id, label: i.design_no, sub: `${i.pieces} ${t('pieces')}`, thumbUrl: i.thumbUrl ?? i.photoUrl ?? null })), [source, t]);

  const toggle = (designId: string, max: number, on: boolean) => setPicked((p) => { const n = { ...p }; if (on) n[designId] = usualPieces(max); else delete n[designId]; return n; });
  const setQty = (designId: string, max: number, qty: number) => setPicked((p) => ({ ...p, [designId]: Math.max(1, Math.min(max, qty)) }));

  const reasonValue = reasonKey === 'reasonOther' ? otherReason.trim() : reasonKey ? t(reasonKey) : '';
  const custom = customNo !== null;
  const totalPieces = Object.values(picked).reduce((a, n) => a + n, 0);
  const canSave = !!partyId && !!sourceId && Object.keys(picked).length > 0 && reasonValue.length > 0 && !(custom && !customNo!.trim());

  /** `another`: after a NEW refinish is saved, keep the form open and empty for the next one. */
  const save = async (another = false) => {
    if (!canSave) return;
    const items = Object.entries(picked).map(([designId, pieces]) => ({ designId, pieces }));
    setSaving(true);
    try {
      const body = JSON.stringify({
        partyId, items,
        ...(fromRefinish ? { sourceRefinishId: sourceId } : { challanId: sourceId }),
        ...(!customNo?.trim() || (editing && customNo.trim() === editing.refinish_no) ? {} : { refinishNo: customNo.trim() }),
        reason: reasonValue, notes,
      });
      if (editing) await apiFetch(`/api/refinish/${editing.id}`, { method: 'PATCH', body });
      else await apiFetch('/api/refinish', { method: 'POST', body });
      clearDraft(dKey);
      toast.success(t('saved'));
      onSaved();
      if (another && !editing) {
        setPartyId(''); setSourceId(''); setPicked({}); setSources([]);
        setCustomNo(initialCustomNo(numberKind)); setReasonKey(''); setOtherReason(''); setNotes('');
        setFreshForm((n) => n + 1);
        void refreshNumber(numberKind);
      } else {
        onOpenChange(false);
      }
    } catch (e) {
      toast.error(errMsg(e, t('failed')));
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const title = editing ? `${t('edit')}: ${editing.refinish_no}` : fromRefinish ? t('newRefinishFromRefinish') : t('newRefinish');

  const footer = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div><div className="text-[22px] font-bold leading-none tabular-nums" style={{ color: rose }}>{num(totalPieces)}</div><div className="text-[length:var(--tx-fs-11,11px)] text-muted-foreground">{t('pieces')}</div></div>
      <span className="flex-1" />
      {!editing && (
        <Button variant="outline" className="h-10 rounded-[14px] px-3 text-sm font-semibold sm:px-5" onClick={() => void save(true)} disabled={saving || !canSave}>
          {t('createAndNew')}
        </Button>
      )}
      <Button className="h-10 min-w-24 rounded-[14px] px-5 text-sm font-semibold sm:min-w-32 sm:px-6" onClick={() => void save()} disabled={saving || !canSave}>
        {saving && <Loader2 className="h-4 w-4 animate-spin" />}{editing ? t('save') : t('create')}
      </Button>
    </div>
  );

  const label = 'mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground';

  return (
    <FormScreen keepsDraft={!editing} cleanSignal={freshForm} title={title} onClose={() => { if (!saving) onOpenChange(false); }} footer={footer}>
      <div className="space-y-4 md:space-y-6">
        <NumberField kind={numberKind} label={t('refinishNumber')} active={open} renaming={!!editing} customNo={customNo} onCustomNoChange={setCustomNo} />
        <section>
          <p className={label}>{t('party')}</p>
          {editing ? (
            <div className="rounded-2xl border border-border bg-muted/40 px-3 py-2 text-xs font-semibold sm:px-4 sm:py-3 sm:text-sm">{editing.party.name}</div>
          ) : (
            party ? (
              // Same chosen-party card as the challan form; tap it to pick another party.
              <button type="button" onClick={() => { setPartyId(''); setSourceId(''); setPicked({}); }} className="t-shadow-sm flex w-full items-center gap-3 rounded-2xl border-2 border-foreground bg-accent/40 px-3.5 py-3 text-left">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-background text-sm font-bold">{party.name.charAt(0).toUpperCase()}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{party.name}</span>
                  <span className="block truncate text-xs tabular-nums text-muted-foreground">{party.mobile}</span>
                </span>
                <Check className="h-5 w-5 shrink-0 text-foreground" />
              </button>
            ) : (
              <SearchPicker value="" options={partyOptions} placeholder={t('searchOrPickParty')} emptyText={t('noMatch')} onChange={(id) => { setPartyId(id); setSourceId(''); setPicked({}); }} />
            )
          )}
        </section>

        <section>
          <p className={label}>{fromRefinish ? t('refinish') : t('challan')}</p>
          {editing ? (
            <div className="rounded-2xl border border-border bg-muted/40 px-3 py-2 text-xs font-semibold sm:px-4 sm:py-3 sm:text-sm">{editing.source?.refinish_no ?? editing.challan.challan_no}</div>
          ) : (
            source ? (
              // Chosen challan / refinish as a card, like the party; tap it to pick another.
              <button type="button" onClick={() => { setSourceId(''); setPicked({}); }} className="t-shadow-sm flex w-full items-center gap-3 rounded-2xl border-2 border-foreground bg-accent/40 px-3.5 py-3 text-left">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-background text-sm font-bold">{(fromRefinish ? 'R' : 'C')}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold tabular-nums">{source.no}</span>
                  <span className="block truncate text-xs text-muted-foreground">{source.sub}</span>
                </span>
                <Check className="h-5 w-5 shrink-0 text-foreground" />
              </button>
            ) : (
            <SearchPicker
              value="" options={sourceOptions}
              placeholder={!partyId ? t('selectPartyFirst') : loadingSources ? t('loading') : fromRefinish ? t('searchOrPickRefinish') : t('searchOrPickChallan')}
              emptyText={partyId && !loadingSources ? (fromRefinish ? t('noRefinishForParty') : t('noDeliveredChallans')) : t('noMatch')}
              onChange={(id) => { setSourceId(id); setPicked({}); }}
            />
            )
          )}
        </section>

        {(
          <section>
            <p className={label}>{t('reason')} *</p>
            <Select value={reasonKey} onValueChange={(v) => { setReasonKey(v as WorkKey); if (reasonTrigger.current) focusSameSlotSoon(reasonTrigger.current, true); }}>
              <SelectTrigger ref={reasonTrigger} className="h-9 w-full rounded-xl text-xs sm:text-sm"><SelectValue placeholder={t('reason')} /></SelectTrigger>
              <SelectContent onCloseAutoFocus={(e) => e.preventDefault()}>{REASONS.map((k) => <SelectItem key={k} value={k}>{t(k)}</SelectItem>)}</SelectContent>
            </Select>
            {reasonKey === 'reasonOther' && <Input className="mt-2 h-9 rounded-xl text-xs sm:text-sm" value={otherReason} maxLength={200} onChange={(e) => setOtherReason(e.target.value)} placeholder={t('reason')} />}
          </section>
        )}

        {source && (
          <section>
            <p className={label}>{t('designs')}</p>
            {source.items.some((i) => i.design_id in picked) && (
              <ul className="mb-2.5 max-h-[15rem] space-y-2.5 overflow-y-auto overscroll-contain pr-0.5">
                {source.items.filter((i) => i.design_id in picked).map((i) => (
                  <li key={i.design_id} className="t-shadow-sm flex items-center gap-3 rounded-2xl border border-border bg-card px-3 py-2.5">
                    <DesignPhoto thumbUrl={i.thumbUrl} photoUrl={i.photoUrl} designNo={i.design_no} className="h-12 w-12 rounded-xl" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold tabular-nums">{i.design_no}</p>
                      <p className="text-[length:var(--tx-fs-10,10px)] text-muted-foreground">{t('maxPieces')} {i.pieces}</p>
                    </div>
                    <div className="flex items-center gap-1 rounded-xl bg-muted p-1">
                      <button type="button" aria-label="-" onClick={() => setQty(i.design_id, i.pieces, picked[i.design_id] - 1)} className="t-shadow-sm grid h-9 w-9 place-items-center rounded-lg bg-background"><Minus className="h-4 w-4" /></button>
                      <Input inputMode="numeric" className="h-9 w-14 border-0 bg-transparent px-0 text-center text-sm font-bold tabular-nums shadow-none" value={picked[i.design_id]}
                        onFocus={(e) => e.target.select()}
                        // Up / Down arrows add or take one piece (Shift = ten).
                        onKeyDown={(e) => {
                          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                          e.preventDefault();
                          setQty(i.design_id, i.pieces, picked[i.design_id] + (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1));
                        }}
                        onChange={(e) => setQty(i.design_id, i.pieces, parseInt(e.target.value.replace(/\D/g, ''), 10) || 1)} />
                      <button type="button" aria-label="+" onClick={() => setQty(i.design_id, i.pieces, picked[i.design_id] + 1)} className="grid h-9 w-9 place-items-center rounded-lg bg-foreground text-background"><Plus className="h-4 w-4" /></button>
                    </div>
                    <button type="button" aria-label="Remove" onClick={() => setRemoving(i.design_id)} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button>
                  </li>
                ))}
              </ul>
            )}
            <SearchPicker value="" options={itemOptions} disabledIds={new Set(Object.keys(picked))} onChange={(id) => { const it = source.items.find((x) => x.design_id === id); if (it) toggle(id, it.pieces, true); }} placeholder={`+ ${t('searchOrPickDesign')}`} emptyText={t('noMatch')} />
          </section>
        )}

        {(
          <section>
            <p className={label}>{t('notes')}</p>
            <Textarea rows={2} className="rounded-xl text-xs sm:text-sm" value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} />
          </section>
        )}
      </div>
      <ConfirmDelete
        open={removing !== null} remove what={source?.items.find((x) => x.design_id === removing)?.design_no ?? ''}
        onCancel={() => setRemoving(null)}
        onConfirm={() => { const d = removing; setRemoving(null); if (d) setPicked((p) => { const n = { ...p }; delete n[d]; return n; }); }}
      />
    </FormScreen>
  );
}
