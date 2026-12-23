export const DURATION = 4400;
// The department colours of the app, woven through warm undyed yarn.
const WARP = ['oklch(0.5 0.09 255)', 'oklch(0.54 0.14 60)', 'oklch(0.5 0.16 300)', 'oklch(0.5 0.12 168)', 'oklch(0.5 0.15 248)'];
const WEFT = ['oklch(0.82 0.08 80)', 'oklch(0.92 0.02 85)', 'oklch(0.74 0.09 30)', 'oklch(0.8 0.06 168)'];

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const ease = (n: number) => 1 - (1 - n) ** 3;

/** One twisted yarn: shadow, body, highlight and the slant of the twist. */
function yarn(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, width: number, color: string) {
  ctx.lineCap = 'round';
  const line = (w: number, style: string, offset = 0) => {
    ctx.lineWidth = w;
    ctx.strokeStyle = style;
    ctx.beginPath();
    ctx.moveTo(x1 + offset, y1 + offset);
    ctx.lineTo(x2 + offset, y2 + offset);
    ctx.stroke();
  };
  line(width + 2, 'rgba(60,45,25,0.18)', 1);
  line(width, color);
  ctx.setLineDash([2, 5]);
  line(width * 0.8, 'rgba(0,0,0,0.22)');
  ctx.setLineDash([]);
  line(width * 0.25, 'rgba(255,255,255,0.35)', -width * 0.18);
}

/** The loom: warp threads drop, then the shuttle carries weft threads over and under them. */
export function draw(ctx: CanvasRenderingContext2D, width: number, height: number, time: number) {
  ctx.clearRect(0, 0, width, height);
  const clothW = Math.min(520, width - 40);
  const clothH = Math.min(300, height * 0.42);
  const left = (width - clothW) / 2;
  const top = height / 2 - clothH * 0.72;
  const columns = Math.max(12, Math.round(clothW / 24));
  const rows = Math.max(9, Math.round(clothH / 24));
  const dx = clothW / columns;
  const dy = clothH / rows;
  const warpDrop = (j: number) => ease(clamp((time - j * 18) / 650));
  const weft = (i: number) => ease(clamp((time - 500 - i * 120) / 420));

  for (let j = 0; j < columns; j++) {
    const x = left + dx * (j + 0.5);
    if (warpDrop(j) > 0) yarn(ctx, x, top - 18, x, top - 18 + (clothH + 36) * warpDrop(j), dx * 0.56, WARP[j % WARP.length]);
  }

  for (let i = 0; i < rows; i++) {
    const progress = weft(i);
    if (progress <= 0) continue;
    const y = top + dy * (i + 0.5);
    const fromLeft = i % 2 === 0;
    const start = fromLeft ? left - 18 : left + clothW + 18;
    const tip = start + (fromLeft ? 1 : -1) * (clothW + 36) * progress;
    yarn(ctx, start, y, tip, y, dy * 0.56, WEFT[i % WEFT.length]);

    // Where this row passes under a warp thread, that thread goes back on top.
    for (let j = 0; j < columns; j++) {
      const x = left + dx * (j + 0.5);
      const passed = fromLeft ? tip > x + dx / 2 : tip < x - dx / 2;
      if (passed && (i + j) % 2 === 1) yarn(ctx, x, y - dy * 0.36, x, y + dy * 0.36, dx * 0.56, WARP[j % WARP.length]);
    }

    if (progress < 1) {
      ctx.save();
      ctx.shadowColor = 'oklch(0.7 0.14 70)';
      ctx.shadowBlur = 24;
      ctx.fillStyle = 'oklch(0.27 0.014 65)';
      ctx.beginPath();
      ctx.ellipse(tip, y, 13, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // A sweep of light across the finished cloth.
  const sweep = clamp((time - 2500) / 900);
  if (sweep > 0 && sweep < 1) {
    const x = left - 80 + (clothW + 160) * sweep;
    const glow = ctx.createLinearGradient(x - 70, 0, x + 70, 0);
    glow.addColorStop(0, 'rgba(255,255,255,0)');
    glow.addColorStop(0.5, 'rgba(255,255,255,0.55)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(left, top, clothW, clothH);
  }
}
