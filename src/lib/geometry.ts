/** Affine matrix in PDF order: x' = a·x + c·y + e, y' = b·x + d·y + f */
export type Matrix = readonly [number, number, number, number, number, number];
export type Point = { x: number; y: number };
export type Box = { x: number; y: number; w: number; h: number };
export type PageBox = readonly [x0: number, y0: number, x1: number, y1: number];

/** m then n is written mul(n, m): the result applies m first. */
export const mul = (n: Matrix, m: Matrix): Matrix => [
  n[0] * m[0] + n[2] * m[1],
  n[1] * m[0] + n[3] * m[1],
  n[0] * m[2] + n[2] * m[3],
  n[1] * m[2] + n[3] * m[3],
  n[0] * m[4] + n[2] * m[5] + n[4],
  n[1] * m[4] + n[3] * m[5] + n[5],
];
export const apply = (m: Matrix, p: Point): Point => ({
  x: m[0] * p.x + m[2] * p.y + m[4],
  y: m[1] * p.x + m[3] * p.y + m[5],
});
export const translate = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y];
export const rad = (deg: number) => (deg * Math.PI) / 180;
/** Clockwise on screen, because visual space has y pointing down. */
export const rotate = (deg: number): Matrix => {
  const c = Math.cos(rad(deg)), s = Math.sin(rad(deg));
  return [c, s, -s, c, 0, 0];
};

export const normalizeRotation = (r: number) => (((Math.round(r / 90) * 90) % 360) + 360) % 360;

/**
 * Visual space is what the reader sees: origin top-left, y down, in points, after
 * CropBox, /Rotate and /UserUnit. This matrix takes it back to PDF user space.
 * It is the exact inverse of PDF.js's viewport transform at scale 1.
 */
export function visualToPdf([x0, y0, x1, y1]: PageBox, rotation: number, userUnit = 1): Matrix {
  const k = 1 / userUnit;
  switch (normalizeRotation(rotation)) {
    case 90: return [0, k, k, 0, x0, y0];
    case 180: return [-k, 0, 0, k, x1, y0];
    case 270: return [0, -k, -k, 0, x1, y1];
    default: return [k, 0, 0, -k, x0, y1];
  }
}

export function visualSize([x0, y0, x1, y1]: PageBox, rotation: number, userUnit = 1) {
  const w = (x1 - x0) * userUnit, h = (y1 - y0) * userUnit;
  return normalizeRotation(rotation) % 180 ? { w: h, h: w } : { w, h };
}

/** Local element space (origin at the unrotated top-left) to visual space. */
export const elementMatrix = (b: Box, rot: number): Matrix =>
  mul(mul(translate(b.x + b.w / 2, b.y + b.h / 2), rotate(rot)), translate(-b.w / 2, -b.h / 2));

export function corners(b: Box, rot: number): Point[] {
  const m = elementMatrix(b, rot);
  return [{ x: 0, y: 0 }, { x: b.w, y: 0 }, { x: b.w, y: b.h }, { x: 0, y: b.h }].map((p) => apply(m, p));
}

export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export const HANDLE_DIR: Record<Handle, [number, number]> = {
  nw: [-1, -1], n: [0, -1], ne: [1, -1], e: [1, 0], se: [1, 1], s: [0, 1], sw: [-1, 1], w: [-1, 0],
};

/**
 * Resize a rotated box by dragging one handle, keeping the opposite handle still.
 * dx, dy are the pointer movement in visual space.
 */
export function resizeBox(b: Box, rot: number, handle: Handle, dx: number, dy: number, keepRatio: boolean, min = 6): Box {
  const [hx, hy] = HANDLE_DIR[handle];
  const c = Math.cos(rad(-rot)), s = Math.sin(rad(-rot));
  const lx = dx * c - dy * s, ly = dx * s + dy * c;
  let w = Math.max(min, b.w + lx * hx), h = Math.max(min, b.h + ly * hy);
  if (keepRatio && b.w > 0 && b.h > 0) {
    const kx = w / b.w, ky = h / b.h;
    let k = hx && hy ? (Math.abs(kx - 1) > Math.abs(ky - 1) ? kx : ky) : hx ? kx : ky;
    k = Math.max(k, min / Math.min(b.w, b.h));
    w = b.w * k; h = b.h * k;
  }
  // The centre moves by half the growth, along the box's own axes.
  const gx = ((w - b.w) / 2) * hx, gy = ((h - b.h) / 2) * hy;
  const C = Math.cos(rad(rot)), S = Math.sin(rad(rot));
  const cx = b.x + b.w / 2 + gx * C - gy * S, cy = b.y + b.h / 2 + gx * S + gy * C;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Keep an element reachable: its centre may not leave the page. */
export const clampToPage = <T extends Box>(b: T, page: { w: number; h: number }): T => ({
  ...b,
  x: clamp(b.x, -b.w / 2, page.w - b.w / 2),
  y: clamp(b.y, -b.h / 2, page.h - b.h / 2),
});
