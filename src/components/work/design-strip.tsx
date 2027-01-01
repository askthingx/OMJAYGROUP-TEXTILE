'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ImageIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { useApp } from './provider';

interface StripItem { design_id: string; design_no: string; pieces: number; thumbUrl: string | null; photoUrl: string | null }

/** How many small photos show in the row; the rest are one tap (the "+N") or an arrow away in the viewer. */
const VISIBLE = 4;

/**
 * The designs of a challan or refinish as small photos in a row. Tapping any of them (or the "+N" for the
 * rest) opens the photo big, with a back and a next arrow (and the left / right keys) to go through ALL the
 * designs one by one, so none is hidden.
 */
export function DesignStrip({ items, className }: { items: StripItem[]; className?: string }) {
  const { t } = useApp();
  const [openAt, setOpenAt] = useState<number | null>(null);
  const count = items.length;
  const current = openAt !== null ? items[openAt] : null;

  const step = useCallback((dir: -1 | 1) => {
    setOpenAt((i) => (i === null || count === 0 ? i : (i + dir + count) % count));
  }, [count]);

  useEffect(() => {
    if (openAt === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') step(-1);
      if (e.key === 'ArrowRight') step(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openAt, step]);

  const open = (e: React.MouseEvent, i: number) => { e.stopPropagation(); setOpenAt(i); };

  return (
    <>
      <div className={cn('flex items-center gap-1', className)}>
        {items.slice(0, VISIBLE).map((i, idx) => (
          <button
            key={i.design_id} type="button" onClick={(e) => open(e, idx)}
            title={`${i.design_no} · ${i.pieces}`} aria-label={i.design_no}
            className="flex h-6 w-6 shrink-0 cursor-zoom-in items-center justify-center overflow-hidden rounded border border-border bg-muted"
          >
            {i.thumbUrl ?? i.photoUrl
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={(i.thumbUrl ?? i.photoUrl) as string} alt={i.design_no} className="h-full w-full object-cover" loading="lazy" />
              : <ImageIcon className="h-3 w-3 text-muted-foreground" />}
          </button>
        ))}
        {count > VISIBLE && (
          <button
            type="button" onClick={(e) => open(e, VISIBLE)}
            className="flex h-6 shrink-0 items-center rounded border border-border bg-muted px-1.5 text-[length:var(--tx-fs-10,10px)] font-semibold hover:bg-accent"
          >
            +{count - VISIBLE}
          </button>
        )}
      </div>

      <span className="contents" onClick={(e) => e.stopPropagation()}>
      <Dialog open={openAt !== null} onOpenChange={(o) => { if (!o) setOpenAt(null); }}>
        <DialogContent className="sm:max-w-xl" onClick={(e) => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle className="text-base">
              {current?.design_no} <span className="font-normal text-muted-foreground">· {current?.pieces} {t('pieces')}</span>
            </DialogTitle>
            <DialogDescription className="sr-only">{t('design')}</DialogDescription>
          </DialogHeader>

          <div className="relative">
            {current?.photoUrl ?? current?.thumbUrl
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={(current?.photoUrl ?? current?.thumbUrl) as string} alt={current?.design_no} className="max-h-[65vh] w-full rounded-[4px] border bg-muted object-contain" />
              : <div className="flex h-60 items-center justify-center rounded-[4px] border bg-muted"><ImageIcon className="h-8 w-8 text-muted-foreground" /></div>}
            {count > 1 && (
              <>
                <Button
                  type="button" variant="secondary" size="icon" aria-label={t('previous')} onClick={() => step(-1)}
                  className="absolute left-2 top-1/2 h-9 w-9 -translate-y-1/2 rounded-full shadow"
                >
                  <ChevronLeft className="h-5 w-5" />
                </Button>
                <Button
                  type="button" variant="secondary" size="icon" aria-label={t('next')} onClick={() => step(1)}
                  className="absolute right-2 top-1/2 h-9 w-9 -translate-y-1/2 rounded-full shadow"
                >
                  <ChevronRight className="h-5 w-5" />
                </Button>
              </>
            )}
          </div>

          <p className="text-center text-xs text-muted-foreground">{openAt !== null ? openAt + 1 : 0} / {count}</p>
        </DialogContent>
      </Dialog>
      </span>
    </>
  );
}
