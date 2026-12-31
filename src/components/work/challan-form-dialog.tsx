'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { Check, Loader2, Minus, Plus, Tag, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { errMsg, apiFetch } from '@/lib/api-client';
import { totalSteps } from '@/lib/steps';
import type { Challan } from '@/services/challan.service';
import type { Party } from '@/services/party.service';
import type { Design } from '@/services/design.service';
import type { Fabric } from '@/services/fabric.service';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CATEGORIES, categoryKey } from '@/lib/categories';
import { useApp } from './provider';
import { DesignPhoto } from './design-photo';
import { SearchPicker, type PickerOption } from './search-picker';
import { FormScreen } from './form-screen';
import { NumberField, initialCustomNo } from './number-field';
import { ConfirmDelete } from './confirm-delete';
import { LabelPicker } from './challan-labels';
import { clearDraft, draftKey, readDraft, useDraftWriter } from './use-draft';

/** `custom`: a design typed by name (no photo): `name` is its name, and `designId` stays '' until the challan is saved. */
interface Line { key: number; designId: string; pieces: number; rate: string; fabricId: string; category: string; custom?: boolean; name?: string }
const DEFAULT_PIECES = 10;
let lineKey = 0;
const newLine = (designId = '', pieces = DEFAULT_PIECES, rate = '', fabricId = '', category = ''): Line => ({ key: ++lineKey, designId, pieces, rate, fabricId, category });
const NO_FABRIC = 'none';
const newCustom = (name: string): Line => ({ ...newLine('', DEFAULT_PIECES, ''), custom: true, name });
const num = (n: number) => n.toLocaleString('en-IN');
const money = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
/** Digits with at most one dot and two decimals, as typed. */
const cleanRate = (v: string) => v.replace(/[^\d.]/g, '').replace(/^(\d*\.?\d{0,2}).*$/, '$1');

/**
 * Create or edit a challan, as a full screen (not a pop-up): the number (automatic, or Custom) in the
 * header, the party as a chosen card, then one row per design with big +/- counters, and a pinned
 * "Create challan" with the running total. Parties/designs come from a search box; a design is used once.
 */
export function ChallanFormDialog({ open, onOpenChange, editing, onSaved }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  editing: Challan | null;
  onSaved: () => void;
}) {
  const { t, perms, refreshNumber, steps: stepCfg } = useApp();
  const [parties, setParties] = useState<Party[]>([]);
  const [designs, setDesigns] = useState<Design[]>([]);
  const [fabrics, setFabrics] = useState<Fabric[]>([]);
  const [labelIds, setLabelIds] = useState<string[]>([]);
  const [partyId, setPartyId] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [notes, setNotes] = useState('');
  const [customOn, setCustomOn] = useState(false);
  const [customText, setCustomText] = useState('');
  const [customNo, setCustomNo] = useState<string | null>(null);
  const [date, setDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [freshForm, setFreshForm] = useState(0);
  /** The design row someone tapped X on, waiting for "Yes, remove". */
  const [removing, setRemoving] = useState<Line | null>(null);

  // A new challan keeps what was typed (client, designs, fabric, labels, notes) if the form is closed and opened again.
  type Draft = { partyId: string; notes: string; labelIds: string[]; date: string; customNo: string | null; lines: Line[] };
  const dKey = !editing ? draftKey('challan') : null;
  const armed = useRef(false);
  useEffect(() => {
    if (!open) return;
    if (dKey) armed.current = true;
    const draft = editing ? null : readDraft<Draft>(dKey);
    setPartyId(editing?.party.id ?? '');
    setNotes(editing?.notes ?? '');
    setLabelIds(editing?.labels.map((l) => l.id) ?? []);
    setCustomNo(editing ? editing.challan_no : initialCustomNo('challan'));
    setCustomOn(false); setCustomText('');
    setDate(editing?.challan_date ?? format(new Date(), 'yyyy-MM-dd'));
    setLines(editing ? editing.items.map((i) => ({ ...newLine(i.design_id, i.pieces, i.rate !== null && i.rate !== undefined ? String(i.rate) : '', i.fabric?.id ?? '', String(i.category ?? '')), ...(i.is_custom ? { custom: true, name: i.design_no } : {}) })) : []);
    if (draft) {
      setPartyId(draft.partyId ?? ''); setNotes(draft.notes ?? ''); setLabelIds(draft.labelIds ?? []);
      if (draft.date) setDate(draft.date);
      setCustomNo(draft.customNo ?? null);
      setLines((draft.lines ?? []).map((l) => ({ ...l, category: l.category ?? '', key: ++lineKey })));
    }
    if (!editing) refreshNumber('challan');
    setLoading(true);
    Promise.all([
      apiFetch<{ parties: Party[] }>(`/api/parties${editing ? '' : '?activeOnly=1'}`),
      apiFetch<{ designs: Design[] }>(`/api/designs${editing ? '' : '?activeOnly=1'}`),
      // No fabric list (not allowed, or its table is not there yet) just means no fabric box.
      apiFetch<{ fabrics: Fabric[] }>(`/api/fabrics`).catch(() => ({ fabrics: [] as Fabric[] })),
    ])
      .then(([p, d, f]) => {
        setParties(p.parties); setDesigns(d.designs); setFabrics(f.fabrics);
        // A design that is gone or inactive since the draft was kept is dropped from it.
        if (draft) setLines((ls) => ls.filter((l) => l.custom || d.designs.some((x) => x.id === l.designId)));
      })
      .catch((e) => toast.error(errMsg(e, t('failed'))))
      .finally(() => setLoading(false));
  }, [open, editing, t, refreshNumber, dKey]);
  useDraftWriter(dKey, open, { partyId, notes, labelIds, date, customNo, lines }, armed);

  const partyOptions = useMemo<PickerOption[]>(() => parties.map((p) => ({ id: p.id, label: p.name, sub: p.mobile })), [parties]);
  const designOptions = useMemo<PickerOption[]>(() => designs.map((d) => ({ id: d.id, label: d.design_no, thumbUrl: d.thumbUrl ?? d.photoUrl ?? null })), [designs]);
  const byId = useMemo(() => new Map(designs.map((d) => [d.id, d])), [designs]);
  const party = parties.find((p) => p.id === partyId);

  const setLine = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const used = new Set(lines.map((l) => l.designId).filter(Boolean));
  const totalPieces = lines.reduce((a, l) => a + (l.pieces || 0), 0);
  const totalAmount = lines.reduce((a, l) => (l.rate !== '' ? a + (l.pieces || 0) * (Number(l.rate) || 0) : a), 0);
  const anyRate = lines.some((l) => l.rate !== '');
  const custom = customNo !== null;
  /** Work has started: the designs are fixed (their pieces and rates, the number, party, date and notes still change). */
  const started = !!editing && editing.items.some((i) => i.steps_done > 0);
  /** Designs that finished every step: their pieces are locked. */
  const closed = new Set((editing?.items ?? []).filter((i) => i.steps_done >= totalSteps(stepCfg)).map((i) => i.design_id));
  const canSave = !!partyId && !!date && lines.length > 0 && lines.every((l) => (l.designId || (l.custom && l.name)) && l.pieces > 0 && l.category) && !(custom && !customNo.trim());

  /** A fabric typed in a row's picker that does not exist yet: make it and put it on that row. */
  const addFabric = async (key: number, name: string) => {
    try {
      const made = await apiFetch<Fabric>('/api/fabrics', { method: 'POST', body: JSON.stringify({ name }) });
      setFabrics((fs) => [...fs, made].sort((a, b) => a.name.localeCompare(b.name)));
      setLine(key, { fabricId: made.id });
      return true;
    } catch (e) {
      toast.error(errMsg(e, t('failed')));
      return false;
    }
  };

  /** `another`: after a new challan is saved, keep the form open, empty, for the next one. */
  /** Add a design typed by name: the same name only once on a challan, and never a real design's number. */
  const addCustom = () => {
    const name = customText.replace(/\s+/g, ' ').trim();
    if (!name) return;
    const key = name.toLowerCase();
    if (designs.some((d) => d.design_no.toLowerCase() === key)) { toast.error(t('customIsDesign')); return; }
    if (lines.some((l) => (l.custom ? l.name : byId.get(l.designId)?.design_no)?.toLowerCase() === key)) { toast.error(t('alreadyAdded')); return; }
    setLines((ls) => [...ls, newCustom(name)]);
    setCustomText('');
  };

  const save = async (another = false) => {
    if (!canSave) return;
    setSaving(true);
    try {
      const body = JSON.stringify({
        partyId, notes, challanDate: date, labelIds,
        items: lines.map((l) => ({ ...(l.designId ? { designId: l.designId } : { customName: l.name }), pieces: l.pieces, rate: l.rate === '' ? null : Number(l.rate), fabricId: l.fabricId || null, category: Number(l.category) })),
        ...(!customNo?.trim() || (editing && customNo.trim() === editing.challan_no) ? {} : { challanNo: customNo.trim() }),
      });
      const saved = editing
        ? await apiFetch<Challan>(`/api/challans/${editing.id}`, { method: 'PATCH', body })
        : await apiFetch<Challan>('/api/challans', { method: 'POST', body });
      clearDraft(dKey);
      toast.success(`${t('saved')}: ${saved.challan_no}`);
      onSaved();
      if (another && !editing) {
        // Next challan: new number, same date, nothing else carried over.
        setPartyId(''); setNotes(''); setLines([]); setLabelIds([]); setCustomNo(initialCustomNo('challan')); setCustomOn(false); setCustomText('');
        setFreshForm((n) => n + 1);
        void refreshNumber('challan');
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

  // Progress: party → designs → ready.
  const steps = [!!partyId, lines.length > 0, canSave];


  const footer = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 sm:gap-x-5">
      <div>
        <div className="text-[22px] font-bold leading-none tabular-nums">{num(totalPieces)}</div>
        <div className="text-[length:var(--tx-fs-11,11px)] text-muted-foreground">{t('pieces')}</div>
      </div>
      {anyRate && (
        <div className="min-w-0 max-w-full">
          <div title={money(totalAmount)} className="truncate text-[22px] font-bold leading-none tabular-nums">{money(totalAmount)}</div>
          <div className="text-[length:var(--tx-fs-11,11px)] text-muted-foreground">{t('totalAmount')}</div>
        </div>
      )}
      <span className="flex-1" />
      {!editing && (
        <Button variant="outline" className="h-10 rounded-[14px] px-3 text-sm font-semibold sm:px-5" onClick={() => void save(true)} disabled={saving || loading || !canSave}>
          {t('createAndNew')}
        </Button>
      )}
      <Button className="h-10 min-w-24 rounded-[14px] px-5 text-sm font-semibold sm:min-w-32 sm:px-6" onClick={() => void save()} disabled={saving || loading || !canSave}>
        {saving && <Loader2 className="h-4 w-4 animate-spin" />}{editing ? t('save') : t('create')}
      </Button>
    </div>
  );

  return (
    <FormScreen keepsDraft={!editing} cleanSignal={freshForm} title={editing ? t('editChallan') : t('newChallan')} onClose={() => { if (!saving) onOpenChange(false); }} footer={footer}>
      {/* progress */}
      <div className="mb-3 flex items-center gap-1.5 md:mb-5">
        {steps.map((on, i) => <span key={i} className={cn('h-[5px] flex-1 rounded-full', on ? 'bg-foreground' : 'bg-muted')} />)}
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : (
        <div className="space-y-4 md:space-y-6">
          {/* Number and date share a row from tablet up; they stack on a phone */}
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_200px] sm:items-end">
            <NumberField kind="challan" label={t('challanNumber')} active={open} renaming={!!editing} customNo={customNo} onCustomNoChange={setCustomNo} />
            <div className="space-y-1.5">
              <Label>{t('challanDate')}</Label>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          </div>

          {/* Party */}
          <section>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('party')}</p>
            {party ? (
              <button type="button" onClick={() => setPartyId('')} className="t-shadow-sm flex w-full items-center gap-3 rounded-2xl border-2 border-foreground bg-accent/40 px-3.5 py-3 text-left">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-background text-sm font-bold">{party.name.charAt(0).toUpperCase()}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{party.name}</span>
                  <span className="block truncate text-xs tabular-nums text-muted-foreground">{party.mobile}</span>
                </span>
                <Check className="h-5 w-5 shrink-0 text-foreground" />
              </button>
            ) : (
              <SearchPicker value="" options={partyOptions} onChange={setPartyId} placeholder={t('searchOrPickParty')} emptyText={t('noMatch')} />
            )}
          </section>

          {/* Designs & pieces */}
          <section>
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('designsAndPieces')}</p>
              {!started && (
                <label className="flex cursor-pointer items-center gap-1.5 text-[length:var(--tx-fs-11,11px)] text-muted-foreground">
                  <input type="checkbox" className="h-3.5 w-3.5 cursor-pointer accent-foreground" checked={customOn} onChange={(e) => setCustomOn(e.target.checked)} />
                  {t('custom')}
                </label>
              )}
            </div>
            {lines.length > 0 && (
              <ul className="mb-2 max-h-[17.5rem] space-y-1.5 overflow-y-auto overscroll-contain pr-0.5">
                {lines.map((l) => {
                  const d = byId.get(l.designId);
                  const locked = closed.has(l.designId);
                  return (
                    <li key={l.key} className="t-shadow-sm flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl border border-border bg-card px-2 py-1.5">
                      {l.custom
                        ? <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-border bg-muted text-muted-foreground"><Tag className="h-4 w-4" /></span>
                        : d && <DesignPhoto thumbUrl={d.thumbUrl} photoUrl={d.photoUrl} designNo={d.design_no} className="h-9 w-9 rounded-lg" />}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-bold tabular-nums sm:text-sm">{l.custom ? l.name : d?.design_no ?? '…'}</span>
                        {l.custom && <span className="block text-[length:var(--tx-fs-10,10px)] font-medium text-muted-foreground">{t('custom')}</span>}
                        {locked && <span className="block text-[length:var(--tx-fs-10,10px)] font-medium text-muted-foreground">{t('designDoneLocked')}</span>}
                        {l.rate !== '' && (
                          <span title={`${num(l.pieces || 0)} × ₹${l.rate}`} className="block truncate text-[length:var(--tx-fs-11,11px)] font-bold tabular-nums text-muted-foreground">
                            {money((l.pieces || 0) * (Number(l.rate) || 0))}
                          </span>
                        )}
                      </span>
                      {!started && <button type="button" aria-label="Remove" onClick={() => setRemoving(l)} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted">
                        <X className="h-4 w-4" />
                      </button>}
                      <div className="flex w-full flex-wrap items-center gap-1.5">
                        <div className="flex shrink-0 items-center gap-0.5 rounded-lg bg-muted p-0.5">
                          <button type="button" aria-label="-" disabled={locked} onClick={() => setLine(l.key, { pieces: Math.max(1, l.pieces - 1) })} className="grid h-9 w-9 sm:h-7 sm:w-7 place-items-center rounded-md bg-background text-foreground t-shadow-sm">
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <Input inputMode="numeric" disabled={locked} className="h-9 w-12 sm:h-7 border-0 bg-transparent px-0 text-center text-xs font-bold tabular-nums shadow-none sm:text-sm" value={l.pieces}
                            onFocus={(e) => e.target.select()}
                            // Up / Down arrows add or take one piece (Shift = ten).
                            onKeyDown={(e) => {
                              if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                              e.preventDefault();
                              const by = (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1);
                              setLine(l.key, { pieces: Math.min(1_000_000, Math.max(1, (l.pieces || 0) + by)) });
                            }}
                            onChange={(e) => setLine(l.key, { pieces: Math.min(1_000_000, parseInt(e.target.value.replace(/\D/g, ''), 10) || 0) })} />
                          <button type="button" aria-label="+" disabled={locked} onClick={() => setLine(l.key, { pieces: l.pieces + 1 })} className="grid h-9 w-9 sm:h-7 sm:w-7 place-items-center rounded-md bg-foreground text-background">
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="relative w-24 shrink-0">
                          <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">₹</span>
                          <Input aria-label={t('rate')} inputMode="decimal" className="h-7 pl-5 text-xs font-semibold sm:text-sm tabular-nums" placeholder="0" value={l.rate}
                            onChange={(e) => setLine(l.key, { rate: cleanRate(e.target.value) })} />
                        </div>
                        {/* The fabric of this design, on the same line: only the active ones (the one already chosen stays even if made inactive since). */}
                        {(perms.can_add_design || fabrics.some((f) => f.is_active || f.id === l.fabricId)) && (
                          <div className="w-48 max-w-full">
                            <SearchPicker
                              keepsField inputClassName="h-7 rounded-lg" label={t('fabric')} placeholder={t('pickFabric')} emptyText={t('noMatch')}
                              value={l.fabricId} onChange={(v) => setLine(l.key, { fabricId: v === NO_FABRIC ? '' : v })}
                              options={[...(l.fabricId ? [{ id: NO_FABRIC, label: t('noFabric') }] : []), ...fabrics.filter((f) => f.is_active || f.id === l.fabricId).map((f) => ({ id: f.id, label: f.is_active ? f.name : `${f.name} (${t('inactive')})` }))]}
                              addText={t('add')} onCreate={perms.can_add_design ? (name) => addFabric(l.key, name) : undefined}
                            />
                          </div>
                        )}
                        {/* Required: the form cannot be saved until every design has one. */}
                        <Select value={l.category} onValueChange={(v) => setLine(l.key, { category: v })}>
                          <SelectTrigger className="!h-7 w-44 rounded-lg text-xs sm:text-sm" aria-label={t('category')} aria-required>
                            <SelectValue placeholder={`${t('selectCategory')} *`} />
                          </SelectTrigger>
                          <SelectContent>
                            {CATEGORIES.map((c) => <SelectItem key={c} value={String(c)}>{t(categoryKey(c))}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {started ? (
              <p className="rounded-xl bg-muted/50 p-3 text-xs text-muted-foreground">{t('startedEditHint')}</p>
            ) : customOn ? (
              <div className="flex items-center gap-2">
                <Input
                  className="h-10 flex-1 rounded-xl text-sm" maxLength={40} value={customText} placeholder={t('customName')}
                  onChange={(e) => setCustomText(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); addCustom(); } }}
                />
                <Button type="button" variant="outline" className="h-10 shrink-0 rounded-xl px-4" onClick={addCustom} disabled={!customText.trim()}>
                  <Plus className="h-4 w-4" />{t('add')}
                </Button>
              </div>
            ) : designs.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">{t('noDesignsYet')}</p>
            ) : (
              <SearchPicker value="" options={designOptions} disabledIds={used} onChange={(id) => setLines((ls) => [...ls, newLine(id, DEFAULT_PIECES, '', '', String(byId.get(id)?.category ?? ''))])} placeholder={`+ ${t('searchOrPickDesign')}`} emptyText={t('noMatch')} />
            )}
          </section>

          {/* Labels: coloured tags like Tasks, picked or made here and shown on the challan */}
          <section>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('labels')}</p>
            <LabelPicker value={labelIds} onChange={setLabelIds} />
          </section>

          {/* Notes */}
          <section>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('notes')}</p>
            <Textarea rows={2} className="rounded-xl text-xs sm:text-sm" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </section>
        </div>
      )}
      <ConfirmDelete
        open={!!removing} remove what={removing ? (removing.custom ? removing.name ?? '' : byId.get(removing.designId)?.design_no ?? '') : ''}
        onCancel={() => setRemoving(null)}
        onConfirm={() => { const k = removing?.key; setRemoving(null); if (k !== undefined) setLines((ls) => ls.filter((x) => x.key !== k)); }}
      />
    </FormScreen>
  );
}
