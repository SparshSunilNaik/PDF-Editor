import { PDFName, PDFNumber, PDFRawStream, PDFArray, PDFDict, decodePDFRawStream, type PDFObject } from '@cantoo/pdf-lib';
import { loadPdf, savePdf } from '../pdf';
import { repack } from './qpdf';
import { breathe, type Ctx } from '../context';

export type CompressLevel = 'lossless' | 'balanced' | 'small';
const LEVEL = { balanced: { side: 1700, q: 0.72 }, small: { side: 1100, q: 0.5 } } as const;

export async function compress({ bytes, level }: { bytes: Uint8Array; level: CompressLevel }, ctx: Ctx) {
  let best = bytes, images = 0;
  if (level !== 'lossless') {
    const doc = await loadPdf(bytes);
    images = await shrinkImages(doc, LEVEL[level], ctx);
    if (images) { const b = await savePdf(doc); if (b.length < best.length) best = b; else images = 0; }
  }
  try { const r = await repack({ bytes: best }); if (r.length < best.length) best = r; } catch { /* keep the version we have */ }
  return { bytes: best, images, changed: best !== bytes };
}

async function shrinkImages(doc: Awaited<ReturnType<typeof loadPdf>>, { side, q }: { side: number; q: number }, ctx: Ctx) {
  const { context } = doc, N = PDFName.of;
  const all = context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFRawStream && o.dict.get(N('Subtype')) === N('Image'));
  let changed = 0;
  for (const [i, [ref, obj]] of all.entries()) {
    ctx.progress(i, all.length, 'Recompressing images');
    await breathe();
    const s = obj as PDFRawStream, num = (k: string) => { const v = context.lookup(s.dict.get(N(k))); return v instanceof PDFNumber ? v.asNumber() : 0; };
    const w = num('Width'), h = num('Height');
    // Masks, stencils and colour-keyed images have exact pixel meanings; leave them alone.
    if (w * h < 40_000 || s.dict.has(N('ImageMask')) || s.dict.has(N('Decode')) || context.lookup(s.dict.get(N('Mask'))) instanceof PDFArray) continue;
    const comps = components(context.lookup(s.dict.get(N('ColorSpace'))), (o) => context.lookup(o));
    if (comps !== 1 && comps !== 3) continue;
    const f = context.lookup(s.dict.get(N('Filter')));
    const filter = f instanceof PDFArray ? (f.size() === 1 ? f.lookup(0) : null) : f;
    let bmp: ImageBitmap;
    try {
      if (filter === N('DCTDecode')) bmp = await createImageBitmap(new Blob([s.contents as BlobPart], { type: 'image/jpeg' }));
      else if ((filter === N('FlateDecode') || !filter) && num('BitsPerComponent') === 8) {
        const parms = context.lookup(s.dict.get(N('DecodeParms')));
        if (parms instanceof PDFDict) continue; // predictor-coded; qpdf still repacks it losslessly
        const raw = decodePDFRawStream(s).decode();
        if (raw.length < w * h * comps) continue;
        const px = new ImageData(w, h);
        for (let p = 0, r = 0; p < px.data.length; p += 4, r += comps) {
          px.data[p] = raw[r]!; px.data[p + 1] = raw[r + (comps === 3 ? 1 : 0)]!; px.data[p + 2] = raw[r + (comps === 3 ? 2 : 0)]!; px.data[p + 3] = 255;
        }
        bmp = await createImageBitmap(px);
      } else continue;
    } catch { continue; }
    const k = Math.min(1, side / Math.max(w, h)), c = new OffscreenCanvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    const jpg = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: q })).arrayBuffer());
    if (jpg.length >= s.contents.length * 0.95) continue;
    const dict = s.dict.clone(context);
    dict.set(N('Width'), PDFNumber.of(c.width)); dict.set(N('Height'), PDFNumber.of(c.height));
    dict.set(N('BitsPerComponent'), PDFNumber.of(8)); dict.set(N('ColorSpace'), N('DeviceRGB')); dict.set(N('Filter'), N('DCTDecode'));
    dict.delete(N('DecodeParms'));
    context.assign(ref, PDFRawStream.of(dict, jpg));
    changed++;
  }
  return changed;
}

function components(cs: PDFObject | undefined, lookup: (o: PDFObject) => PDFObject | undefined): number {
  if (cs === PDFName.of('DeviceRGB')) return 3;
  if (cs === PDFName.of('DeviceGray')) return 1;
  if (cs instanceof PDFArray && cs.size() > 1) {
    const kind = lookup(cs.get(0));
    if (kind === PDFName.of('CalRGB')) return 3;
    if (kind === PDFName.of('CalGray')) return 1;
    if (kind === PDFName.of('ICCBased')) {
      const s = lookup(cs.get(1));
      const n = s instanceof PDFRawStream ? s.dict.get(PDFName.of('N')) : undefined;
      return n instanceof PDFNumber ? n.asNumber() : 0;
    }
  }
  return 0;
}
