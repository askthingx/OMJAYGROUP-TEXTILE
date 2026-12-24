'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useT } from '@/components/ui/language-provider';
import { draw, DURATION } from './needle';

const NAME = ['OM', 'JAY', 'CREATION'];

export function Splash() {
  const t = useT();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<'playing' | 'leaving' | 'done'>('playing');
  const leave = useCallback(() => {
    setPhase((current) => (current === 'playing' ? 'leaving' : current));
  }, []);

  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext('2d');
    if (!element || !ctx) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const paint = (time: number) => draw(ctx, window.innerWidth, window.innerHeight, time);
    let finished = still;
    const resize = () => {
      const ratio = window.devicePixelRatio || 1;
      element.width = window.innerWidth * ratio;
      element.height = window.innerHeight * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      if (finished) paint(DURATION);
    };
    resize();
    window.addEventListener('resize', resize);
    let frame = 0;
    const started = performance.now();
    const tick = (now: number) => {
      paint(now - started);
      finished = now - started >= DURATION;
      if (!finished) frame = requestAnimationFrame(tick);
    };
    if (!still) frame = requestAnimationFrame(tick);
    const timer = window.setTimeout(leave, still ? 1200 : DURATION);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      window.removeEventListener('resize', resize);
    };
  }, [leave]);

  if (phase === 'done') return null;

  return (
    <div
      role="presentation"
     
      onClick={leave}
      onTransitionEnd={(event) => event.target === event.currentTarget && setPhase('done')}
      className={`fixed inset-0 z-50 cursor-pointer overflow-hidden tx-page text-foreground transition duration-700 motion-reduce:transition-none ${phase === 'leaving' ? 'pointer-events-none scale-110 opacity-0' : ''}`}
    >
      <canvas ref={canvas} aria-hidden className="absolute inset-0 size-full" />

      <div className="absolute inset-x-0 top-[calc(50%+min(150px,21vh)*0.95)] px-4 text-center">
        <p className="flex flex-wrap justify-center gap-x-4 text-3xl font-bold tracking-[0.18em] sm:text-5xl">
          {NAME.map((word, index) => (
            <span key={word} className="animate-rise" style={{ animationDelay: `${2.4 + index * 0.2}s` }}>{word}</span>
          ))}
        </p>
        <p className="mt-4 animate-rise text-xs uppercase tracking-[0.5em] text-muted-foreground [animation-delay:3.1s]">{t('tagline')}</p>
      </div>

      <button type="button" onClick={leave} className="absolute bottom-6 right-6 h-9 rounded-full border border-border bg-card px-4 text-xs text-muted-foreground">
        {t('skip')}
      </button>
    </div>
  );
}
