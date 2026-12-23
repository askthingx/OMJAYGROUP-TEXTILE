'use client';

import { useEffect } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { useApp } from './provider';

type NumberKind = 'design' | 'challan' | 'refinish' | 'fromrf';
const prefKey = (kind: NumberKind) => `app.customNo.${kind}`;

/**
 * Where the "Custom" tick starts when a form opens: ticked the very first time, then whatever the person chose
 * last for that kind of number (kept in this browser, so it survives a refresh, a new tab and a logout).
 * Returns the `customNo` to start with: '' = Custom ticked (empty box), null = automatic.
 */
export function initialCustomNo(kind: NumberKind): string | null {
  try { return localStorage.getItem(prefKey(kind)) === '0' ? null : ''; } catch { return ''; }
}
const rememberCustom = (kind: NumberKind, on: boolean) => {
  try { localStorage.setItem(prefKey(kind), on ? '1' : '0'); } catch { /* private mode: it just starts ticked next time */ }
};

/**
 * A record number in a form, the way the Sales bill number works: the next automatic
 * number is shown in the box (read-only), and ticking "Custom" lets you type your own.
 *   - `customNo === null`  -> automatic
 *   - `customNo === string` -> the typed number (empty until typed)
 * The automatic number can be edited too: typing in it turns Custom on with what was typed.
 * When `existing` is set the saved number is just shown and cannot change; with `renaming` it can be changed.
 * The number shown is a preview: the real one is taken when the record is saved.
 */
export function NumberField({ kind, label, active, existing, renaming = false, allowCustom = true, customNo, onCustomNoChange }: {
  kind: NumberKind;
  label: string;
  /** True while the form is open; the number is refreshed in the background each time it opens. */
  active: boolean;
  existing?: string;
  /** Editing a saved record whose number may be changed: no tick, the box is the number (`customNo` starts as the saved one). */
  renaming?: boolean;
  allowCustom?: boolean;
  customNo: string | null;
  onCustomNoChange: (v: string | null) => void;
}) {
  const { numbers, refreshNumber, t } = useApp();
  const autoNo = numbers[kind] ?? '';

  // The number was loaded up front, so the box is already filled; this just brings it up to date.
  useEffect(() => {
    if (active && !existing && !renaming) refreshNumber(kind);
  }, [active, existing, renaming, kind, refreshNumber]);

  const custom = customNo !== null || renaming;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label>{label}</Label>
        {!existing && !renaming && allowCustom && (
          <label className="flex cursor-pointer items-center gap-1.5 text-[length:var(--tx-fs-11,11px)] text-muted-foreground">
            <input
              type="checkbox" className="h-3.5 w-3.5 cursor-pointer accent-foreground" checked={custom}
              onChange={(e) => { rememberCustom(kind, e.target.checked); onCustomNoChange(e.target.checked ? '' : null); }}
            />
            {t('custom')}
          </label>
        )}
      </div>
      <Input
        value={existing ?? (custom ? customNo ?? '' : autoNo)}
        readOnly={!!existing}
        maxLength={40}
        className={cn(!!existing && 'bg-muted/50', !existing && !custom && !autoNo && 'animate-pulse')}
        placeholder={custom ? t('typeYourNumber') : ''}
        title={!existing && !custom ? t('autoNumberHint') : undefined}
        onChange={(e) => onCustomNoChange(e.target.value)}
      />
    </div>
  );
}
