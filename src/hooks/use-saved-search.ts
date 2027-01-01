'use client';

import { useCallback, useState, useSyncExternalStore } from 'react';
import { useApp } from '@/components/work/provider';

const never = () => () => {};

function read(key: string) {
  if (typeof window === 'undefined') return '';
  try { return window.localStorage.getItem(key) ?? ''; } catch { return ''; }
}

/**
 * The text of one search box. It is still there after leaving the screen, a refresh, signing out or closing the browser,
 * until the user clears it. Every search box has its own `name`.
 *
 * `search` is what the box shows. `saved` is the same text, but already there on the first draw after a page refresh
 * (the server cannot see it), so a list that asks the server for its rows starts from it.
 */
export function useSavedSearch(name: string) {
  const { user } = useApp();
  const key = `app_search_${user.id}_${name}`;
  const [held, setHeld] = useState(() => ({ key, text: read(key) }));
  // One box can be given another name (another tab of the same screen): then that name's text is read.
  const saved = held.key === key ? held.text : read(key);
  const drawnInBrowser = useSyncExternalStore(never, () => true, () => false);
  const setSearch = useCallback((value: string) => {
    setHeld({ key, text: value });
    try {
      if (value) window.localStorage.setItem(key, value);
      else window.localStorage.removeItem(key);
    } catch { /* private window: not remembered */ }
  }, [key]);
  return [drawnInBrowser ? saved : '', setSearch, saved] as const;
}
