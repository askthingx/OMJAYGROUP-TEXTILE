'use client';

import { useCallback, useMemo, useState } from 'react';
import { parseChoice, resolveChoice, toChoice, type PresetKey } from '@/lib/date-range';
import { useApp } from './provider';

/**
 * A value this user chose on this device, kept through refresh, tab switch and sign out until they change it.
 * Written only when they change it, so a default is never frozen in place. Client-only screens only.
 */
export function useSaved<T>(name: string, read: (saved: unknown) => T) {
  const { user } = useApp();
  const key = `app_saved_${user.id}_${name}`;
  const [value, setValue] = useState<T>(() => {
    let saved: unknown = null;
    try { saved = JSON.parse(window.localStorage.getItem(key) ?? 'null'); } catch { /* blocked or damaged: use the default */ }
    return read(saved);
  });
  const save = useCallback((next: T) => {
    setValue(next);
    try { window.localStorage.setItem(key, JSON.stringify(next)); } catch { /* private window: not remembered */ }
  }, [key]);
  return [value, save] as const;
}

/** One screen's date filter: this year (1 January to 31 December) until the user picks something else. */
export function useSavedRange(screen: string) {
  const [choice, saveChoice] = useSaved(`dates_${screen}`, parseChoice);
  const range = useMemo(() => resolveChoice(choice), [choice]);
  const setRange = useCallback((start: string, end: string, preset: PresetKey) => saveChoice(toChoice(start, end, preset)), [saveChoice]);
  return { range, preset: choice.preset, setRange };
}
