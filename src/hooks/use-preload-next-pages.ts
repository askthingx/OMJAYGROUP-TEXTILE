'use client';

import { useEffect, useRef } from 'react';
import { paginateArray } from '@/lib/pagination';

interface Photo { thumbUrl: string | null; photoUrl: string | null }

const PAGES_AHEAD = 2;

/**
 * The rows of every page are already loaded with the list; their photos are not. This fetches the
 * photos of the next two pages in the background, so they are there when the user turns the page.
 * Each address is asked for once per screen.
 */
export function usePreloadNextPages<T>(rows: T[], page: number, pageSize: number, photosOf: (row: T) => Photo[]) {
  const asked = useRef(new Set<string>());
  // `photosOf` is written inline by the callers, so it is read from a ref and does not restart the effect.
  const read = useRef(photosOf);
  useEffect(() => { read.current = photosOf; });

  useEffect(() => {
    for (let next = page + 1; next <= page + PAGES_AHEAD; next++) {
      for (const photo of paginateArray(rows, next, pageSize).flatMap((row) => read.current(row))) {
        const url = photo.thumbUrl ?? photo.photoUrl;
        if (!url || asked.current.has(url)) continue;
        asked.current.add(url);
        const image = new Image();
        image.fetchPriority = 'low'; // the page on screen comes first
        image.src = url;
      }
    }
  }, [rows, page, pageSize]);
}
