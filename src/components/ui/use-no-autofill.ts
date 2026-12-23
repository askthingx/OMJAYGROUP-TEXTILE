import { useState } from 'react';

/**
 * Keeps the browser from filling a box before the person touches it: browsers skip read-only inputs,
 * and the box opens as soon as it is clicked or tabbed into.
 */
export function useNoAutofill(on?: boolean) {
  const [locked, setLocked] = useState(true);
  if (!on) return undefined;
  const open = () => setLocked(false);
  return { readOnly: locked, onPointerDown: open, onFocus: open };
}
