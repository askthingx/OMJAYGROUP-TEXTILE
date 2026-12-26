'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Check, ChevronDown, ImageIcon, Loader2, Plus, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { focusSameSlotSoon } from './form-screen';

const COARSE_QUERY = '(pointer: coarse)';

/** True on a touch screen (no physical keyboard) — used to delay the virtual
 * keyboard until the user explicitly asks to type, see `readOnly` below. */
function useHasCoarsePointer() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(COARSE_QUERY);
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    },
    () => window.matchMedia(COARSE_QUERY).matches,
    () => false,
  );
}

export interface PickerOption {
  id: string;
  label: string;
  /** A second, smaller line (a mobile number, a piece count). Also searched. */
  sub?: string;
  /** When present (even as null) a small photo is shown, so designs are picked by sight. */
  thumbUrl?: string | null;
}

/**
 * Pick one item from a long list. The field IS the search box (click it to open the list, type in
 * it to filter), so there is no second search input inside the panel. Works for 3 items or 300.
 *
 * The list opens in a popover that is drawn above everything (like the app's own Select), so it is
 * never clipped or scrolled inside the pop-up form it sits in.
 *
 * With `onCreate`, a typed name that no option has exactly gets a last "Add <name>" choice.
 */
export function SearchPicker({ value, options, placeholder, emptyText, disabledIds, onChange, onCreate, addText, label, keepsField, className, inputClassName }: {
  value: string;
  options: PickerOption[];
  placeholder: string;
  emptyText: string;
  /** Options that cannot be picked (a design already used in another row). */
  disabledIds?: Set<string>;
  onChange: (id: string) => void;
  /** Makes the typed name and picks it. Resolves false when it could not: the list then stays open. */
  onCreate?: (name: string) => Promise<boolean>;
  /** The word before the typed name in that choice ("Add"). */
  addText?: string;
  /** Name of the field for screen readers. */
  label?: string;
  /** The field stays after a pick (a value in a row), so Enter goes on to the field after it. */
  keepsField?: boolean;
  className?: string;
  inputClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  // On a touch screen, the first tap should only open the list, not the keyboard
  // — `typing` stays false (input `readOnly`) until a second, explicit tap on
  // the field asks to type. Irrelevant on desktop (no virtual keyboard to delay).
  const [typing, setTyping] = useState(false);
  // The option the arrow keys are on (Enter picks it); null until moved: the chosen one, else the first.
  const [moved, setHot] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  // A ref, not the state: the second click of a double click comes before the list is drawn again.
  const busy = useRef(false);
  const list = useRef<HTMLDivElement>(null);
  const coarse = useHasCoarsePointer();
  const anchor = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.id === value);

  const close = () => { setOpen(false); setText(''); setTyping(false); setHot(null); };

  const matches = useMemo(() => {
    const q = text.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => `${o.label} ${o.sub ?? ''}`.toLowerCase().includes(q));
  }, [options, text]);

  const newName = text.trim().replace(/\s+/g, ' ');
  const canAdd = !!onCreate && !!newName && !options.some((o) => o.label.toLowerCase() === newName.toLowerCase());
  // The "Add" choice is the one after the last match.
  const last = matches.length - (canAdd ? 0 : 1);
  const hot = Math.max(0, Math.min(moved ?? matches.findIndex((o) => o.id === value), last));

  const pick = (id: string) => { onChange(id); close(); };
  const create = async () => {
    if (!onCreate || busy.current) return false;
    busy.current = true;
    setCreating(true);
    const made = await onCreate(newName);
    busy.current = false;
    setCreating(false);
    if (made) close();
    return made;
  };

  // The option the arrows are on stays in view (typing, below, sends them back to the top).
  useEffect(() => {
    list.current?.querySelector<HTMLElement>('[data-hot="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [hot, open]);

  return (
    <Popover open={open} onOpenChange={(o) => { if (o) setOpen(true); else close(); }}>
      <PopoverAnchor asChild>
        <div className={cn('relative', className)} ref={anchor}>
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            role="combobox" aria-expanded={open} aria-haspopup="listbox" aria-label={label}
            className={cn('h-9 pl-8 pr-8 text-xs sm:text-sm', inputClassName)}
            value={open ? text : selected?.label ?? ''}
            placeholder={selected ? selected.label : placeholder}
            // Touch screen: readOnly until the list is already open and the field
            // is tapped again — that first open-tap must not pop the keyboard.
            readOnly={coarse && !typing}
            onFocus={() => setOpen(true)}
            onClick={() => (open ? setTyping(true) : setOpen(true))}
            onChange={(e) => { setText(e.target.value); setHot(null); setOpen(true); }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                if (!open) { setOpen(true); return; }
                if (last < 0) return;
                setHot(e.key === 'ArrowDown' ? Math.min(last, hot + 1) : Math.max(0, hot - 1));
              }
              if (e.key === 'Enter') {
                if (e.nativeEvent.isComposing) return;
                // Enter picks the highlighted option (the only one left, or the one the arrows are on), then the form
                // moves on. With nothing to pick it is left to the form, which moves to the next field.
                const o = open ? matches[hot] : undefined;
                const input = e.currentTarget;
                if (o && !disabledIds?.has(o.id)) { e.preventDefault(); pick(o.id); focusSameSlotSoon(input, keepsField); }
                else if (open && canAdd && hot === matches.length) { e.preventDefault(); void create().then((made) => { if (made) focusSameSlotSoon(input, keepsField); }); }
                else if (open && text.trim()) e.preventDefault();
              }
              if (e.key === 'Escape') close();
            }}
          />
          <button
            type="button" tabIndex={-1} aria-label="Open list" onClick={() => (open ? close() : setOpen(true))}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground"
          >
            <ChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} />
          </button>
        </div>
      </PopoverAnchor>

      <PopoverContent
        align="start" sideOffset={4}
        className="w-[var(--radix-popper-anchor-width)] min-w-[12rem] p-0"
        // Typing stays in the field; a press on the field itself is not "outside".
        onOpenAutoFocus={(e) => e.preventDefault()}
        onInteractOutside={(e) => { if (anchor.current?.contains(e.target as Node)) e.preventDefault(); }}
      >
        {/* stopPropagation: the Dialog this popover sits inside locks background
            scroll by listening for wheel on the document; this list is a
            separate Radix portal (not a DOM descendant of the dialog's own
            content), so that listener was also catching — and blocking —
            wheel scrolls meant for this list. */}
        <div ref={list} className="max-h-60 divide-y overflow-y-auto" role="listbox" onWheel={(e) => e.stopPropagation()}>
          {matches.length === 0 && !canAdd && <p className="px-2.5 py-2 text-xs text-muted-foreground">{emptyText}</p>}
          {matches.map((o, idx) => {
            const disabled = disabledIds?.has(o.id) && o.id !== value;
            return (
              <button
                key={o.id} type="button" role="option" aria-selected={o.id === value} disabled={disabled} tabIndex={-1}
                data-hot={idx === hot}
                onClick={() => pick(o.id)}
                onMouseMove={() => setHot(idx)}
                className={cn('flex w-full items-center gap-2 px-2 py-1.5 text-left transition hover:bg-muted disabled:opacity-40 disabled:hover:bg-transparent', idx === hot && 'bg-muted')}
              >
                {o.thumbUrl !== undefined && (
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded border bg-muted">
                    {o.thumbUrl
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={o.thumbUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
                      : <ImageIcon className="h-3.5 w-3.5 text-muted-foreground" />}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs sm:text-sm">{o.label}</span>
                  {o.sub && <span className="block truncate text-[length:var(--tx-fs-11,11px)] text-muted-foreground">{o.sub}</span>}
                </span>
                {o.id === value && <Check className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
              </button>
            );
          })}
          {canAdd && (
            // Not `disabled` while saving: that would drop the focus and close the list.
            <button
              type="button" role="option" aria-selected={false} aria-disabled={creating} tabIndex={-1}
              data-hot={hot === matches.length}
              onClick={() => void create()}
              onMouseMove={() => setHot(matches.length)}
              className={cn('flex w-full items-center gap-2 px-2 py-2 text-left text-xs font-semibold transition hover:bg-muted sm:text-sm', hot === matches.length && 'bg-muted', creating && 'opacity-60')}
            >
              {creating ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" /> : <Plus className="h-3.5 w-3.5 shrink-0" />}
              <span className="min-w-0 break-words">{addText} &quot;{newName}&quot;</span>
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
