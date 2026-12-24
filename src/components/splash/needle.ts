/** The splash animation: a needle stitches the letters onto cloth. */
export const DURATION = 4400;

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const ease = (n: number) => 1 - (1 - n) ** 3;

/** Where the stitched cloth sits: just above the middle, leaving room for the name. */
function centre(width: number, height: number) {
  return { x: width / 2, y: height / 2 - 0.44 * Math.min(150, height * 0.21) };
}

function line(ctx: CanvasRenderingContext2D, points: number[][], width: number, style: string) {
  ctx.lineWidth = width;
  ctx.strokeStyle = style;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
}

/** A band of light passing once over a finished piece. */
function shine(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, progress: number) {
  if (progress <= 0 || progress >= 1) return;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 18);
  ctx.clip();
  const at = x - 120 + (w + 240) * progress;
  const glow = ctx.createLinearGradient(at - 90, y, at + 90, y + h * 0.5);
  glow.addColorStop(0, 'rgba(255,255,255,0)');
  glow.addColorStop(0.5, 'rgba(255,255,255,0.45)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

// O and J as strokes inside a 2.3 x 1 box.
const LETTERS = [
  Array.from({ length: 33 }, (_, i) => [0.5 - 0.5 * Math.sin((i * Math.PI) / 16), 0.5 - 0.5 * Math.cos((i * Math.PI) / 16)]),
  [[1.35, 0], [2.25, 0]],
  [[1.95, 0], [1.95, 0.72], [1.9, 0.89], [1.77, 0.98], [1.62, 1], [1.47, 0.95], [1.38, 0.84], [1.35, 0.72]],
];

export function draw(ctx: CanvasRenderingContext2D, width: number, height: number, time: number) {
  ctx.clearRect(0, 0, width, height);
  const c = centre(width, height);
  const w = Math.min(440, width - 32);
  const h = Math.min(230, height * 0.34);
  const left = c.x - w / 2;
  const top = c.y - h / 2;
  const appear = ease(clamp(time / 500));

  ctx.save();
  ctx.globalAlpha = appear;
  ctx.shadowColor = 'rgba(60,30,20,0.35)';
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = 'oklch(0.45 0.13 30)';
  ctx.beginPath();
  ctx.roundRect(left, top, w, h, 18);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.clip();
  // The weave of the fabric.
  for (let x = left; x < left + w; x += 4) line(ctx, [[x, top], [x, top + h]], 1, 'rgba(255,255,255,0.06)');
  for (let y = top; y < top + h; y += 4) line(ctx, [[left, y], [left + w, y]], 1, 'rgba(0,0,0,0.12)');
  ctx.restore();

  ctx.setLineDash([9, 6]);
  line(ctx, [[left + 12, top + 12], [left + w - 12, top + 12], [left + w - 12, top + h - 12], [left + 12, top + h - 12], [left + 12, top + 12]], 2, 'rgba(255,240,215,0.55)');
  ctx.setLineDash([]);

  const unit = Math.min((w - 90) / 2.3, h - 80);
  const ox = c.x - unit * 1.15;
  const oy = c.y - unit / 2;
  const strokes = LETTERS.map((s) => s.map(([x, y]) => [ox + x * unit, oy + y * unit]));
  const segments = strokes.flatMap((s) => s.slice(1).map((to, i) => ({ from: s[i], to, size: Math.hypot(to[0] - s[i][0], to[1] - s[i][1]) })));
  const total = segments.reduce((sum, s) => sum + s.size, 0);
  let left_ = total * clamp((time - 450) / 2600);
  let tip = segments[0].from;
  for (const s of segments) {
    if (left_ <= 0) break;
    const part = Math.min(1, left_ / s.size);
    tip = [s.from[0] + (s.to[0] - s.from[0]) * part, s.from[1] + (s.to[1] - s.from[1]) * part];
    ctx.setLineDash([11, 6]);
    line(ctx, [[s.from[0] + 2, s.from[1] + 3], [tip[0] + 2, tip[1] + 3]], 8, 'rgba(0,0,0,0.3)');
    line(ctx, [s.from, tip], 8, 'oklch(0.92 0.07 85)');
    ctx.setLineDash([]);
    left_ -= s.size;
  }

  // The needle lifts away once the last stitch is in.
  const leaving = ease(clamp((time - 3050) / 500));
  if (time > 300 && leaving < 1) {
    const bob = leaving ? 0 : Math.abs(Math.sin(time / 55)) * 16;
    const x = tip[0] + leaving * 120;
    const y = tip[1] - bob - leaving * 160;
    ctx.globalAlpha = 1 - leaving;
    // Spool that feeds the needle, and the foot that holds the cloth down.
    const sx = left + w - 20;
    ctx.fillStyle = 'oklch(0.62 0.06 70)';
    ctx.fillRect(sx - 14, top - 80, 28, 6);
    ctx.fillRect(sx - 14, top - 48, 28, 6);
    ctx.fillStyle = 'oklch(0.8 0.12 85)';
    ctx.fillRect(sx - 9, top - 74, 18, 26);
    for (let k = 0; k < 26; k += 4) line(ctx, [[sx - 9, top - 74 + k + 2], [sx + 9, top - 74 + k]], 1, 'rgba(0,0,0,0.25)');
    line(ctx, [[sx, top - 60], [x + 30, y - 90], [x, y - 14]], 2, 'oklch(0.92 0.07 85)');
    line(ctx, [[x + 12, y - 40], [x + 12, tip[1] - 2], [x + 2, tip[1] + 2]], 4, '#9ca3af');
    const steel = ctx.createLinearGradient(x - 5, 0, x + 5, 0);
    steel.addColorStop(0, '#6b7280');
    steel.addColorStop(0.5, '#f9fafb');
    steel.addColorStop(1, '#6b7280');
    ctx.fillStyle = steel;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - 4, y - 16);
    ctx.lineTo(x - 4, y - 76);
    ctx.lineTo(x + 4, y - 76);
    ctx.lineTo(x + 4, y - 16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#374151';
    ctx.fillRect(x - 8, y - 92, 16, 18);
    ctx.fillRect(x - 1.5, y - 30, 3, 9);
    ctx.globalAlpha = 1;
  }
  shine(ctx, left, top, w, h, (time - 3300) / 900);
}
