'use client';

import { useState } from 'react';
import { Calendar as CalendarIcon, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { displayLabel } from '@/components/ui/date-range-picker';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useApp } from './provider';

// With a four-digit year in `max`, the browser stops a typed year at four digits.
const MIN_DAY = '2000-01-01';
const MAX_DAY = '2099-12-31';
const isDay = (day: string) => day >= MIN_DAY && day <= MAX_DAY;

/**
 * A date chip: type in it, or use its calendar icon. Its name is not a <label> around it, so clicking beside the chip
 * does nothing.
 */
function DayBox({ label, value, onChange }: { label: string; value: string; onChange: (day: string) => void }) {
  return (
    <div className="flex w-fit flex-col gap-1.5 text-[11px] font-medium text-muted-foreground">
      <span aria-hidden>{label}</span>
      <Input
        type="date" aria-label={label} value={value} min={MIN_DAY} max={MAX_DAY} onChange={(event) => onChange(event.target.value)}
        className="h-8 w-[8.5rem] px-2 text-xs text-foreground md:text-xs"
      />
    </div>
  );
}

/**
 * "Select date" dropdown: a chip for one date and, under it, start and end chips for several days or months. As in the
 * other date filters, nothing changes until Apply (or Enter).
 */
export function DayPicker({ start, end, onChange }: { start: string; end: string; onChange: (start: string, end: string) => void }) {
  const { t } = useApp();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(start);
  const [to, setTo] = useState(end);
  const ready = isDay(from) && isDay(to);
  const openChange = (next: boolean) => {
    if (next) { setFrom(start); setTo(end); }
    setOpen(next);
  };
  const apply = (event: React.FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    const [first, last] = [from, to].sort();
    onChange(first, last);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={openChange} modal>
      <PopoverTrigger asChild>
        <Button type="button" size="sm" variant="outline" className="gap-1.5">
          <CalendarIcon className="h-4 w-4 text-muted-foreground" />
          {t('dlSelectDate')}: {displayLabel(start, end)}
          <ChevronDown className="h-4 w-4 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={8} className="w-auto max-w-[calc(100vw-1rem)] p-3">
        <form onSubmit={apply} noValidate>
          <DayBox label={t('dlDay')} value={from === to ? from : ''} onChange={(day) => { setFrom(day); setTo(day); }} />
          <div className="mt-3 flex flex-wrap gap-3 border-t border-border pt-3">
            <DayBox label={t('dlFrom')} value={from} onChange={setFrom} />
            <DayBox label={t('dlTo')} value={to} onChange={setTo} />
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>{t('cancel')}</Button>
            <Button type="submit" size="sm" disabled={!ready}>{t('dlApply')}</Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}
