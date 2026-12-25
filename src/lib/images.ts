import { call } from '../engine/client';
import { AppError } from './errors';
import type { AppFile } from './files';

/** SVG can carry scripts and remote links. Clean it, then draw it as a picture, where neither can run. */
export async function svgToPng(bytes: Uint8Array): Promise<Uint8Array> {
  const { default: DOMPurify } = await import('dompurify');
  const clean = DOMPurify.sanitize(new TextDecoder().decode(bytes), { USE_PROFILES: { svg: true, svgFilters: true }, FORBID_TAGS: ['foreignObject', 'use'] });
  const svg = new DOMParser().parseFromString(clean, 'image/svg+xml').documentElement;
  if (svg.nodeName !== 'svg') throw new AppError('invalid', 'This SVG could not be read.');
  const vb = svg.getAttribute('viewBox')?.split(/[\s,]+/).map(Number), len = (a: string) => { const v = svg.getAttribute(a) ?? ''; return v.endsWith('%') ? NaN : parseFloat(v); };
  const w = len('width') || vb?.[2] || 512, h = len('height') || vb?.[3] || 512, k = Math.max(1, Math.min(4, 1600 / Math.max(w, h)));
  svg.setAttribute('width', String(w * k)); svg.setAttribute('height', String(h * k));
  if (!vb) svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
  try {
    const img = new Image(); img.src = url;
    await img.decode().catch(() => { throw new AppError('invalid', 'This SVG could not be drawn.'); });
    const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return new Uint8Array(await (await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('encode'))), 'image/png'))).arrayBuffer());
  } finally { URL.revokeObjectURL(url); }
}
/** Bytes any image operation can decode. */
export const rasterBytes = async (f: Pick<AppFile, 'bytes' | 'kind'>) => (f.kind === 'svg' ? svgToPng(f.bytes) : f.bytes);

const jpegTurned = (b: Uint8Array) => {
  // Look for an EXIF orientation other than 1; PDF readers ignore that tag, so such photos must be redrawn.
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let i = 2; i + 4 < b.length && b[i] === 0xff && b[i + 1] !== 0xda;) {
    const len = v.getUint16(i + 2);
    if (b[i + 1] === 0xe1 && v.getUint32(i + 4) === 0x45786966) {
      const t = i + 10, le = v.getUint16(t) === 0x4949, dir = t + v.getUint32(t + 4, le), n = v.getUint16(dir, le);
      for (let k = 0; k < n; k++) { const e = dir + 2 + k * 12; if (e + 10 > b.length) return true; if (v.getUint16(e, le) === 0x112) return v.getUint16(e + 8, le) !== 1; }
    }
    i += 2 + len;
  }
  return false;
};
export type Embeddable = { bytes: Uint8Array; type: 'png' | 'jpg'; w: number; h: number };
/** Turn any supported picture into something a PDF can hold, without touching files that already qualify. */
export async function embeddable(f: Pick<AppFile, 'bytes' | 'kind'>, maxSide = 4096): Promise<Embeddable> {
  const src = await rasterBytes(f), kind = f.kind === 'svg' ? 'png' : f.kind;
  if (kind === 'jpg' || kind === 'png') {
    const size = await dimensions(src);
    let ok = Math.max(size.w, size.h) <= maxSide;
    try { ok &&= kind === 'png' || !jpegTurned(src); } catch { ok = false; }
    if (ok) return { bytes: src, type: kind, ...size };
  }
  const format = kind === 'jpg' ? 'jpg' : 'png';
  const r = await call('image', { bytes: src, job: { format, quality: 0.92, background: '#ffffff', resize: { mode: 'fit', w: maxSide, h: maxSide, enlarge: false } } });
  return { ...r, type: format };
}
export async function dimensions(bytes: Uint8Array) {
  try { const b = await createImageBitmap(new Blob([bytes as BlobPart])), r = { w: b.width, h: b.height }; b.close(); return r; }
  catch { throw new AppError('unsupported', 'Your browser cannot read this image. HEIC photos open in Safari only; export them as JPG first.'); }
}
