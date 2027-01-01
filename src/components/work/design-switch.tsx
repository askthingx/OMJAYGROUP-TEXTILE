'use client';

import { isFinished, lastDoneId, stepGroup, type StepConfig } from '@/lib/steps';
import { cn } from '@/lib/utils';
import { sectionDef, OK_COLOR } from '@/lib/sections';
import type { WorkKey } from '@/lib/i18n';
import type { Challan } from '@/services/challan.service';
import { useApp } from './provider';
import { ImageIcon } from 'lucide-react';

/** A design's position in a few words, in its department's colour (same wording as the status pill). */
function where(stepsDone: number, t: (k: WorkKey) => string, cfg: StepConfig, stepName: (n: number) => string): { label: string; color: string } {
  if (isFinished(cfg, stepsDone)) return { label: t('completedStatus'), color: OK_COLOR };
  const at = lastDoneId(cfg, stepsDone);
  if (at <= 0) return { label: t('notStarted'), color: sectionDef('raw_receive').color };
  return { label: stepName(at), color: sectionDef(stepGroup(cfg, at)).color };
}

/**
 * Picks what the challan page's steps below belong to: "All designs" (they move together, the slowest design's
 * level) or one design (only that design moves). Only shown when the challan has 2+ designs.
 * `value` is null for All, else a design id.
 */
export function DesignSwitch({ items, value, onChange }: {
  items: Challan['items'];
  value: string | null;
  onChange: (designId: string | null) => void;
}) {
  const { t, steps: cfg, stepName } = useApp();
  const chip = 'flex shrink-0 items-center gap-2 rounded-[14px] border-2 bg-card px-2 py-1.5 text-left transition';
  return (
    <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label={t('designs')}>
      <button
        type="button" role="tab" aria-selected={value === null} onClick={() => onChange(null)}
        className={cn(chip, 'min-h-12', value === null ? 'border-foreground' : 'border-border')}
      >
        <span className="px-1 text-sm font-bold">{t('allDesigns')}</span>
      </button>
      {items.map((i) => {
        const w = where(i.steps_done, t, cfg, stepName);
        return (
          <button
            key={i.design_id} type="button" role="tab" aria-selected={value === i.design_id} onClick={() => onChange(i.design_id)}
            className={cn(chip, value === i.design_id ? 'border-foreground' : 'border-border')}
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-[4px] border bg-muted">
              {i.thumbUrl ?? i.photoUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={(i.thumbUrl ?? i.photoUrl) as string} alt={i.design_no} className="h-full w-full object-cover" loading="lazy" />
                : <ImageIcon className="h-4 w-4 text-muted-foreground" />}
            </span>
            <span className="min-w-0">
              <span className="block max-w-32 truncate text-sm font-bold">{t('design')}-{i.design_no}</span>
              <span className="block max-w-32 truncate text-[length:var(--tx-fs-11,11px)] font-semibold" style={{ color: w.color }}>{w.label}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
