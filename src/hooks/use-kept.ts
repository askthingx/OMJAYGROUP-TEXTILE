'use client';

import { useEffect, useState } from 'react';

/**
 * State that is still there after leaving a screen and coming back, for as long as this browser tab is open.
 * With no `key` it is plain state. A kept value is read on the first render, so only for screens drawn in the browser.
 */
export function useKept<T>(key: string | null, initial: T) {
  const [value, setValue] = useState<T>(() => {
    if (!key) return initial;
    try {
      const raw = sessionStorage.getItem(key);
      if (raw !== null) return JSON.parse(raw) as T;
    } catch { /* blocked or damaged: start fresh */ }
    return initial;
  });
  useEffect(() => {
    if (!key) return;
    try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked: not remembered */ }
  }, [key, value]);
  return [value, setValue] as const;
}
