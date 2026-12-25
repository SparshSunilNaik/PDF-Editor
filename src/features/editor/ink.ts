import type { SavedAsset } from '../../lib/db';
import { AppError } from '../../lib/errors';
import { canvasBlob } from '../../lib/pdfjs';

const make = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

/** Crop to the ink, so the signature's box is its real size and it lands where it looks like it will. */
export function trim(c: HTMLCanvasElement, pad = 4): HTMLCanvasElement | null {
  const g = c.getContext('2d', { willReadFrequently: true })!, { data } = g.getImageData(0, 0, c.width, c.height);
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (data[(y * c.width + x) * 4 + 3]! > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < x0) return null;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(c.width - 1, x1 + pad); y1 = Math.min(c.height - 1, y1 + pad);
  const o = make(x1 - x0 + 1, y1 - y0 + 1); o.getContext('2d')!.drawImage(c, -x0, -y0); return o;
}

/** Lift ink off photographed paper. The paper's own brightness is estimated per area, so shadows do not matter. */
export function liftInk(src: ImageBitmap, o: { strength: number; ink: string | null }): HTMLCanvasElement {
  const k = Math.min(1, 1400 / Math.max(src.width, src.height)), c = make(src.width * k, src.height * k), g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(src, 0, 0, c.width, c.height);
  const img = g.getImageData(0, 0, c.width, c.height), d = img.data, n = Math.max(8, Math.round(Math.max(c.width, c.height) / 24)), gw = Math.ceil(c.width / n), gh = Math.ceil(c.height / n), paper = new Float32Array(gw * gh);
  const lum = (i: number) => 0.3 * d[i]! + 0.59 * d[i + 1]! + 0.11 * d[i + 2]!;
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) { const v: number[] = []; for (let y = gy * n; y < Math.min(c.height, (gy + 1) * n); y += 2) for (let x = gx * n; x < Math.min(c.width, (gx + 1) * n); x += 2) v.push(lum((y * c.width + x) * 4)); v.sort((a, b) => a - b); paper[gy * gw + gx] = v[Math.floor(v.length * 0.85)] ?? 255; }
  // A cell full of ink would look like dark paper, so take the brightest neighbour.
  const P = paper.map((_, i) => { const x = i % gw, y = (i / gw) | 0; let m = 0; for (let yy = Math.max(0, y - 1); yy <= Math.min(gh - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(gw - 1, x + 1); xx++) m = Math.max(m, paper[yy * gw + xx]!); return m; });
  const lo = 0.06 + (1 - o.strength) * 0.28, hi = lo + 0.22, rgb = o.ink ? [1, 3, 5].map((i) => parseInt(o.ink!.slice(i, i + 2), 16)) : null;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const i = (y * c.width + x) * 4, u = Math.min(gw - 1, x / n), v = Math.min(gh - 1, y / n), ux = Math.min(gw - 1, (u | 0) + 1), vy = Math.min(gh - 1, (v | 0) + 1), fu = u - (u | 0), fv = v - (v | 0);
    const base = (P[(v | 0) * gw + (u | 0)]! * (1 - fu) + P[(v | 0) * gw + ux]! * fu) * (1 - fv) + (P[vy * gw + (u | 0)]! * (1 - fu) + P[vy * gw + ux]! * fu) * fv;
    const dark = 1 - lum(i) / Math.max(1, base), a = Math.min(1, Math.max(0, (dark - lo) / (hi - lo)));
    d[i + 3] = Math.round(d[i + 3]! * a);
    if (rgb) { d[i] = rgb[0]!; d[i + 1] = rgb[1]!; d[i + 2] = rgb[2]!; }
  }
  g.putImageData(img, 0, 0);
  return c;
}
/** Does this picture already have a transparent background? */
export function hasAlpha(src: ImageBitmap) {
  const c = make(Math.min(64, src.width), Math.min(64, src.height)), g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(src, 0, 0, c.width, c.height);
  const { data } = g.getImageData(0, 0, c.width, c.height); let clear = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i]! < 40) clear++;
  return clear > (data.length / 4) * 0.1;
}
export function plain(src: ImageBitmap, ink: string | null) {
  const k = Math.min(1, 1600 / Math.max(src.width, src.height)), c = make(src.width * k, src.height * k), g = c.getContext('2d')!;
  g.drawImage(src, 0, 0, c.width, c.height);
  if (ink) { g.globalCompositeOperation = 'source-in'; g.fillStyle = ink; g.fillRect(0, 0, c.width, c.height); }
  return c;
}

export type Stroke = { x: number; y: number; t: number; p: number }[];
/** A pen line that thins when the hand moves quickly, as ink does. */
export function drawStrokes(g: CanvasRenderingContext2D, strokes: Stroke[], ink: string, scale: number, weight: number) {
  g.strokeStyle = g.fillStyle = ink; g.lineCap = g.lineJoin = 'round';
  for (const s of strokes) {
    if (s.length === 1) { g.beginPath(); g.arc(s[0]!.x * scale, s[0]!.y * scale, weight * 0.75 * scale, 0, 7); g.fill(); continue; }
    let w = weight * 0.8, mx = s[0]!.x, my = s[0]!.y;
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1]!, b = s[i]!, v = Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1, b.t - a.t), target = b.p > 0 && b.p !== 0.5 ? weight * (0.45 + b.p * 1.1) : weight * Math.max(0.5, 1.3 - v * 0.42);
      w += (target - w) * 0.35;
      const nx = i === s.length - 1 ? b.x : (a.x + b.x) / 2, ny = i === s.length - 1 ? b.y : (a.y + b.y) / 2;
      g.lineWidth = w * scale; g.beginPath(); g.moveTo(mx * scale, my * scale); g.quadraticCurveTo(a.x * scale, a.y * scale, nx * scale, ny * scale); g.stroke();
      mx = nx; my = ny;
    }
  }
}
export async function typedInk(text: string, family: string, ink: string) {
  await document.fonts.load(`160px "${family}"`, text);
  const c = make(10, 10), g = c.getContext('2d')!; g.font = `160px "${family}"`;
  const w = g.measureText(text).width; c.width = Math.min(4000, w + 240); c.height = 460;
  g.font = `160px "${family}"`; g.fillStyle = ink; g.fillText(text, 120, 270); return c;
}
export async function toAsset(c: HTMLCanvasElement): Promise<SavedAsset> {
  const t = trim(c);
  if (!t) throw new AppError('empty', 'There is no ink here yet.');
  return { bytes: new Uint8Array(await (await canvasBlob(t, 'image/png')).arrayBuffer()), type: 'png', w: t.width, h: t.height };
}
