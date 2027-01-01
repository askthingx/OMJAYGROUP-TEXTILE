'use client';

import { useEffect, useMemo } from 'react';
import { useT } from '@/components/ui/language-provider';
import { button, card, ghost } from '@/components/ui/styles';

/** A chosen file, 'default' to go back to the built-in picture, or nothing chosen. */
export type PicturePick = File | 'default' | null;

/** Sends the choice. Returns '' once saved, otherwise what was wrong with it. */
export async function savePicture(pick: File | 'default'): Promise<'' | 'tooBig' | 'notImage'> {
  let init: RequestInit = { method: 'DELETE' };
  if (pick !== 'default') {
    const body = new FormData();
    body.set('file', pick);
    init = { method: 'POST', body };
  }
  try {
    const res = await fetch('/api/login-image', init);
    if (res.ok) return '';
    const { error } = await res.json().catch(() => ({ error: '' }));
    return error === 'tooBig' || res.status === 413 ? 'tooBig' : 'notImage';
  } catch {
    return 'notImage';
  }
}

/** What the box shows: the choice not yet saved, otherwise the saved picture. */
function usePreview(pick: PicturePick, saved: string) {
  const local = useMemo(() => (pick instanceof File ? URL.createObjectURL(pick) : ''), [pick]);
  useEffect(() => () => { if (local) URL.revokeObjectURL(local); }, [local]);
  return pick === 'default' ? '/pwa/login.jpg' : local || saved;
}

/** The picture on the sign-in screen. Super admin only; saved by the screen's Save button and checked again on the server. */
export function LoginPicture({ version, pick, onPick, busy }: { version: number; pick: PicturePick; onPick: (pick: PicturePick) => void; busy: boolean }) {
  const t = useT();
  const preview = usePreview(pick, `/api/login-image?v=${version}`);
  return (
    <section className={`${card} flex items-center gap-4`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- our own route, or a file not yet uploaded */}
      <img src={preview} alt="" className="h-20 w-32 shrink-0 rounded-[4px] border border-border bg-muted object-cover" />
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-semibold">{t('loginPicture')}</h2>
        <p className="text-xs text-muted-foreground">{t('loginPictureHint')}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <label className={`${button} !h-8 cursor-pointer !px-3 text-xs`}>
            {t('changePicture')}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={(e) => { onPick(e.target.files?.[0] ?? null); e.target.value = ''; }} />
          </label>
          <button type="button" className={`${ghost} !h-8 !px-3 text-xs`} disabled={busy || pick === 'default' || (version === 0 && !pick)} onClick={() => onPick(version === 0 ? null : 'default')}>{t('defaultPicture')}</button>
        </div>
      </div>
    </section>
  );
}
