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

/**
 * Sort control for the challan / refinish lists: one dropdown listing the sortable fields.
 * The active field carries an up/down arrow — tap it again to flip the direction; tap another
 * field to switch to it in that field's natural direction. Visually matches PartyFilter.
 */
export function SortPicker({ fields, value, onChange }: {
  fields: SortField[];
  value: SortState;
  onChange: (v: SortState) => void;
}) {
  const { t } = useApp();
  const active = fields.find((f) => f.key === value.key) ?? fields[0];
  const ActiveArrow = value.dir === 'asc' ? ArrowUp : ArrowDown;

  const pick = (f: SortField) =>
    onChange(f.key === value.key
      ? { key: f.key, dir: value.dir === 'asc' ? 'desc' : 'asc' }
      : { key: f.key, dir: f.defaultDir });

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button" variant="outline" aria-label={t('sortBy')}
          className="h-9 w-[9.5rem] max-w-full justify-between px-3 font-normal max-md:w-auto max-md:flex-1"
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
