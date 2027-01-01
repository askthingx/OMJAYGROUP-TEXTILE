'use client';

import { useState } from 'react';
import { ChevronLeft, ChevronRight, ImageIcon } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useApp } from './provider';

/**
 * A design is recognised by sight, so its photo is the main thing on screen.
 * Tapping it opens the full photo in a pop-up with a plain Close button.
 * `stopPropagation` keeps a tap on the photo from also triggering a clickable
 * row or card it sits inside — which is also why this is a `<div
 * role="button">`, not a real `<button>`: several callers (e.g. `ChallanCard`)
 * already wrap the whole row in its own `<button>`, and a `<button>` nested
 * inside a `<button>` is invalid HTML (React logs a hydration error for it).
 */
export function DesignPhoto({ thumbUrl, photoUrl, designNo, className, all }: {
  thumbUrl: string | null;
  photoUrl: string | null;
  designNo: string;
  className?: string;
  /** The challan's other designs: when given (2+), the big view has a back and a next arrow to go through all of them. */
  all?: { design_no: string; thumbUrl: string | null; photoUrl: string | null }[];
}) {
  const { t } = useApp();
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const src = thumbUrl ?? photoUrl;
  const gallery = all && all.length > 1 ? all : null;
  const current = gallery ? gallery[at] ?? gallery[0] : { design_no: designNo, thumbUrl, photoUrl };
  const openPhoto = () => {
    if (!(photoUrl ?? thumbUrl)) return;
    setAt(Math.max(0, gallery?.findIndex((g) => g.design_no === designNo) ?? 0));
    setOpen(true);
  };
  const step = (dir: -1 | 1) => gallery && setAt((i) => (i + dir + gallery.length) % gallery.length);

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        onClick={(e) => { e.stopPropagation(); openPhoto(); }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          e.stopPropagation();
          openPhoto();
        }}
        aria-label={designNo}
        className={cn(
          'relative shrink-0 overflow-hidden rounded-[4px] border bg-muted flex items-center justify-center h-11 w-11 cursor-zoom-in',
          className,
        )}
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={designNo} className="h-full w-full object-cover" decoding="sync" />
        ) : (
          <ImageIcon className="h-4 w-4 text-muted-foreground" />
        )}
      </div>

      <span className="contents" onClick={(e) => e.stopPropagation()}>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl" onClick={(e) => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle>{current.design_no}</DialogTitle>
            <DialogDescription className="sr-only">{t('design')}</DialogDescription>
          </DialogHeader>
          <div className="relative">
            {(current.photoUrl ?? current.thumbUrl) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={(current.photoUrl ?? current.thumbUrl) as string} alt={current.design_no} className="max-h-[70vh] w-full rounded-[4px] border object-contain bg-muted" />
            )}
            {gallery && (
              <>
                <Button type="button" variant="secondary" size="icon" aria-label={t('previous')} onClick={() => step(-1)} className="absolute left-2 top-1/2 h-9 w-9 -translate-y-1/2 rounded-full shadow">
                  <ChevronLeft className="h-5 w-5" />
                </Button>
                <Button type="button" variant="secondary" size="icon" aria-label={t('next')} onClick={() => step(1)} className="absolute right-2 top-1/2 h-9 w-9 -translate-y-1/2 rounded-full shadow">
                  <ChevronRight className="h-5 w-5" />
                </Button>
              </>
            )}
          </div>
          {gallery && <p className="text-center text-xs text-muted-foreground">{at + 1} / {gallery.length}</p>}
        </DialogContent>
      </Dialog>
      </span>
    </>
  );
}
