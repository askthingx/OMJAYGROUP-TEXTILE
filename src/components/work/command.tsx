'use client';

import { useEffect, useMemo, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { CornerDownLeft, Search } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { useApp } from './provider';

export interface CommandItem {
  id: string;
  label: string;
  /** Small right-aligned hint, e.g. the section it lives in. */
  hint?: string;
  Icon: LucideIcon;
  run: () => void;
}
export interface CommandGroup { group: string; items: CommandItem[] }

/**
 * The ⌘K / Ctrl+K command palette: type to jump to any section, create something, or change a
 * setting. Opens on the shortcut (desktop) or the header's Search button (works on phones too). Arrow
 * keys move, Enter runs, Esc closes. The command list is built by the page (so it already respects rights).
 */
export function Command({ open, onOpenChange, commands }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  commands: CommandGroup[];
}) {
  const { t } = useApp();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);

  // The global shortcut. Mounted only while the module is open, so it never leaks elsewhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); onOpenChange(!open); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  const groups = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return commands
      .map((g) => ({ group: g.group, items: ql ? g.items.filter((i) => i.label.toLowerCase().includes(ql)) : g.items }))
      .filter((g) => g.items.length > 0);
  }, [commands, q]);
  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const idx = Math.min(active, Math.max(0, flat.length - 1));
  const run = (c: CommandItem) => { onOpenChange(false); c.run(); };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(flat.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); const c = flat[idx]; if (c) run(c); }
  };

  let running = -1; // running flat index, for highlight
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="top-[12%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-lg" showCloseButton={false}
        onOpenAutoFocus={() => { setQ(''); setActive(0); }}
      >
        <DialogTitle className="sr-only">{t('cmdTitle')}</DialogTitle>
        <DialogDescription className="sr-only">{t('cmdPlaceholder')}</DialogDescription>
        <div className="flex items-center gap-2.5 border-b border-border px-4 py-3.5">
          <Search className="h-[18px] w-[18px] shrink-0 text-muted-foreground" />
          <input
            autoFocus value={q} onChange={(e) => { setQ(e.target.value); setActive(0); }} onKeyDown={onKeyDown}
            placeholder={t('cmdPlaceholder')} aria-label={t('cmdPlaceholder')}
            className="min-w-0 flex-1 border-0 bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted-foreground"
          />
          <kbd className="hidden shrink-0 rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[length:var(--tx-fs-10,10px)] text-muted-foreground sm:inline">ESC</kbd>
        </div>
        <div className="max-h-[320px] overflow-y-auto overflow-x-hidden p-2">
          {flat.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t('noResults')}</p>
          ) : groups.map((g) => (
            <div key={g.group}>
              <p className="px-2 pb-1 pt-2 font-mono text-[length:var(--tx-fs-10,10px)] font-bold uppercase tracking-[0.14em] text-muted-foreground">{g.group}</p>
              {g.items.map((c) => {
                running += 1;
                const on = running === idx;
                return (
                  <button
                    key={c.id} type="button" onClick={() => run(c)} onMouseMove={() => setActive(flat.indexOf(c))}
                    className={cn('flex w-full items-center gap-3 rounded-[11px] px-2.5 py-2.5 text-left text-[13.5px] transition', on ? 'bg-accent text-foreground' : 'text-foreground/90')}
                  >
                    <c.Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate font-medium">{c.label}</span>
                    {c.hint && <span className="shrink-0 text-[length:var(--tx-fs-11,11px)] text-muted-foreground">{c.hint}</span>}
                    {on && <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
