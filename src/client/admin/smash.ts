import type { FaceAdjust } from '../../shared/types';

export const SMASH_SIZE = 900;

/** Two face halves with an obvious zigzag tear between them. */
export function drawSmash(ctx: CanvasRenderingContext2D, faces: [HTMLImageElement | null, FaceAdjust][]) {
  const S = SMASH_SIZE, mid = S / 2, teeth = 14, amp = 20;
  const seam = Array.from({ length: teeth + 1 }, (_, i): [number, number] => [mid + (i % 2 ? amp : -amp), (i * S) / teeth]);
  ctx.fillStyle = '#f3e3bb';
  ctx.fillRect(0, 0, S, S);
  faces.forEach(([img, a], side) => {
    if (!img) return;
    ctx.save();
    ctx.beginPath();
    const edge = side === 0 ? 0 : S;
    ctx.moveTo(edge, 0);
    seam.forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.lineTo(edge, S);
    ctx.closePath();
    ctx.clip();
    const scale = Math.max(S / img.naturalWidth, S / img.naturalHeight) * a.zoom;
    const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
    ctx.drawImage(img, (S - w) / 2 + a.x * S, (S - h) / 2 + a.y * S, w, h);
    ctx.restore();
  });
  ctx.lineJoin = 'miter';
  for (const [color, width] of [['#1c1a14', 24], ['#fff5dc', 14]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    seam.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
  }
}
