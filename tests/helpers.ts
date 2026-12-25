import { PDFDocument, StandardFonts, degrees, PDFName, PDFNumber } from '@cantoo/pdf-lib';
import { deflateSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { setFontLoader } from '../src/engine/fonts';
import { setQpdfUrl } from '../src/engine/ops/qpdf';

const root = new URL('..', import.meta.url).pathname;
export const useDiskAssets = () => {
  setFontLoader(async (f) => new Uint8Array(await readFile(`${root}public/fonts/pdf/${f}`)));
  setQpdfUrl(`${root}node_modules/@neslinesli93/qpdf-wasm/dist/qpdf.wasm`);
};

export type PageSpec = { w?: number; h?: number; rotate?: number; crop?: [number, number, number, number]; userUnit?: number };
/** Entirely synthetic documents. No real letter or signature is ever used as test data. */
export async function makePdf(pages: PageSpec[], label = 'Page') {
  const d = await PDFDocument.create();
  const f = await d.embedFont(StandardFonts.Helvetica);
  pages.forEach((p, i) => {
    const pg = d.addPage([p.w ?? 612, p.h ?? 792]);
    if (p.rotate) pg.setRotation(degrees(p.rotate));
    if (p.crop) pg.setCropBox(...p.crop);
    if (p.userUnit) pg.node.set(PDFName.of('UserUnit'), PDFNumber.of(p.userUnit));
    const c = pg.getCropBox();
    pg.drawText(`${label} ${i + 1}`, { x: c.x + 60, y: c.y + c.height / 2, size: 24, font: f });
    pg.drawText('Signature: ____________________', { x: c.x + 60, y: c.y + 90, size: 12, font: f });
  });
  d.setTitle('Synthetic test document');
  d.setAuthor('Test Author');
  return d.save();
}

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function makePng(w: number, h: number, px: (x: number, y: number) => [number, number, number, number]) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(px(x, y), y * (w * 4 + 1) + 1 + x * 4);
  const chunk = (t: string, d: Buffer) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(crc(b), b.length + 4); return o; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
export const solidPng = (w: number, h: number, c: [number, number, number, number]) => makePng(w, h, () => c);

export const openPdfjs = (b: Uint8Array, password?: string) =>
  pdfjs.getDocument({ data: b.slice(), password, verbosity: 0, standardFontDataUrl: `${root}node_modules/pdfjs-dist/standard_fonts/` }).promise;

export async function pageText(b: Uint8Array) {
  const d = await openPdfjs(b), out: string[] = [];
  for (let i = 1; i <= d.numPages; i++) out.push((await (await d.getPage(i)).getTextContent()).items.map((t) => ('str' in t ? t.str : '')).join(' '));
  return out;
}

type M = number[];
const mul = (n: M, m: M): M => [n[0]! * m[0]! + n[2]! * m[1]!, n[1]! * m[0]! + n[3]! * m[1]!, n[0]! * m[2]! + n[2]! * m[3]!, n[1]! * m[2]! + n[3]! * m[3]!, n[0]! * m[4]! + n[2]! * m[5]! + n[4]!, n[1]! * m[4]! + n[3]! * m[5]! + n[5]!];
/** Where PDF.js would paint each image, in on-screen points: an opinion independent of our own maths. */
export async function imageBoxes(b: Uint8Array, page: number) {
  const pg = await (await openPdfjs(b)).getPage(page), vp = pg.getViewport({ scale: 1 }), ol = await pg.getOperatorList();
  let ctm: M = [...vp.transform]; const stack: M[] = [], out: { x: number; y: number; w: number; h: number; quad: [number, number][] }[] = [];
  ol.fnArray.forEach((fn, i) => {
    const a = ol.argsArray[i];
    if (fn === pdfjs.OPS.save) stack.push(ctm);
    else if (fn === pdfjs.OPS.restore) ctm = stack.pop() ?? ctm;
    else if (fn === pdfjs.OPS.transform) ctm = mul(ctm, Array.from(a as M));
    else if (fn === pdfjs.OPS.paintImageXObject || fn === pdfjs.OPS.paintInlineImageXObject) {
      // image space: top-left is (0,1)
      const quad = ([[0, 1], [1, 1], [1, 0], [0, 0]] as const).map(([x, y]) => [ctm[0]! * x + ctm[2]! * y + ctm[4]!, ctm[1]! * x + ctm[3]! * y + ctm[5]!] as [number, number]);
      const xs = quad.map((q) => q[0]), ys = quad.map((q) => q[1]), x = Math.min(...xs), y = Math.min(...ys);
      out.push({ x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y, quad });
    }
  });
  return out;
}
