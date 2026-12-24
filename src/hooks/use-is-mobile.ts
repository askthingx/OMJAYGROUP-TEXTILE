'use client';

import { useEffect, useState } from 'react';

/**
 * True on phone-width screens. Starts `false` (desktop) so SSR and the first client render agree,
 * then corrects after mount. Use for "render a compact variant on mobile" decisions.
 */
export function useIsMobile(query = '(max-width: 767px)'): boolean {
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const update = () => setIsMobile(mql.matches);
    update();
    mql.addEventListener('change', update);
    return () => mql.removeEventListener('change', update);
  }, [query]);
  return isMobile;
}
