import type { Box, Point } from './geometry';

export type FontId = 'sans' | 'serif' | 'mono' | 'hand';
type Base = Box & { id: string; page: number; rot: number; opacity: number };

export type TextEl = Base & {
  type: 'text'; text: string; font: FontId; size: number; bold: boolean; italic: boolean;
  color: string; align: 'left' | 'center' | 'right'; autoWidth: boolean;
  /** Line breaks as laid out in the preview, so the export cannot wrap differently. */
  lines: string[];
};
export type ImageEl = Base & { type: 'image'; asset: string; role: 'signature' | 'image' };
export type ShapeEl = Base & { type: 'rect' | 'ellipse'; stroke: string; strokeWidth: number; fill: string | null };
export type LineEl = Base & { type: 'line' | 'arrow'; stroke: string; strokeWidth: number };
export type PenEl = Base & { type: 'pen'; points: Point[]; stroke: string; strokeWidth: number };
export type HighlightEl = Base & { type: 'highlight'; fill: string };
export type MarkEl = Base & { type: 'mark'; mark: 'check' | 'cross' | 'dot'; stroke: string };
export type NoteEl = Base & { type: 'note'; text: string; fill: string };
export type El = TextEl | ImageEl | ShapeEl | LineEl | PenEl | HighlightEl | MarkEl | NoteEl;

export const LINE_HEIGHT = 1.25;
/** Baseline position inside a line, as a share of the font size. */
export const BASELINE = 0.95;

export type Seg = ['M' | 'L', number, number] | ['C', number, number, number, number, number, number];

/** Smooth a freehand stroke. Points are stored 0–1 so that strokes scale with their box. */
export function penSegments(points: Point[], w: number, h: number): Seg[] {
  const p = points.map((q) => ({ x: q.x * w, y: q.y * h }));
  const first = p[0];
  if (!first) return [];
  const out: Seg[] = [['M', first.x, first.y]];
  if (p.length === 1) return [...out, ['L', first.x + 0.01, first.y]];
  let cur = first;
  const quad = (c: Point, to: Point) => {
    out.push(['C', cur.x + (2 / 3) * (c.x - cur.x), cur.y + (2 / 3) * (c.y - cur.y),
      to.x + (2 / 3) * (c.x - to.x), to.y + (2 / 3) * (c.y - to.y), to.x, to.y]);
    cur = to;
  };
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i]!, b = p[i + 1]!;
    quad(a, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  }
  const last = p[p.length - 1]!;
  out.push(['L', last.x, last.y]);
  return out;
}

export function ellipseSegments(w: number, h: number, inset = 0): Seg[] {
  const rx = Math.max(0, w / 2 - inset), ry = Math.max(0, h / 2 - inset), cx = w / 2, cy = h / 2, k = 0.5522847498;
  return [
    ['M', cx + rx, cy],
    ['C', cx + rx, cy + ry * k, cx + rx * k, cy + ry, cx, cy + ry],
    ['C', cx - rx * k, cy + ry, cx - rx, cy + ry * k, cx - rx, cy],
    ['C', cx - rx, cy - ry * k, cx - rx * k, cy - ry, cx, cy - ry],
    ['C', cx + rx * k, cy - ry, cx + rx, cy - ry * k, cx + rx, cy],
  ];
}

export function markSegments(mark: MarkEl['mark'], w: number, h: number): Seg[] {
  if (mark === 'check') return [['M', w * 0.14, h * 0.55], ['L', w * 0.4, h * 0.82], ['L', w * 0.88, h * 0.2]];
  if (mark === 'cross') return [['M', w * 0.18, h * 0.18], ['L', w * 0.82, h * 0.82], ['M', w * 0.82, h * 0.18], ['L', w * 0.18, h * 0.82]];
  return ellipseSegments(w, h, Math.min(w, h) * 0.25);
}

export const lineY = (el: LineEl) => el.h / 2;
export function arrowHead(el: LineEl): Seg[] {
  const s = Math.max(7, el.strokeWidth * 3.5), y = lineY(el);
  return [['M', el.w - s, y - s * 0.6], ['L', el.w - el.strokeWidth / 2, y], ['L', el.w - s, y + s * 0.6]];
}

const n = (v: number) => +v.toFixed(3);
export const toPathData = (segs: Seg[]) => segs.map(([c, ...v]) => c + v.map(n).join(' ')).join('');

export const describe = (el: El): string => {
  switch (el.type) {
    case 'text': return `Text: ${el.text.slice(0, 40) || 'empty'}`;
    case 'image': return el.role === 'signature' ? 'Signature' : 'Image';
    case 'rect': return 'Rectangle';
    case 'ellipse': return 'Ellipse';
    case 'line': return 'Line';
    case 'arrow': return 'Arrow';
    case 'pen': return 'Freehand drawing';
    case 'highlight': return 'Highlight';
    case 'mark': return el.mark === 'check' ? 'Check mark' : el.mark === 'cross' ? 'Cross mark' : 'Dot';
    case 'note': return `Note: ${el.text.slice(0, 40) || 'empty'}`;
  }
};
