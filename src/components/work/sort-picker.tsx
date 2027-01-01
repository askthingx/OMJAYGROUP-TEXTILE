'use client';

import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { useApp } from './provider';

export type SortDir = 'asc' | 'desc';
export interface SortField {
  key: string;
  label: string;
  /** The direction this field starts in when you switch to it (e.g. pieces → most first). */
  defaultDir: SortDir;
}
export interface SortState {
  key: string;
  dir: SortDir;
}

/** The same field again turns the order around; another field starts in its own direction. */
const nextSort = (field: Pick<SortField, 'key' | 'defaultDir'>, current: SortState): SortState => (field.key === current.key
  ? { key: field.key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
  : { key: field.key, dir: field.defaultDir });

/** A table heading that sorts by its column. `reversed`: the column shows the opposite of what is sorted (age for date). */
export function SortHeading({ sortKey, label, defaultDir = 'asc', value, onChange, reversed, className }: {
  sortKey: string;
  label: string;
  defaultDir?: SortDir;
  value: SortState;
  onChange: (v: SortState) => void;
  reversed?: boolean;
  className?: string;
}) {
  const on = sortKey === value.key;
  const up = (value.dir === 'asc') !== !!reversed;
  const direction = up ? ArrowUp : ArrowDown;
  const Arrow = on ? direction : ArrowUpDown;
  return (
    <th className={cn('px-3 py-2 text-left font-semibold', className)} aria-sort={on ? (up ? 'ascending' : 'descending') : undefined}>
      <button
        type="button" onClick={() => onChange(nextSort({ key: sortKey, defaultDir }, value))}
        className={cn('inline-flex items-center gap-1 rounded-md uppercase tracking-wide hover:text-foreground', on && 'text-foreground')}
      >
        {label}<Arrow className={cn('h-3.5 w-3.5 shrink-0', !on && 'opacity-40')} />
      </button>
    </th>
  );
}

/**
 * Sort control for the challan / refinish cards (the tables sort from their headings): one dropdown of fields.
 * The active field carries an up/down arrow — tap it again to flip the direction; tap another
 * field to switch to it in that field's natural direction. Visually matches PartyFilter.
 */
export function SortPicker({ fields, value, onChange, className }: {
  className?: string;
  fields: SortField[];
  value: SortState;
  onChange: (v: SortState) => void;
}) {
  const { t } = useApp();
  const active = fields.find((f) => f.key === value.key) ?? fields[0];
  const ActiveArrow = value.dir === 'asc' ? ArrowUp : ArrowDown;

  const pick = (f: SortField) => onChange(nextSort(f, value));

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button" variant="outline" aria-label={t('sortBy')}
          className={cn('h-9 w-[9.5rem] max-w-full justify-between px-3 font-normal max-md:w-auto max-md:flex-1', className)}
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate">{active.label}</span>
            <ActiveArrow className="h-3.5 w-3.5 shrink-0 opacity-70" />
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[13rem] max-w-[calc(100vw-1.5rem)] p-1.5 sm:w-[14rem] sm:p-2">
        {fields.map((f) => {
          const on = f.key === value.key;
          const RowArrow = on ? (value.dir === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;
          return (
            <button
              key={f.key} type="button" onClick={() => pick(f)} aria-pressed={on}
              className={cn(
                'flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-[length:var(--tx-fs-13,13px)] hover:bg-accent sm:text-sm',
                on && 'bg-accent font-medium',
              )}
            >
              <span className="truncate">{f.label}</span>
              <RowArrow className={cn('h-4 w-4 shrink-0', on ? 'opacity-100' : 'opacity-40')} />
            </button>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}
