import type { PDFImage } from '@cantoo/pdf-lib';
import { PDFString, PDFHexString } from '@cantoo/pdf-lib';
import { apply, corners, elementMatrix, mul } from '../../lib/geometry';
import { arrowHead, BASELINE, ellipseSegments, LINE_HEIGHT, lineY, markSegments, penSegments, type El } from '../../lib/elements';
import { FontSet } from '../fonts';
import { addAnnotation, hexRgb, loadPdf, pageMatrix, savePdf, Surface } from '../pdf';
import { breathe, type Ctx } from '../context';

export type StampAsset = { bytes: Uint8Array; type: 'png' | 'jpg' };
export const NOTE_SIZE = 22;

/** Write the editor's elements into the PDF. The preview draws the same numbers with SVG. */
export async function stamp({ bytes, elements, assets }: { bytes: Uint8Array; elements: El[]; assets: Record<string, StampAsset> }, ctx: Ctx): Promise<Uint8Array> {
  const doc = await loadPdf(bytes);
  const fonts = new FontSet(doc);
  const images = new Map<string, PDFImage>();
  const byPage = new Map<number, El[]>();
  for (const e of elements) byPage.set(e.page, [...(byPage.get(e.page) ?? []), e]);
  let done = 0;
  for (const [index, els] of byPage) {
    const page = doc.getPage(index);
    const s = new Surface(page);
    for (const el of els) {
      if (el.type === 'note') { addNote(page, el); continue; }
      s.save().transform(elementMatrix(el, el.rot));
      s.state(el.opacity, el.type === 'highlight');
      switch (el.type) {
        case 'image': {
          let img = images.get(el.asset);
          const a = assets[el.asset];
          if (!img && a) { img = a.type === 'png' ? await doc.embedPng(a.bytes) : await doc.embedJpg(a.bytes); images.set(el.asset, img); }
          if (img) s.image(img, 0, 0, el.w, el.h);
          break;
        }
        case 'text':
          for (const [i, line] of el.lines.entries()) {
            const segs = await fonts.segments(line, el, el.size, el.color);
            const w = segs.reduce((n, g) => n + g.width, 0);
            const x = el.align === 'left' ? 0 : el.align === 'right' ? el.w - w : (el.w - w) / 2;
            await s.text(segs, x, (i * LINE_HEIGHT + BASELINE) * el.size, el.size, el.color);
          }
          break;
        case 'rect': {
          const i = el.strokeWidth / 2;
          if (el.strokeWidth || el.fill)
            s.rect(i, i, Math.max(0, el.w - el.strokeWidth), Math.max(0, el.h - el.strokeWidth), { stroke: el.strokeWidth ? el.stroke : undefined, width: el.strokeWidth, fill: el.fill });
          break;
        }
        case 'ellipse':
          if (el.strokeWidth || el.fill)
            s.path(ellipseSegments(el.w, el.h, el.strokeWidth / 2), { stroke: el.strokeWidth ? el.stroke : undefined, width: el.strokeWidth, fill: el.fill, close: true });
          break;
        case 'line': case 'arrow':
          s.path([['M', 0, lineY(el)], ['L', el.w - (el.type === 'arrow' ? el.strokeWidth / 2 : 0), lineY(el)]], { stroke: el.stroke, width: el.strokeWidth });
          if (el.type === 'arrow') s.path(arrowHead(el), { stroke: el.stroke, width: el.strokeWidth });
          break;
        case 'pen': s.path(penSegments(el.points, el.w, el.h), { stroke: el.stroke, width: el.strokeWidth }); break;
        case 'highlight': s.rect(0, 0, el.w, el.h, { fill: el.fill }); break;
        case 'mark':
          if (el.mark === 'dot') s.path(markSegments('dot', el.w, el.h), { fill: el.stroke, close: true });
          else s.path(markSegments(el.mark, el.w, el.h), { stroke: el.stroke, width: Math.max(1.2, Math.min(el.w, el.h) * 0.11) });
          break;
      }
      s.restore();
    }
    s.commit();
    ctx.progress(++done, byPage.size);
    await breathe();
  }
  return savePdf(doc);
}

/** Notes become real PDF comments, with their own appearance so every reader shows the same icon. */
function addNote(page: ReturnType<Awaited<ReturnType<typeof loadPdf>>['getPage']>, el: Extract<El, { type: 'note' }>) {
  const { context } = page.doc;
  const pm = pageMatrix(page);
  const pts = corners(el, 0).map((p) => apply(pm, p));
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), x1 = Math.max(...xs), y1 = Math.max(...ys);
  const m = mul([1, 0, 0, 1, -x0, -y0], mul(pm, [1, 0, 0, 1, el.x, el.y]));
  const [r, g, b] = hexRgb(el.fill), n = (v: number) => v.toFixed(3), s = el.w;
  const line = (y: number, to: number) => `${n(s * 0.25)} ${n(s * y)} m ${n(s * to)} ${n(s * y)} l S`;
  const content = `q ${m.map(n).join(' ')} cm ${n(r)} ${n(g)} ${n(b)} rg 0.204 0.165 0.145 RG 1 w ` +
    `1 1 ${n(s - 2)} ${n(s - 2)} re B ${line(0.35, 0.75)} ${line(0.52, 0.75)} ${line(0.69, 0.55)} Q`;
  const ap = context.register(context.stream(content, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, x1 - x0, y1 - y0] }));
  const now = PDFString.fromDate(new Date());
  addAnnotation(page, context.register(context.obj({
    Type: 'Annot', Subtype: 'Text', Rect: [x0, y0, x1, y1], Contents: PDFHexString.fromText(el.text), Name: 'Note', F: 4,
    C: [r, g, b], M: now, CreationDate: now, AP: { N: ap }, P: page.ref,
  })));
}
