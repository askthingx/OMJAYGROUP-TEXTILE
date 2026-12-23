'use client';

import { useEffect, type MutableRefObject } from 'react';

/**
 * Drafts for "new" forms, like the Tasks module: whatever was typed stays when the form is closed without saving and comes
 * back the next time it is opened (for as long as the browser tab lives). Saving the form clears it.
 */
export const draftKey = (form: string): string => `draft:${form}`;

export function readDraft<T>(key: string | null): T | null {
  if (!key) return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch { return null; }
}

export function clearDraft(key: string | null) {
  if (!key) return;
  try { window.sessionStorage.removeItem(key); } catch { /* storage blocked: nothing was kept */ }
}

/**
 * Keeps the draft up to date while the form is open. `armedRef` is set to true by the form's "just opened" effect (the one that reads the
 * draft): the first run after that is skipped, so the empty state of that moment never overwrites the draft being restored.
 */
export function useDraftWriter(key: string | null, open: boolean, value: unknown, armedRef: MutableRefObject<boolean>) {
  const json = JSON.stringify(value);
  useEffect(() => {
    if (!key || !open) return;
    if (armedRef.current) { armedRef.current = false; return; }
    try { window.sessionStorage.setItem(key, json); } catch { /* storage blocked: no draft kept */ }
  }, [key, open, json, armedRef]);
}
