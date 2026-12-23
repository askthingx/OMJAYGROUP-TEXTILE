'use client';

import { Factory, RotateCcw, Scissors, Search, Sparkles, Truck, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { SectionMode, Section } from '@/lib/sections';

/** One recognisable icon per section, so a worker reads the bar by shape + colour, not words.
 *  `machine` (Production) used to read as `Cog` — a settings/gear icon, which read as "this
 *  section configures something" rather than "this is where the machine production happens".
 *  `Factory` actually looks like the process it represents. */
export const SECTION_ICON: Record<Section, LucideIcon> = {
  raw_receive: Search,
  machine: Factory,
  stitch: Scissors,
  value_add: Sparkles,
  delivery: Truck,
  refinish: RotateCcw,
};

/**
 * The floating 5-step bar, in the module's warm language: a soft glass panel; the active section is
 * lifted and wears its department colour; view-only ones sit flat and grey (still tappable, they open
 * read-only). Count badges show how much is at each. Hidden sections are already dropped by `barSections`.
 */
/** One station of the bar: a main step of the flow (its own included) the user may work at or look at. */
export interface Station {
  /** The main step's key (built-in, or the flow's). */
  key: string;
  /** Stage key used by counts. */
  stage: string;
  /** The built-in main step whose colour, icon and permissions it uses. */
  base: Section;
  name: string;
  color: string;
  mode: SectionMode;
  /** Shown steps in it. */
  steps: number[];
}

export function ProcessBar({ sections, active, counts, onSelect }: {
  sections: Station[];
  active: string | null;
  counts: Record<string, number | undefined>;
  onSelect: (key: string) => void;
}) {
  if (sections.length === 0) return null;

  return (
    <nav
      aria-label="Menu"
      className={cn(
        'fixed inset-x-0 bottom-0 z-30 flex items-end justify-around gap-1 border-t border-border bg-card/95 px-2.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl',
        'md:static md:mx-auto md:w-full md:max-w-md md:rounded-[18px] md:border md:bg-card/80 md:pb-2 t-shadow',
      )}
    >
      {sections.map(({ key, stage, base, name, color, mode }) => {
        const Icon = SECTION_ICON[base];
        const isActive = key === active;
        const n = counts[stage];
        const barLabel = name;
        return (
          <button
            key={key}
            type="button"
            onClick={() => onSelect(key)}
            aria-current={isActive ? 'page' : undefined}
            title={name}
            className="relative flex flex-1 flex-col items-center gap-1"
          >
            <span
              className={cn(
                'grid place-items-center transition-all duration-200',
                isActive
                  ? 't-shadow h-[46px] w-[46px] -translate-y-3 rounded-[15px] text-white'
                  : mode === 'view'
                    ? 'h-[34px] w-[34px] rounded-[11px] bg-muted text-muted-foreground'
                    : 'h-[34px] w-[34px] rounded-[11px] bg-muted text-foreground',
              )}
              style={isActive ? { backgroundColor: color } : undefined}
            >
              <Icon className={isActive ? 'h-5 w-5' : 'h-4 w-4'} />
            </span>
            <span
              className={cn('max-w-full truncate text-[length:var(--tx-fs-10,10px)] leading-none', isActive ? '-mt-2 font-bold' : 'font-semibold text-muted-foreground')}
              style={isActive ? { color: color } : undefined}
            >
              {barLabel}
            </span>
            {typeof n === 'number' && n > 0 && (
              <span
                className={cn(
                  'absolute right-0 top-0 grid h-[20px] min-w-[20px] place-items-center rounded-full px-1.5 text-[length:var(--tx-fs-10,10px)] font-bold tabular-nums text-white',
                  !isActive && 'bg-foreground text-background',
                )}
                style={isActive ? { backgroundColor: color } : undefined}
              >
                {n}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
