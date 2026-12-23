'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Check, ChevronLeft, Loader2, Pencil, Plus, Tag, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { LABEL_COLORS, labelColor } from '@/lib/label-colors';
import { cn } from '@/lib/utils';
import { errMsg, apiFetch } from '@/lib/api-client';
import type { Label } from '@/services/label.service';
import { useApp } from './provider';
import { ConfirmDelete } from './confirm-delete';

export type { Label };

/** One coloured label, in the Tasks palette. */
export function LabelChip({ label, onRemove, className }: { label: Label; onRemove?: () => void; className?: string }) {
  const c = labelColor(label.color);
  return (
    <span
      title={label.name}
      className={cn('inline-flex max-w-[9rem] shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[length:var(--tx-fs-11,11px)] font-semibold leading-4', className)}
      style={{ backgroundColor: c.bg, color: c.fg }}
    >
      <span className="truncate">{label.name}</span>
      {onRemove && (
        <button type="button" aria-label={`Remove ${label.name}`} onClick={onRemove} className="-mr-0.5 grid h-3.5 w-3.5 place-items-center rounded-full hover:bg-black/20">
          <X className="h-2.5 w-2.5" />
        </button>
      )}
    </span>
  );
}

/* One switch for every challan on the page, like Trello: the labels show as slim colour bars; a tap on them opens the names, a tap on a name folds them back. */
let namesOn = false;
const nameListeners = new Set<() => void>();
const subscribeNames = (cb: () => void) => { nameListeners.add(cb); return () => { nameListeners.delete(cb); }; };
const readNames = () => namesOn;
const flipNames = () => { namesOn = !namesOn; nameListeners.forEach((f) => f()); };

/**
 * A challan's labels, shown at the top of the challan like Trello: slim coloured bars (a tap shows every name, a tap on a name folds
 * them back into bars). The first three show; a "+N" button opens the rest on a new line below, so a row never grows sideways. Safe
 * inside a clickable row: its own taps do not open the row.
 */
export function ChallanLabels({ labels, max = 3, className }: { labels: Label[]; max?: number; className?: string }) {
  const names = useSyncExternalStore(subscribeNames, readNames, () => false);
  const [more, setMore] = useState(false);
  if (labels.length === 0) return null;
  const head = labels.slice(0, max);
  const rest = labels.slice(max);
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const flip = (e: React.SyntheticEvent) => { e.stopPropagation(); flipNames(); };
  const key = (e: React.KeyboardEvent, fn: (e: React.SyntheticEvent) => void) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(e); } };
  const item = (l: Label) => (names ? (
    <span key={l.id} role="button" tabIndex={0} title={l.name} onClick={flip} onKeyDown={(e) => key(e, flip)} className="cursor-pointer">
      <LabelChip label={l} />
    </span>
  ) : (
    <span
      key={l.id} role="button" tabIndex={0} title={l.name} aria-label={l.name} onClick={flip} onKeyDown={(e) => key(e, flip)}
      className="h-2 w-8 shrink-0 cursor-pointer rounded-full transition hover:opacity-80" style={{ backgroundColor: labelColor(l.color).bg }}
    />
  ));
  return (
    <span className={cn('flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1', names ? 'min-h-[1.375rem]' : 'min-h-4', className)} onClick={stop}>
      {head.map(item)}
      {rest.length > 0 && (
        // A span, not a button: the labels sit inside rows that are buttons themselves.
        <span
          role="button" tabIndex={0} aria-expanded={more} aria-label={`+${rest.length}`} title={more ? '−' : `+${rest.length}`}
          onClick={(e) => { e.stopPropagation(); setMore((v) => !v); }}
          onKeyDown={(e) => key(e, () => setMore((v) => !v))}
          className={cn('inline-flex shrink-0 cursor-pointer items-center rounded-full bg-muted font-bold leading-none text-muted-foreground hover:bg-accent hover:text-foreground', names ? 'h-[1.375rem] px-2 text-[length:var(--tx-fs-11,11px)]' : 'h-4 px-1.5 text-[length:var(--tx-fs-10,10px)]')}
        >
          {more ? '−' : <>+{rest.length}</>}
        </span>
      )}
      {more && <span className="flex w-full flex-wrap items-center gap-1">{rest.map(item)}</span>}
    </span>
  );
}

/** The colour squares (the ten plain hues of the Tasks palette). */
function ColorGrid({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="grid grid-cols-10 gap-1">
      {LABEL_COLORS.filter((c) => !c.key.includes('_')).map((c) => (
        <button
          key={c.key} type="button" aria-label={c.name} aria-pressed={value === c.key} onClick={() => onChange(c.key)}
          className={cn('h-5 w-full rounded', value === c.key && 'ring-2 ring-foreground ring-offset-1')} style={{ backgroundColor: c.bg }}
        />
      ))}
    </div>
  );
}

/**
 * The label box of the challan form: the chosen labels, and a "+ Label" button that opens a list of every label (tick to
 * put it on; the pencil edits its name and colour, or deletes it), a search box that also makes a new one (pick its colour)
 * when nothing matches.
 */
export function LabelPicker({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const { t, perms, isAdmin } = useApp();
  const [labels, setLabels] = useState<Label[]>([]);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');
  const [color, setColor] = useState('blue');
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  /** The label being edited (name and colour as typed so far). */
  const [editing, setEditing] = useState<Label | null>(null);
  const [toDelete, setToDelete] = useState<Label | null>(null);
  const canEdit = isAdmin || perms.can_edit_challan;
  const canDelete = isAdmin || perms.can_delete_challan;

  useEffect(() => {
    setLoading(true);
    apiFetch<{ labels: Label[] }>(`/api/labels`)
      .then((d) => setLabels(d.labels))
      .catch(() => setLabels([])) // the labels table not there yet: the form still works without
      .finally(() => setLoading(false));
  }, []);

  const byId = useMemo(() => new Map(labels.map((l) => [l.id, l])), [labels]);
  const chosen = value.flatMap((id) => { const l = byId.get(id); return l ? [l] : []; });
  const needle = q.trim().toLowerCase();
  const shown = needle ? labels.filter((l) => l.name.toLowerCase().includes(needle)) : labels;
  const exact = labels.some((l) => l.name.toLowerCase() === needle);
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);

  const create = async () => {
    const name = q.trim();
    if (!name || saving) return;
    setSaving(true);
    try {
      const made = await apiFetch<Label>('/api/labels', { method: 'POST', body: JSON.stringify({ name, color }) });
      setLabels((ls) => (ls.some((l) => l.id === made.id) ? ls : [...ls, made]));
      if (!value.includes(made.id)) onChange([...value, made.id]);
      setQ('');
    } catch (e) {
      toast.error(errMsg(e, t('failed')));
    } finally {
      setSaving(false);
    }
  };

  const saveEdit = async () => {
    if (!editing || !editing.name.trim() || saving) return;
    setSaving(true);
    try {
      const done = await apiFetch<Label>(`/api/labels/${editing.id}`, { method: 'PATCH', body: JSON.stringify({ name: editing.name, color: editing.color }) });
      setLabels((ls) => ls.map((l) => (l.id === done.id ? done : l)));
      setEditing(null);
      toast.success(t('saved'));
    } catch (e) {
      toast.error(errMsg(e, t('failed')));
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    const l = toDelete;
    if (!l) return;
    setSaving(true);
    try {
      await apiFetch(`/api/labels/${l.id}`, { method: 'DELETE' });
      setLabels((ls) => ls.filter((x) => x.id !== l.id));
      onChange(value.filter((x) => x !== l.id));
      setToDelete(null);
      setEditing(null);
      toast.success(t('deletedDone'));
    } catch (e) {
      toast.error(errMsg(e, t('failed')));
      setToDelete(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {chosen.map((l) => <LabelChip key={l.id} label={l} className="py-1" onRemove={() => toggle(l.id)} />)}
      <Popover open={open} onOpenChange={(o) => { if (!o && toDelete) return; setOpen(o); if (!o) { setQ(''); setEditing(null); } }}>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" size="sm" className="h-7 rounded-md px-2 text-xs">
            <Tag className="mr-1 h-3.5 w-3.5" />{t('addLabel')}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start" className="w-72 max-w-[calc(100vw-2rem)] space-y-2 p-2"
          // While "Delete this label?" is asked, the picker stays as it is behind it.
          onInteractOutside={(e) => { if (toDelete) e.preventDefault(); }}
        >
          {editing ? (
            <div className="space-y-2">
              <div className="flex items-center gap-1">
                <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label={t('back')} onClick={() => setEditing(null)}><ChevronLeft className="h-4 w-4" /></Button>
                <p className="text-xs font-semibold">{t('editLabel')}</p>
              </div>
              <div className="flex justify-center"><LabelChip label={{ ...editing, name: editing.name || '…' }} className="py-1" /></div>
              <Input
                className="h-9" value={editing.name} maxLength={40} aria-label={t('labelName')} autoFocus
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); void saveEdit(); } }}
              />
              <ColorGrid value={editing.color} onChange={(c) => setEditing({ ...editing, color: c })} />
              <div className="flex items-center gap-2">
                {canDelete && (
                  <Button type="button" variant="outline" size="sm" className="h-8 text-destructive" onClick={() => setToDelete(editing)} disabled={saving}>
                    <Trash2 className="mr-1 h-4 w-4" />{t('delete')}
                  </Button>
                )}
                <Button type="button" size="sm" className="ml-auto h-8 min-w-20" onClick={() => void saveEdit()} disabled={saving || !editing.name.trim()}>
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : t('save')}
                </Button>
              </div>
            </div>
          ) : (
            <>
              <Input
                className="h-9" value={q} maxLength={40} placeholder={t('searchLabels')} onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); if (!exact && q.trim()) void create(); } }}
              />
              <div className="max-h-48 space-y-0.5 overflow-y-auto">
                {loading && <div className="flex justify-center py-3"><Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /></div>}
                {shown.map((l) => {
                  const on = value.includes(l.id);
                  const c = labelColor(l.color);
                  return (
                    <div key={l.id} className="flex items-center gap-1 rounded-md px-1 py-0.5 hover:bg-accent">
                      <button type="button" onClick={() => toggle(l.id)} aria-pressed={on} className="flex min-w-0 flex-1 items-center gap-2 py-0.5">
                        <span className="min-w-0 flex-1 truncate rounded-md px-2 py-1 text-left text-xs font-semibold" style={{ backgroundColor: c.bg, color: c.fg }}>{l.name}</span>
                        {on && <Check className="h-4 w-4 shrink-0" />}
                      </button>
                      {(canEdit || canDelete) && (
                        <button type="button" aria-label={`${t('edit')} ${l.name}`} title={t('edit')} onClick={() => setEditing(l)} className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-background">
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
                {!loading && shown.length === 0 && !needle && <p className="px-2 py-2 text-center text-xs text-muted-foreground">{t('searchLabels')}</p>}
              </div>
              {needle && !exact && (
                <div className="space-y-1.5 border-t pt-2">
                  <p className="text-[length:var(--tx-fs-11,11px)] font-medium text-muted-foreground">{t('pickColor')}</p>
                  <ColorGrid value={color} onChange={setColor} />
                  <Button type="button" size="sm" className="h-8 w-full" onClick={() => void create()} disabled={saving}>
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="mr-1 h-4 w-4" />}{t('createLabel')}: {q.trim()}
                  </Button>
                </div>
              )}
            </>
          )}
        </PopoverContent>
      </Popover>
      <ConfirmDelete
        open={!!toDelete} what={toDelete ? `${toDelete.name}: ${t('deleteLabelHint')}` : ''} busy={saving}
        onCancel={() => setToDelete(null)} onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
