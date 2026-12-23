'use client';

import { useMemo, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { useApp } from './provider';

/**
 * Party filter for the challan list: a searchable, multi-select dropdown.
 * `selected` empty = all parties. Picking "All parties" clears the choice.
 */
export function PartyFilter({ options, selected, onChange }: {
  options: [id: string, name: string][];
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const { t } = useApp();
  const [search, setSearch] = useState('');

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? options.filter(([, name]) => name.toLowerCase().includes(q)) : options;
  }, [options, search]);

  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  const label = selected.length === 0
    ? t('allParties')
    : selected.length === 1
      ? options.find(([id]) => id === selected[0])?.[1] ?? t('allParties')
      : `${selected.length} ${t('parties')}`;

  return (
    <Popover onOpenChange={(o) => { if (!o) setSearch(''); }}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" aria-label={t('party')} className="h-9 w-[11rem] max-w-full justify-between px-3 font-normal max-md:w-auto max-md:flex-1">
          <span className="truncate">{label}</span>
          <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[14.5rem] max-w-[calc(100vw-1.5rem)] p-1.5 sm:w-[16rem] sm:p-2">
        <div className="relative mb-1.5 sm:mb-2">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground sm:h-4 sm:w-4" />
          <Input className="h-8 pl-8 text-[length:var(--tx-fs-13,13px)] sm:h-9 sm:text-sm" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('searchOrPickParty')} />
        </div>
        <div className="max-h-[50vh] overflow-y-auto sm:max-h-60">
          {!search.trim() && (
            <Row checked={selected.length === 0} onClick={() => onChange([])}>{t('allParties')}</Row>
          )}
          {shown.map(([id, name]) => (
            <Row key={id} checked={selected.includes(id)} onClick={() => toggle(id)}>{name}</Row>
          ))}
          {shown.length === 0 && <p className="px-2 py-3 text-center text-[length:var(--tx-fs-13,13px)] text-muted-foreground sm:text-sm">{t('noMatch')}</p>}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Row({ checked, onClick, children }: { checked: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button" onClick={onClick}
      className={cn('flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[length:var(--tx-fs-13,13px)] hover:bg-accent sm:py-2 sm:text-sm', checked && 'font-medium')}
    >
      <span className={cn('grid h-4 w-4 shrink-0 place-items-center rounded border', checked ? 'border-primary bg-primary text-primary-foreground' : 'border-input')}>
        {checked && <Check className="h-3 w-3" />}
      </span>
      <span className="truncate">{children}</span>
    </button>
  );
}
