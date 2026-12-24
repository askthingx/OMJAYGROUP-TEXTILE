/** The stitched "MT" seal. Its parts draw themselves in, starting after `delay` seconds. */
export function Emblem({ className, delay = 0 }: { className?: string; delay?: number }) {
  const after = (seconds: number) => ({ animationDelay: `${delay + seconds}s` });
  return (
    <svg viewBox="0 0 120 120" aria-hidden className={`drop-shadow-[0_0_18px_color-mix(in_oklch,var(--tx-va)_55%,transparent)] ${className ?? ''}`}>
      <linearGradient id="emblem-fill" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="var(--tx-va)" />
        <stop offset="1" stopColor="var(--tx-deliv)" />
      </linearGradient>
      <circle cx="60" cy="60" r="54" fill="url(#emblem-fill)" className="origin-center animate-rise motion-reduce:animate-none" style={after(0)} />
      <circle cx="60" cy="60" r="46" fill="none" stroke="var(--card)" strokeWidth="2.5" pathLength={1} strokeDasharray="1" className="animate-stitch motion-reduce:animate-none" style={after(0.2)} />
      <circle cx="60" cy="60" r="50" fill="none" stroke="var(--card)" strokeWidth="1.5" strokeDasharray="4 5" className="animate-rise motion-reduce:animate-none" style={after(0.7)} />
      <text x="60" y="73" textAnchor="middle" fontSize="38" fontWeight="700" fill="var(--card)" fontFamily="system-ui, sans-serif" className="origin-center animate-rise motion-reduce:animate-none" style={after(0.4)}>MT</text>
    </svg>
  );
}
