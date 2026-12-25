import { AppError } from '../../lib/errors';
import type { Box } from '../../lib/geometry';

export type ImageFormat = 'png' | 'jpg' | 'webp';
export type ImageJob = {
  crop?: Box; rotate?: 0 | 90 | 180 | 270; flipH?: boolean; flipV?: boolean;
  resize?: { mode: 'percent'; percent: number } | { mode: 'fit'; w: number; h: number; enlarge: boolean };
  format: ImageFormat; quality: number; background: string;
};
export const MIME: Record<ImageFormat, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
/** Safari refuses canvases beyond this area. */
const MAX_AREA = 16384 * 16384 / 4;

export async function image({ bytes, job }: { bytes: Uint8Array; job: ImageJob }) {
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(new Blob([bytes as BlobPart])); } // applies the EXIF orientation
  catch { throw new AppError('unsupported', 'Your browser cannot read this image. HEIC photos open in Safari only; export them as JPG first.'); }
  const crop = job.crop ?? { x: 0, y: 0, w: bmp.width, h: bmp.height };
  const turned = (job.rotate ?? 0) % 180 !== 0;
  let w = turned ? crop.h : crop.w, h = turned ? crop.w : crop.h;
  if (job.resize) {
    let k = job.resize.mode === 'percent' ? job.resize.percent / 100 : Math.min(job.resize.w / w, job.resize.h / h);
    if (job.resize.mode === 'fit' && !job.resize.enlarge) k = Math.min(1, k);
    w *= k; h *= k;
  }
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  if (w * h > MAX_AREA) throw new AppError('too-large', `${w} × ${h} pixels is more than a browser can draw. Choose a smaller size.`);
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d')!;
  if (job.format === 'jpg') { g.fillStyle = job.background; g.fillRect(0, 0, w, h); }
  g.imageSmoothingQuality = 'high';
  g.translate(w / 2, h / 2);
  g.scale(job.flipH ? -1 : 1, job.flipV ? -1 : 1);
  g.rotate(((job.rotate ?? 0) * Math.PI) / 180);
  const dw = turned ? h : w, dh = turned ? w : h;
  g.drawImage(bmp, crop.x, crop.y, crop.w, crop.h, -dw / 2, -dh / 2, dw, dh);
  bmp.close();
  let blob = await c.convertToBlob({ type: MIME[job.format], quality: job.quality });
  if (blob.type !== MIME[job.format]) {
    // Safari's canvas cannot write WebP, so use the real encoder compiled to WebAssembly.
    const { default: encode } = await import('@jsquash/webp/encode');
    blob = new Blob([await encode(g.getImageData(0, 0, w, h), { quality: Math.round(job.quality * 100) })], { type: MIME.webp });
  }
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w, h };
}
