import type { PDFImage } from '@cantoo/pdf-lib';
import { mul, rotate, translate } from '../../lib/geometry';
import type { FontId } from '../../lib/elements';
import { FontSet } from '../fonts';
import { loadPdf, savePdf, Surface } from '../pdf';
import { breathe, type Ctx } from '../context';

export type WatermarkOptions = {
  text: string; font: FontId; size: number; color: string; opacity: number; angle: number; layout: 'center' | 'tile';
  image?: { bytes: Uint8Array; type: 'png' | 'jpg' } | null; imageScale: number; pages: number[] | null;
};
export async function watermark({ bytes, o }: { bytes: Uint8Array; o: WatermarkOptions }, ctx: Ctx) {
  const doc = await loadPdf(bytes), fonts = new FontSet(doc);
  let img: PDFImage | null = null;
  if (o.image) img = o.image.type === 'png' ? await doc.embedPng(o.image.bytes) : await doc.embedJpg(o.image.bytes);
  const style = { font: o.font, bold: true, italic: false };
  const segs = img ? [] : await fonts.segments(o.text, style, o.size, o.color);
  const pages = o.pages ?? doc.getPageIndices();
  for (const [i, n] of pages.entries()) {
    const s = new Surface(doc.getPage(n));
    const { w, h } = s.size;
    const mw = img ? w * o.imageScale : segs.reduce((a, g) => a + g.width, 0);
    const mh = img ? (mw * img.height) / img.width : o.size;
    const at = async (cx: number, cy: number) => {
      s.save().transform(mul(translate(cx, cy), rotate(o.angle))).state(o.opacity);
      if (img) s.image(img, -mw / 2, -mh / 2, mw, mh);
      else await s.text(segs, -mw / 2, mh * 0.35, o.size, o.color);
      s.restore();
    };
    if (o.layout === 'center') await at(w / 2, h / 2);
    else {
      const dx = Math.max(mw * 1.35, 60), dy = Math.max(mh * 4, 90), r = Math.hypot(w, h) / 2;
      for (let y = -Math.ceil(r / dy); y <= Math.ceil(r / dy); y++)
        for (let x = -Math.ceil(r / dx); x <= Math.ceil(r / dx); x++) {
          const a = (o.angle * Math.PI) / 180, px = (x + (y % 2 ? 0.5 : 0)) * dx, py = y * dy;
          const cx = w / 2 + px * Math.cos(a) - py * Math.sin(a), cy = h / 2 + px * Math.sin(a) + py * Math.cos(a);
          if (cx > -mw && cx < w + mw && cy > -mw && cy < h + mw) await at(cx, cy);
        }
    }
    s.commit();
    ctx.progress(i + 1, pages.length);
    if (i % 10 === 9) await breathe();
  }
  return savePdf(doc);
}

export type NumberOptions = {
  position: 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-center' | 'bottom-right';
  format: string; start: number; skipFirst: boolean; font: FontId; size: number; color: string; margin: number;
};
export const formatNumber = (f: string, n: number, total: number) => f.replaceAll('{n}', String(n)).replaceAll('{total}', String(total));
export async function pageNumbers({ bytes, o }: { bytes: Uint8Array; o: NumberOptions }, ctx: Ctx) {
  const doc = await loadPdf(bytes), fonts = new FontSet(doc), count = doc.getPageCount();
  const from = o.skipFirst ? 1 : 0, total = o.start + (count - from) - 1;
  for (let i = from; i < count; i++) {
    const s = new Surface(doc.getPage(i));
    const segs = await fonts.segments(formatNumber(o.format, o.start + i - from, total), { font: o.font, bold: false, italic: false }, o.size, o.color);
    const w = segs.reduce((a, g) => a + g.width, 0), [v, hz] = o.position.split('-');
    const x = hz === 'left' ? o.margin : hz === 'right' ? s.size.w - o.margin - w : (s.size.w - w) / 2;
    await s.text(segs, x, v === 'top' ? o.margin + o.size * 0.75 : s.size.h - o.margin, o.size, o.color);
    s.commit();
    ctx.progress(i + 1, count);
  }
  return savePdf(doc);
}
