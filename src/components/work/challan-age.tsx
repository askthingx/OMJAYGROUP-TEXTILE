'use client';

import { cn } from '@/lib/utils';
import { flowOf, sectionPositions, type StepConfig } from '@/lib/steps';
import { useApp } from './provider';

/** Whole days from a `YYYY-MM-DD` challan date to today (India), never negative. */
export function daysSince(date: string): number {
  const today = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const diff = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000;
  return Number.isFinite(diff) ? Math.max(0, Math.floor(diff)) : 0;
}

/** The India calendar day (`YYYY-MM-DD`) of a timestamp. */
export const istDay = (iso: string) => new Date(Date.parse(iso) + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** Whole days from a `YYYY-MM-DD` challan date to the day of a timestamp (India), never negative. */
export function daysBetween(date: string, iso: string): number {
  const diff = (Date.parse(`${istDay(iso)}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000;
  return Number.isFinite(diff) ? Math.max(0, Math.floor(diff)) : 0;
}

/**
 * True while any design of the challan has been waiting for Value Add, or in it, for more than `alertDays` (Settings): counted from the day
 * the step before Value Add (the last Stitch step) was finished. A design with no such date on record counts from the challan date.
 */
export function isValueAddLate(
  cfg: StepConfig,
  c: { challan_date: string; items: { steps_done: number; done_at?: Record<number, string> }[] },
  alertDays: number,
): boolean {
  // Waiting counts too, unlike the Value Add card.
  const at = sectionPositions(cfg, 'value_add');
  if (!at.length) return false;
  const lo = Math.max(1, at[0]), hi = at[at.length - 1];
  const before = flowOf(cfg)[lo - 1];
  return c.items.some((i) => {
    if (i.steps_done < lo || i.steps_done > hi) return false;
    const at = before ? i.done_at?.[before] : undefined;
    return daysSince(at ? istDay(at) : c.challan_date) > alertDays;
  });
}

/** The red-tinted highlight that marks a Value-Add-overdue card or table row. Theme-aware (see
 *  `.tx-late-card` / `.tx-late-row` in theme.css) so it reads on both the light and dark grounds. */
export const LATE_CARD = 'tx-late-card';
export const LATE_ROW = 'tx-late-row';

export const money = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/**
 * How long a challan has been open, instead of its date: "Today", "1 day", "12 days". Turns red after the number of days in Settings
 * while the challan is still being worked on (a delivered one has nothing left to chase, so it stays plain).
 */
export function ChallanAge({ date, finished, className }: { date: string; finished?: boolean; className?: string }) {
  const { t, alerts } = useApp();
  const n = daysSince(date);
  const late = n >= alerts.overdueDays && !finished;
  return (
    <span
      title={date}
      className={cn('num whitespace-nowrap font-bold', late ? 'text-red-600' : 'text-muted-foreground', className)}
    >
      {n === 0 ? t('today') : `${n} ${n === 1 ? t('day') : t('days')}`}
    </span>
  );
}
