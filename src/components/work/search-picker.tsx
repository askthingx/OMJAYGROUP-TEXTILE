'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Check, ChevronDown, ImageIcon, Search } from 'lucide-react';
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
 */
export function SearchPicker({ value, options, placeholder, emptyText, disabledIds, onChange, className }: {
  value: string;
  options: PickerOption[];
  placeholder: string;
  emptyText: string;
  /** Options that cannot be picked (a design already used in another row). */
  disabledIds?: Set<string>;
  onChange: (id: string) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  // On a touch screen, the first tap should only open the list, not the keyboard
  // — `typing` stays false (input `readOnly`) until a second, explicit tap on
  // the field asks to type. Irrelevant on desktop (no virtual keyboard to delay).
  const [typing, setTyping] = useState(false);
  // The option the arrow keys are on (Enter picks it).
  const [hot, setHot] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const coarse = useHasCoarsePointer();
  const anchor = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.id === value);

  const close = () => { setOpen(false); setText(''); setTyping(false); setHot(0); };

  const matches = useMemo(() => {
    const q = text.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => `${o.label} ${o.sub ?? ''}`.toLowerCase().includes(q));
  }, [options, text]);

  const pick = (id: string) => { onChange(id); close(); };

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
            role="combobox" aria-expanded={open} aria-haspopup="listbox"
            className="h-9 pl-8 pr-8 text-xs sm:text-sm"
            value={open ? text : selected?.label ?? ''}
            placeholder={selected ? selected.label : placeholder}
            // Touch screen: readOnly until the list is already open and the field
            // is tapped again — that first open-tap must not pop the keyboard.
            readOnly={coarse && !typing}
            onFocus={() => setOpen(true)}
            onClick={() => (open ? setTyping(true) : setOpen(true))}
            onChange={(e) => { setText(e.target.value); setHot(0); setOpen(true); }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                if (!open) { setOpen(true); return; }
                if (matches.length === 0) return;
                setHot((h) => (e.key === 'ArrowDown' ? Math.min(matches.length - 1, h + 1) : Math.max(0, h - 1)));
              }
              if (e.key === 'Enter') {
                if (e.nativeEvent.isComposing) return;
                // Enter picks the highlighted option (the only one left, or the one the arrows are on), then the form
                // moves on. With nothing to pick it is left to the form, which moves to the next field.
                const o = open ? matches[Math.min(hot, matches.length - 1)] : undefined;
                if (o && !disabledIds?.has(o.id)) { e.preventDefault(); const input = e.currentTarget; pick(o.id); focusSameSlotSoon(input); }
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
          {matches.length === 0 && <p className="px-2.5 py-2 text-xs text-muted-foreground">{emptyText}</p>}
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
        </div>
      </PopoverContent>
    </Popover>
  );
}
