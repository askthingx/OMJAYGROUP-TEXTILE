import { endOfMonth, endOfYear, format, startOfMonth, startOfYear, subDays, subMonths } from 'date-fns';

/** The date filter's choices, and what a saved choice means on a given day. */

const FMT = 'yyyy-MM-dd';
const DATE_OK = /^\d{4}-\d{2}-\d{2}$/;

export type PresetKey =
    'today' | 'yesterday' | 'last7' | 'last30' | 'this_month' | 'last_month' | 'last2m' | 'last3m' | 'last6m' | 'last1y' | 'this_year' | 'custom';

export interface DateSpan { start: string; end: string }

/** What is remembered: a named choice moves with the calendar, a custom range keeps its own dates. */
export type DateChoice = { preset: Exclude<PresetKey, 'custom'> } | ({ preset: 'custom' } & DateSpan);

export const DEFAULT_CHOICE: DateChoice = { preset: 'this_year' };

export function computePreset(key: PresetKey, fullMonth = false, now = new Date()): DateSpan | null {
    const span = (start: Date, end: Date) => ({ start: format(start, FMT), end: format(end, FMT) });
    switch (key) {
        case 'today': return span(now, now);
        case 'yesterday': return span(subDays(now, 1), subDays(now, 1));
        case 'last7': return span(subDays(now, 6), now);
        case 'last30': return span(subDays(now, 29), now);
        case 'this_month': return span(startOfMonth(now), fullMonth ? endOfMonth(now) : now);
        case 'last_month': { const m = subMonths(now, 1); return span(startOfMonth(m), endOfMonth(m)); }
        case 'last2m': return span(subMonths(now, 2), now);
        case 'last3m': return span(subMonths(now, 3), now);
        case 'last6m': return span(subMonths(now, 6), now);
        case 'last1y': return span(subMonths(now, 12), now);
        case 'this_year': return span(startOfYear(now), endOfYear(now)); // 1 January to 31 December
        case 'custom': return null;
    }
}

export function resolveChoice(choice: DateChoice, now = new Date()): DateSpan {
    if (choice.preset === 'custom') return { start: choice.start, end: choice.end };
    return computePreset(choice.preset, false, now)!;
}

export function toChoice(start: string, end: string, preset: PresetKey): DateChoice {
    return preset === 'custom' ? { preset, start, end } : { preset };
}

/** A choice read back from storage; anything unreadable is the default. */
export function parseChoice(saved: unknown): DateChoice {
    const value = saved as { preset?: unknown; start?: unknown; end?: unknown } | null;
    if (!value || typeof value.preset !== 'string') return DEFAULT_CHOICE;
    if (value.preset === 'custom') {
        const { start, end } = value;
        return typeof start === 'string' && typeof end === 'string' && DATE_OK.test(start) && DATE_OK.test(end)
            ? { preset: 'custom', start, end }
            : DEFAULT_CHOICE;
    }
    return computePreset(value.preset as PresetKey) ? (value as DateChoice) : DEFAULT_CHOICE;
}
