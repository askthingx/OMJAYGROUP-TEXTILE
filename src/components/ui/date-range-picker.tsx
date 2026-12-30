'use client';

import { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { format, parse, subDays, startOfMonth, endOfMonth, subMonths, isValid } from 'date-fns';
import { Calendar as CalendarIcon, Check } from 'lucide-react';
import { cn } from '@/lib/utils';

const FMT = 'yyyy-MM-dd';

type PresetKey = 'today' | 'yesterday' | 'last7' | 'last30' | 'this_month' | 'last_month' | 'last2m' | 'last3m' | 'last6m' | 'last1y' | 'custom';

const PRESETS: { key: PresetKey; label: string }[] = [
    { key: 'today', label: 'Today' },
    { key: 'yesterday', label: 'Yesterday' },
    { key: 'last7', label: 'Last 7 Days' },
    { key: 'last30', label: 'Last 30 Days' },
    { key: 'this_month', label: 'This Month' },
    { key: 'last_month', label: 'Last Month' },
    { key: 'custom', label: 'Custom Range' },
];

/** Shown before "Custom Range" only where a caller asks for `longRanges`. */
const LONG_PRESETS: { key: PresetKey; label: string }[] = [
    { key: 'last2m', label: 'Last 2 Months' },
    { key: 'last3m', label: 'Last 3 Months' },
    { key: 'last6m', label: 'Last 6 Months' },
    { key: 'last1y', label: 'Last 1 Year' },
];

function computePreset(key: PresetKey, fullMonth = false): { start: string; end: string } | null {
    const now = new Date();
    switch (key) {
        case 'today': return { start: format(now, FMT), end: format(now, FMT) };
        case 'yesterday': { const d = subDays(now, 1); return { start: format(d, FMT), end: format(d, FMT) }; }
        case 'last7': return { start: format(subDays(now, 6), FMT), end: format(now, FMT) };
        case 'last30': return { start: format(subDays(now, 29), FMT), end: format(now, FMT) };
        case 'this_month': return { start: format(startOfMonth(now), FMT), end: format(fullMonth ? endOfMonth(now) : now, FMT) };
        case 'last_month': { const m = subMonths(now, 1); return { start: format(startOfMonth(m), FMT), end: format(endOfMonth(m), FMT) }; }
        case 'last2m': return { start: format(subMonths(now, 2), FMT), end: format(now, FMT) };
        case 'last3m': return { start: format(subMonths(now, 3), FMT), end: format(now, FMT) };
        case 'last6m': return { start: format(subMonths(now, 6), FMT), end: format(now, FMT) };
        case 'last1y': return { start: format(subMonths(now, 12), FMT), end: format(now, FMT) };
        case 'custom': return null;
    }
}

function displayLabel(start: string, end: string): string {
    const s = parse(start, FMT, new Date());
    const e = parse(end, FMT, new Date());
    if (!isValid(s) || !isValid(e)) return 'Select dates';
    if (start === end) return format(s, 'd MMM yyyy');
    // Same month + year on both ends — "1–18 Sep 2026" reads the same as the
    // full form without repeating "Sep 2026" twice. Different months (or
    // years) keep the full "d MMM – d MMM yyyy" form.
    const sameMonth = format(s, 'MMM yyyy') === format(e, 'MMM yyyy');
    if (sameMonth) return `${format(s, 'd')}–${format(e, 'd MMM yyyy')}`;
    return `${format(s, 'd MMM')} – ${format(e, 'd MMM yyyy')}`;
}

/**
 * Preset + custom date-range picker for the POS report. Presets are computed with
 * local dates; custom range uses native date inputs (which give their own calendar).
 * Emits `onApply(start, end)` as inclusive YYYY-MM-DD strings only when Apply is pressed.
 */
export function DateRangePicker({
    startDate,
    endDate,
    onApply,
    align = 'right',
    size = 'default',
    onClear,
    allLabel = 'All dates',
    longRanges = false,
    iconOnly = false,
    fullMonth = false,
    oneDayLabel,
}: {
    startDate: string;
    endDate: string;
    onApply: (start: string, end: string) => void;
    /** Which edge of the trigger the panel opens from. Default matches every
     *  existing caller, where the trigger sits toward the right of its row. */
    align?: 'left' | 'right';
    /** 'sm' shrinks the trigger button — for cramped single-column portal screens. */
    size?: 'default' | 'sm';
    /** Optional "no date filter" mode. When given, the panel offers an extra choice that calls it,
     *  and an empty `startDate`/`endDate` shows `allLabel` on the trigger instead of "Select dates". */
    onClear?: () => void;
    allLabel?: string;
    /** Adds Last 2 / 3 / 6 Months and Last 1 Year to the presets (default off, so other screens are unchanged). */
    longRanges?: boolean;
    /** Trigger shows only the calendar icon (the range is in its tooltip); for crowded card headers. Off by default. */
    iconOnly?: boolean;
    /** "This Month" runs to the last day of the month (1–31), not just to today. Off by default so other screens are unchanged. */
    fullMonth?: boolean;
    /** When given, the panel has one extra date box with this label, for picking a single day. */
    oneDayLabel?: string;
}) {
    const presets = longRanges ? [...PRESETS.slice(0, -1), ...LONG_PRESETS, PRESETS[PRESETS.length - 1]] : PRESETS;
    const sm = size === 'sm';
    const [open, setOpen] = useState(false);
    const [draftStart, setDraftStart] = useState(startDate);
    const [draftEnd, setDraftEnd] = useState(endDate);
    // Which preset button was actually clicked, so its own checkmark lights up —
    // not whichever preset HAPPENS to compute the same two dates. On a day near
    // the end of the month, "This Month" and "Last 30 Days" compute to the
    // identical range (e.g. the 30th of a 31-day month: both are the 1st to
    // today), and value-matching alone always resolves that tie to whichever
    // preset sits first in the array — "Last 30 Days" — making "This Month"
    // look unresponsive even though the click (and the filter it applies) both
    // work. Cleared back to null — value-matching — whenever the dates are
    // changed some other way (typed by hand, or the panel reopening onto
    // whatever range is already applied), so it never lingers stale.
    const [draftPresetKey, setDraftPresetKey] = useState<PresetKey | null>(null);
    const wrapRef = useRef<HTMLDivElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    // Inside a pop-up the panel stays in the pop-up: a modal dialog ignores clicks on anything put on <body>.
    const [inDialog, setInDialog] = useState(false);
    // The panel renders through a portal (see below) specifically so a
    // narrow/short scrollable ancestor — e.g. a mobile portal screen's own
    // scroll container — can never clip it. `position` is computed from the
    // trigger's own on-screen rect each time it opens, since a portaled node
    // is no longer a DOM descendant of this wrapper and can't just inherit
    // its position via CSS.
    const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

    // Close on outside click (checks both the trigger and the portaled panel,
    // since they're no longer DOM-nested once the panel moves to <body>).
    useEffect(() => {
        if (!open) return;
        const onDown = (e: MouseEvent) => {
            const t = e.target as Node;
            if (wrapRef.current?.contains(t)) return;
            if (panelRef.current?.contains(t)) return;
            setOpen(false);
        };
        document.addEventListener('mousedown', onDown);
        return () => document.removeEventListener('mousedown', onDown);
    }, [open]);

    // The page behind a portaled fixed-position panel can still scroll (the
    // panel no longer scrolls WITH the clipping container it used to be
    // clipped by) — close rather than let it visually drift off its trigger.
    useEffect(() => {
        if (!open) return;
        if (inDialog) return; // it scrolls with its trigger
        const onScroll = () => setOpen(false);
        window.addEventListener('scroll', onScroll, true);
        window.addEventListener('resize', onScroll);
        return () => {
            window.removeEventListener('scroll', onScroll, true);
            window.removeEventListener('resize', onScroll);
        };
    }, [open, inDialog]);

    const pickPreset = (key: PresetKey) => {
        const r = computePreset(key, fullMonth);
        if (r) { setDraftStart(r.start); setDraftEnd(r.end); }
        setDraftPresetKey(key);
    };

    const pickOneDay = (day: string) => {
        setDraftStart(day);
        setDraftEnd(day);
        setDraftPresetKey(null);
    };

    const apply = () => {
        let s = draftStart, e = draftEnd;
        if (s && e && s > e) [s, e] = [e, s]; // tolerate a reversed range
        onApply(s, e);
        setOpen(false);
    };

    const activePreset =
        draftPresetKey ??
        (presets.find((p) => {
            const r = computePreset(p.key, fullMonth);
            return r && r.start === draftStart && r.end === draftEnd;
        })?.key ?? 'custom');

    // Short screens (a phone turned sideways, a small tablet): if the panel would run past the bottom,
    // slide it up so Apply is always on screen.
    useLayoutEffect(() => {
        if (!open || !position || !panelRef.current) return;
        const h = panelRef.current.getBoundingClientRect().height;
        const fits = position.top + h <= window.innerHeight - 8;
        if (!fits) setPosition((p) => (p ? { ...p, top: Math.max(8, window.innerHeight - h - 8) } : p));
    }, [open, position]);

    const content = open && position && (
        <div
            ref={panelRef}
            style={inDialog ? undefined : { top: position.top, left: position.left }}
            className={cn(
                'z-50 rounded-xl border bg-popover text-popover-foreground shadow-lg',
                inDialog ? 'absolute left-0 top-full mt-2 max-h-[min(26rem,60vh)] overflow-y-auto' : 'fixed',
                // `sm` is the portal: a phone-width screen where this panel
                // was taking a third of the page for seven short words.
                sm ? 'w-[min(230px,calc(100vw-2.5rem))] p-1.5' : 'w-[min(300px,calc(100vw-2rem))] p-2',
            )}
        >
            <div className="flex flex-col">
                {onClear && (
                    <button
                        onClick={() => { onClear(); setOpen(false); }}
                        className={cn(
                            'flex items-center justify-between rounded-lg text-left hover:bg-muted transition-colors',
                            sm ? 'px-2 py-1 text-xs' : 'px-3 py-2 text-sm',
                            !startDate && !endDate && 'bg-muted font-medium',
                        )}
                    >
                        {allLabel}
                        {!startDate && !endDate && <Check className={cn('text-primary', sm ? 'w-3 h-3' : 'w-4 h-4')} />}
                    </button>
                )}
                {presets.map((p) => (
                    <button
                        key={p.key}
                        onClick={() => pickPreset(p.key)}
                        className={cn(
                            'flex items-center justify-between rounded-lg text-left hover:bg-muted transition-colors',
                            sm ? 'px-2 py-1 text-xs' : 'px-3 py-2 text-sm',
                            activePreset === p.key && 'bg-muted font-medium',
                        )}
                    >
                        {p.label}
                        {activePreset === p.key && <Check className={cn('text-primary', sm ? 'w-3 h-3' : 'w-4 h-4')} />}
                    </button>
                ))}
            </div>

            <div className={cn('border-t', sm ? 'mt-1.5 space-y-1.5 pt-1.5' : 'mt-2 space-y-2 pt-2')}>
                {oneDayLabel && (
                    <label className={cn('flex items-center gap-2', sm ? 'text-[11px]' : 'text-xs')}>
                        <span className="shrink-0 text-muted-foreground">{oneDayLabel}</span>
                        <input
                            type="date"
                            value={draftStart === draftEnd ? draftStart : ''}
                            onChange={(e) => pickOneDay(e.target.value)}
                            className={cn('min-w-0 flex-1 rounded-md border bg-background', sm ? 'h-7 px-1 text-[11px]' : 'h-9 px-2 text-sm')}
                        />
                    </label>
                )}
                <div className={cn(sm ? 'flex items-center gap-1' : 'grid grid-cols-1 gap-2 min-[380px]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] min-[380px]:items-center')}>
                    <input
                        type="date"
                        value={draftStart}
                        max={oneDayLabel ? undefined : draftEnd || undefined}
                        onChange={(e) => { setDraftStart(e.target.value); setDraftPresetKey(null); }}
                        className={cn(
                            'min-w-0 flex-1 rounded-md border bg-background',
                            sm ? 'h-7 px-1 text-[11px]' : 'h-9 px-2 text-sm',
                        )}
                    />
                    <span className={cn('shrink-0 text-muted-foreground', sm ? 'text-[10px]' : 'text-center text-xs')}>to</span>
                    <input
                        type="date"
                        value={draftEnd}
                        min={oneDayLabel ? undefined : draftStart || undefined}
                        onChange={(e) => { setDraftEnd(e.target.value); setDraftPresetKey(null); }}
                        className={cn(
                            'min-w-0 flex-1 rounded-md border bg-background',
                            sm ? 'h-7 px-1 text-[11px]' : 'h-9 px-2 text-sm',
                        )}
                    />
                </div>
                <div className="flex items-center justify-end gap-2">
                    <button
                        onClick={() => setOpen(false)}
                        className={cn('rounded-md hover:bg-muted transition-colors', sm ? 'px-2 py-1 text-[11px]' : 'px-3 py-1.5 text-xs')}
                    >
                        Cancel
                    </button>
                    <button
                        onClick={apply}
                        disabled={!draftStart || !draftEnd}
                        className={cn(
                            'rounded-md bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50',
                            sm ? 'px-2.5 py-1 text-[11px]' : 'px-4 py-1.5 text-xs',
                        )}
                    >
                        Apply
                    </button>
                </div>
            </div>
        </div>
    );
    const panel = content && (inDialog ? content : createPortal(content, document.body));

    return (
        <div className="relative min-w-0" ref={wrapRef}>
            <button
                onClick={() => {
                    if (!open) {
                        // Sync drafts to the applied range when opening the panel — and
                        // let the checkmark re-derive from those values fresh, rather
                        // than keep showing whichever preset was clicked last time.
                        setDraftStart(startDate); setDraftEnd(endDate); setDraftPresetKey(null);
                        // Computed fresh from the trigger's own on-screen position —
                        // the panel is about to render through a portal, straight to
                        // <body>, specifically so no ancestor's `overflow`/scroll
                        // region (a mobile portal screen's own scrollable card, for
                        // one) can ever clip or fragment it the way an `absolute`
                        // child positioned inside that same clipped ancestor would.
                        setInDialog(!!wrapRef.current?.closest('[role="dialog"]'));
                        const rect = wrapRef.current?.getBoundingClientRect();
                        if (rect) {
                            // Always placed by `left`, then kept inside the screen: a trigger near
                            // the middle of a phone must not push a 300px panel off the right edge.
                            const vw = window.innerWidth;
                            const width = Math.min(sm ? 230 : 300, vw - (sm ? 40 : 32));
                            // Opens directly under the trigger on every screen size; the clamp
                            // below keeps it inside the screen.
                            const wanted = align === 'left' ? rect.left : rect.right - width;
                            const left = Math.max(8, Math.min(wanted, vw - width - 8));
                            setPosition({ top: rect.bottom + 8, left });
                        }
                    }
                    setOpen((o) => !o);
                }}
                className={cn(
                    'flex max-w-full items-center gap-2 rounded-xl border bg-background hover:bg-muted/50 font-medium transition-colors',
                    sm ? 'h-8 px-2.5 text-xs' : 'h-10 px-4 text-sm',
                    iconOnly && 'w-8 justify-center px-0',
                )}
                {...(iconOnly ? { title: displayLabel(startDate, endDate), 'aria-label': displayLabel(startDate, endDate) } : {})}
            >
                <CalendarIcon className={cn('shrink-0 text-muted-foreground', sm ? 'w-3.5 h-3.5' : 'w-[18px] h-[18px]')} />
                {!iconOnly && <span className="truncate">{onClear && !startDate && !endDate ? allLabel : displayLabel(startDate, endDate)}</span>}
            </button>

            {panel}
        </div>
    );
}
