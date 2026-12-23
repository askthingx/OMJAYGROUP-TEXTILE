'use client';

import { useEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * The "command-center" building blocks shared across the screens — the Overview pipeline
 * and the Dashboard both hang off these. They read the futuristic token layer in theme.css
 * (`--tx-glass`, `--tx-stroke`, the per-stage accents) and take a stage colour per instance, so one
 * set of pieces carries the whole look. All motion is GPU-cheap and honours reduced-motion.
 */

const inr = (n: number) => n.toLocaleString('en-IN');
const reduced = () => typeof window !== 'undefined'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A number that eases up from 0 on mount and from its old value whenever it changes (static under reduced-motion). */
export function CountUp({ value, duration = 850, className }: { value: number; duration?: number; className?: string }) {
  const [display, setDisplay] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const to = value;
    const start0 = from.current;
    if (start0 === to) return; // already there — nothing to animate, no state churn
    // All setState happens inside rAF callbacks (never synchronously in the effect body), so a reduced-motion
    // jump is still a one-frame rAF rather than a cascading render.
    if (reduced()) {
      from.current = to;
      const id = requestAnimationFrame(() => setDisplay(to));
      return () => cancelAnimationFrame(id);
    }
    let t0: number | null = null;
    let id = requestAnimationFrame(function step(ts) {
      if (t0 === null) t0 = ts;
      const p = Math.min(1, (ts - t0) / duration);
      const e = 1 - Math.pow(1 - p, 3); // easeOutCubic
      setDisplay(Math.round(start0 + (to - start0) * e));
      if (p < 1) id = requestAnimationFrame(step);
      else from.current = to;
    });
    return () => cancelAnimationFrame(id);
  }, [value, duration]);
  return <span className={cn('tabular-nums', className)}>{inr(display)}</span>;
}

/** CSS custom props passed through `style` need a tiny cast to satisfy the DOM typings. */
type CSSVars = React.CSSProperties & Record<`--${string}`, string>;

/**
 * A glowing glass tile keyed to one stage colour — the atom of both the pipeline and the dashboard.
 * `neutral` swaps the accent for the plain foreground look (used by the "In Factory" total).
 */
export function GlowTile({
  color, name, Icon, value, suffix, sub, active, onClick, emphasis, neutral, animate = true, className,
}: {
  color: string;
  name: string;
  Icon: LucideIcon;
  value: number;
  /** Appended after the number, muted — e.g. "%", "d". */
  suffix?: string;
  /** Small line under the value (e.g. "Pcs · 11"). */
  sub?: string;
  active?: boolean;
  onClick?: () => void;
  /** Bigger min-width + number, for a hero-ish tile. */
  emphasis?: boolean;
  neutral?: boolean;
  animate?: boolean;
  className?: string;
}) {
  const accent = neutral ? 'var(--foreground)' : color;
  const style: CSSVars = {
    backgroundColor: `color-mix(in oklch, ${accent} ${neutral ? (active ? 10 : 5) : (active ? 18 : 10)}%, var(--card))`,
    border: active ? `1px solid ${accent}` : `1px solid color-mix(in oklch, ${accent} 26%, var(--tx-stroke))`,
    ...(active ? { boxShadow: `inset 0 0 0 1px ${accent}, 0 0 28px -10px ${accent}` } : {}),
  };
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      style={style}
      className={cn(
        't-shadow-sm group relative flex flex-col overflow-hidden rounded-[16px] p-3 text-left transition-[transform,box-shadow,background-color] duration-200',
        emphasis ? 'min-w-[96px] md:min-w-[150px] md:p-4' : 'min-w-[86px] md:min-w-[132px] md:p-3.5',
        onClick && 'hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      {/* Icon stacked ABOVE the label (the artifact's taller, better-proportioned node shape). */}
      <span
        className={cn('mb-3 grid h-7 w-7 shrink-0 place-items-center rounded-[9px] md:mb-4 md:h-[30px] md:w-[30px] md:rounded-[10px]', neutral ? 'bg-foreground text-background' : 'text-white')}
        style={neutral ? undefined : { backgroundColor: color, boxShadow: `0 0 18px -4px ${color}` }}
      ><Icon className="h-3.5 w-3.5 md:h-4 md:w-4" /></span>
      <span className="min-w-0 truncate text-[length:var(--tx-fs-11,11px)] font-semibold text-muted-foreground md:text-[12.5px]">{name}</span>
      <span
        className={cn('mt-1.5 truncate text-[20px] font-bold leading-none tabular-nums md:mt-2 md:text-[27px]', emphasis && 'md:text-[30px]')}
        style={neutral ? undefined : { color, textShadow: `0 0 22px color-mix(in oklch, ${color} 45%, transparent)` }}
      >
        {animate ? <CountUp value={value} /> : inr(value)}
        {suffix ? <span className="ml-0.5 text-[length:var(--tx-fs-11,11px)] font-semibold text-muted-foreground md:text-[length:var(--tx-fs-13,13px)]">{suffix}</span> : null}
      </span>
      {sub ? <span className="mt-1.5 truncate text-[9.5px] text-muted-foreground md:text-[10.5px]">{sub}</span> : null}
    </Tag>
  );
}

/** The animated conveyor segment that sits between two pipeline nodes. */
export function FlowConnector({ color }: { color: string }) {
  return (
    <div className="flex shrink-0 items-center px-0.5 md:px-1" aria-hidden>
      <div className="tx-flow-line h-[3px] w-4 md:w-8" style={{ '--tx-c': color } as CSSVars} />
    </div>
  );
}
