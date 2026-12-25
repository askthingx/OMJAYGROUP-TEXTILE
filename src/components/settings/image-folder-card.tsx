'use client';

import { Field } from '@/components/ui/field';
import { useT } from '@/components/ui/language-provider';
import { card, ghost } from '@/components/ui/styles';

/** Super admin only: the outlet id new uploads are stored under. */
export function ImageFolderCard({ current, imported, value, onChange }: {
  current: string | null;
  imported: { id: string; name: string }[];
  value: string;
  onChange: (outletId: string) => void;
}) {
  const t = useT();

  return (
    <section className={`${card} grid content-start gap-2`}>
      <h2 className="font-semibold">{t('imageFolder')}</h2>
      <p className="break-all text-sm text-muted-foreground">{t('imageFolderNow')}: <strong>{current ?? t('imageFolderNone')}</strong></p>
      <Field label={t('outletId')} name="outletId" value={value} onChange={(e) => onChange(e.target.value)} maxLength={64} autoComplete="off" spellCheck={false} />
      <p className="text-xs text-muted-foreground">{t('imageFolderHint')}</p>
      {imported.length > 0 && (
        <div>
          <p className="mb-1 text-xs font-semibold text-muted-foreground">{t('importedOutlets')}</p>
          <div className="flex flex-wrap gap-2">
            {imported.map((o) => (
              <button key={o.id} type="button" title={o.id} aria-pressed={value === o.id} onClick={() => onChange(o.id)} className={`${ghost} max-w-full aria-pressed:border-ring`}>
                <span className="truncate">{o.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
