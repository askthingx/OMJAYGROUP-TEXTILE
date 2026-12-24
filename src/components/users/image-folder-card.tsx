'use client';

import { useState } from 'react';
import { saveImageFolder } from '@/app/(app)/users/actions';
import { ActionForm } from '@/components/ui/action-form';
import { Field } from '@/components/ui/field';
import { useT } from '@/components/ui/language-provider';
import { card, ghost } from '@/components/ui/styles';

/** Super admin only: the outlet id new uploads are stored under. */
export function ImageFolderCard({ current, imported }: { current: string | null; imported: { id: string; name: string }[] }) {
  const t = useT();
  const [value, setValue] = useState(current ?? '');

  return (
    <section className={`${card} max-w-xl`}>
      <h2 className="font-semibold">{t('imageFolder')}</h2>
      <p className="mb-3 break-all text-sm text-muted-foreground">{t('imageFolderNow')}: <strong>{current ?? t('imageFolderNone')}</strong></p>
      <ActionForm action={saveImageFolder} submitLabel={t('save')} className="grid gap-2">
        <Field label={t('outletId')} name="outletId" value={value} onChange={(e) => setValue(e.target.value)} maxLength={64} autoComplete="off" spellCheck={false} />
        <p className="text-xs text-muted-foreground">{t('imageFolderHint')}</p>
        {imported.length > 0 && (
          <div>
            <p className="mb-1 text-xs font-semibold text-muted-foreground">{t('importedOutlets')}</p>
            <div className="flex flex-wrap gap-2">
              {imported.map((o) => (
                <button key={o.id} type="button" title={o.id} aria-pressed={value === o.id} onClick={() => setValue(o.id)} className={`${ghost} max-w-full aria-pressed:border-ring`}>
                  <span className="truncate">{o.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </ActionForm>
    </section>
  );
}
