import { PDFDocument, PDFString } from '@cantoo/pdf-lib';
import type { Block, Run } from '../../lib/blocks';
import type { FontId } from '../../lib/elements';
import { FontSet, type Segment, type Style } from '../fonts';
import { addAnnotation, savePdf, Surface } from '../pdf';
import { breathe, type Ctx } from '../context';

export type LayoutOptions = { size: 'a4' | 'letter'; landscape: boolean; margin: number; font: FontId; fontSize: number; title?: string };
const SIZE = { a4: [595.28, 841.89], letter: [612, 792] } as const;
const INK = '#1f1a17', SOFT = '#6b5a4f', RULE = '#cdbfae', LINK = '#8a3d25', CODE_BG = '#f4eee4';

type Piece = { segs: Segment[]; w: number; run: Run; size: number; space: boolean };
type Line = { pieces: Piece[]; w: number };

/** Lay blocks out on pages as real, selectable text. */
export async function layout({ blocks, o }: { blocks: Block[]; o: LayoutOptions }, ctx: Ctx) {
  const doc = await PDFDocument.create();
  const fonts = new FontSet(doc);
  if (o.title) doc.setTitle(o.title);
  const [sw, sh] = SIZE[o.size], [W, H] = o.landscape ? [sh, sw] : [sw, sh];
  const M = o.margin, CW = W - 2 * M;
  let s!: Surface, y = 0;
  const newPage = () => { s?.commit(); s = new Surface(doc.addPage([W, H])); y = M; };
  const need = (h: number) => { if (y + h > H - M && y > M) newPage(); };
  newPage();

  const styleOf = (r: Run): Style => ({ font: r.code ? 'mono' : o.font, bold: !!r.b, italic: !!r.i });
  const piece = async (text: string, run: Run, size: number, space = false): Promise<Piece> => {
    const sz = run.code ? size * 0.92 : size;
    const segs = await fonts.segments(text, styleOf(run), sz, run.link ? LINK : INK);
    return { segs, w: segs.reduce((a, g) => a + g.width, 0), run, size: sz, space };
  };

  async function wrap(runs: Run[], width: number, size: number, bold = false): Promise<Line[]> {
    const lines: Line[] = [];
    let cur: Line = { pieces: [], w: 0 };
    const flush = () => { while (cur.pieces.at(-1)?.space) cur.w -= cur.pieces.pop()!.w; lines.push(cur); cur = { pieces: [], w: 0 }; };
    for (const r0 of runs) {
      const r = bold ? { ...r0, b: true } : r0;
      if (r.br) { flush(); continue; }
      for (const word of r.text.split(/(\s+)/)) {
        if (!word) continue;
        if (/^\s+$/.test(word)) { if (cur.pieces.length && !cur.pieces.at(-1)!.space) { const p = await piece(' ', r, size, true); cur.pieces.push(p); cur.w += p.w; } continue; }
        let p = await piece(word, r, size);
        if (cur.w + p.w > width && cur.pieces.length) flush();
        // A word wider than the column (a long URL) is broken wherever it fits.
        if (p.w > width) {
          let rest = [...word];
          while (rest.length) {
            let n = Math.max(1, Math.min(rest.length, Math.floor((rest.length * width) / p.w)));
            let part = await piece(rest.slice(0, n).join(''), r, size);
            while (part.w > width && n > 1) part = await piece(rest.slice(0, --n).join(''), r, size);
            cur.pieces.push(part); cur.w += part.w; rest = rest.slice(n);
            if (rest.length) { flush(); p = await piece(rest.join(''), r, size); }
          }
          continue;
        }
        cur.pieces.push(p); cur.w += p.w;
      }
    }
    if (cur.pieces.length || !lines.length) flush();
    return lines;
  }

  async function drawLine(line: Line, x: number, base: number, color = INK) {
    for (const p of line.pieces) {
      const c = p.run.link ? LINK : color;
      if (p.run.code && !p.space) s.rect(x - 1, base - p.size * 0.82, p.w + 2, p.size * 1.12, { fill: CODE_BG });
      await s.text(p.segs, x, base, p.size, c);
      if (p.run.u || p.run.link) s.rect(x, base + p.size * 0.12, p.w, p.size * 0.05, { fill: c });
      if (p.run.s) s.rect(x, base - p.size * 0.28, p.w, p.size * 0.06, { fill: c });
      if (p.run.link && !p.space && /^(https?:|mailto:)/i.test(p.run.link)) {
        const pg = s.page, cx = pg.doc.context;
        addAnnotation(pg, cx.register(cx.obj({
          Type: 'Annot', Subtype: 'Link', Rect: [x, H - base - p.size * 0.25, x + p.w, H - base + p.size * 0.8], Border: [0, 0, 0],
          A: { Type: 'Action', S: 'URI', URI: PDFString.of(encodeURI(decodeURI(p.run.link))) },
        })));
      }
      x += p.w;
    }
  }

  async function para(runs: Run[], a: { x?: number; width?: number; size?: number; lh?: number; bold?: boolean; align?: string; color?: string; keep?: number }) {
    const { x = M, width = CW, size = o.fontSize, lh = 1.45, bold = false, align = 'left', color = INK, keep = 0 } = a;
    const lines = await wrap(runs, width, size, bold);
    need(size * lh * Math.min(2, lines.length) + keep);
    for (const l of lines) {
      need(size * lh);
      const lx = align === 'center' ? x + (width - l.w) / 2 : align === 'right' ? x + width - l.w : x;
      await drawLine(l, lx, y + size * (lh * 0.5 + 0.35), color);
      y += size * lh;
    }
  }

  const S = o.fontSize;
  for (const [i, b] of blocks.entries()) {
    const prev = blocks[i - 1];
    switch (b.t) {
      case 'h': {
        const size = S * ([2.1, 1.6, 1.3, 1.12, 1, 1][b.level - 1] ?? 1);
        if (y > M) y += size * 0.7;
        await para(b.runs, { size, lh: 1.22, bold: true, align: b.align, keep: S * 3 });
        y += size * 0.3;
        break;
      }
      case 'p': await para(b.runs, { align: b.align }); y += S * 0.65; break;
      case 'li': {
        if (prev && prev.t !== 'li') y += S * 0.05;
        const x = M + S * 1.5 * (b.depth + 1);
        need(S * 1.45);
        const m = await fonts.segments(b.marker, { font: o.font, bold: false, italic: false }, S, SOFT);
        const mw = m.reduce((a, g) => a + g.width, 0);
        await s.text(m, x - S * 0.5 - mw, y + S * 1.075, S, SOFT);
        await para(b.runs, { x, width: W - M - x });
        y += blocks[i + 1]?.t === 'li' ? S * 0.15 : S * 0.65;
        break;
      }
      case 'quote': {
        const top = y, pg = s;
        await para(b.runs, { x: M + S * 1.2, width: CW - S * 1.2, color: SOFT });
        if (pg === s) s.rect(M, top, 2, y - top, { fill: RULE });
        y += S * 0.65;
        break;
      }
      case 'code': {
        const size = S * 0.86, lh = 1.4, pad = S * 0.7, style: Style = { font: 'mono', bold: false, italic: false };
        const cw = await fonts.width('M', style, size), max = Math.max(8, Math.floor((CW - pad * 2) / cw));
        const rows = b.text.replace(/\n$/, '').split('\n').flatMap((l) => { const t = l.replace(/\t/g, '    '); return t.length <= max ? [t] : (t.match(new RegExp(`.{1,${max}}`, 'gu')) ?? ['']); });
        y += pad * 0.4;
        for (const [n, row] of rows.entries()) {
          need(size * lh + pad);
          const top = n === 0 ? pad * 0.6 : 0, bot = n === rows.length - 1 ? pad * 0.6 : 0;
          s.rect(M, y, CW, size * lh + top + bot + (bot ? 0 : 0.5), { fill: CODE_BG });
          await s.text(await fonts.segments(row, style, size, INK), M + pad, y + top + size * 1.02, size, INK);
          y += size * lh + top + bot;
        }
        y += S * 0.8;
        break;
      }
      case 'img': {
        const img = b.type === 'png' ? await doc.embedPng(b.bytes) : await doc.embedJpg(b.bytes);
        const k = Math.min(1, CW / b.w, (H - 2 * M) / b.h), w = b.w * k, h = b.h * k;
        need(h);
        s.image(img, M, y, w, h);
        y += h + S * 0.8;
        break;
      }
      case 'table': {
        const cols = Math.max(1, ...b.rows.map((r) => r.length)), pad = S * 0.45, size = S * 0.92;
        const want = Array.from({ length: cols }, () => size * 2);
        for (const [n, r] of b.rows.entries()) for (const [c, cell] of r.entries()) {
          let w = 0; for (const run of cell) w += (await piece(run.text, b.header && n === 0 ? { ...run, b: true } : run, size)).w;
          want[c] = Math.max(want[c]!, Math.min(w, CW * 0.6) + pad * 2 + 1);
        }
        const sum = want.reduce((a, v) => a + v, 0), k = sum > CW ? CW / sum : 1, widths = want.map((v) => v * k);
        for (const [n, r] of b.rows.entries()) {
          const head = b.header && n === 0, cells: Line[][] = [];
          for (let c = 0; c < cols; c++) cells.push(await wrap(r[c] ?? [], widths[c]! - pad * 2, size, head));
          const h = Math.max(...cells.map((l) => l.length)) * size * 1.35 + pad * 2;
          need(h);
          let x = M;
          for (let c = 0; c < cols; c++) {
            s.rect(x, y, widths[c]!, h, { stroke: RULE, width: 0.6, fill: head ? CODE_BG : null });
            for (const [li, l] of cells[c]!.entries()) await drawLine(l, x + pad, y + pad + size * (li * 1.35 + 1));
            x += widths[c]!;
          }
          y += h;
        }
        y += S * 0.9;
        break;
      }
      case 'hr': need(S); s.rect(M, y + S * 0.4, CW, 0.7, { fill: RULE }); y += S * 1.2; break;
      case 'break': if (y > M) newPage(); break;
    }
    ctx.progress(i + 1, blocks.length);
    if (i % 25 === 24) await breathe();
  }
  s.commit();
  return { bytes: await savePdf(doc), pages: doc.getPageCount(), rasterised: fonts.rasterised, replaced: [...fonts.replaced] };
}

export type ImagePageOptions = { fit: 'image' | 'a4' | 'letter'; margin: number; orientation: 'auto' | 'portrait' | 'landscape' };
export type ImagePage = { bytes: Uint8Array; type: 'png' | 'jpg'; /** exact size in points; overrides the options */ size?: { w: number; h: number } };
export async function imagesToPdf({ images, o }: { images: ImagePage[]; o: ImagePageOptions }, ctx: Ctx) {
  const doc = await PDFDocument.create();
  for (const [i, im] of images.entries()) {
    const img = im.type === 'png' ? await doc.embedPng(im.bytes) : await doc.embedJpg(im.bytes);
    // Without a paper size, one image pixel is 1/96 inch, which is how browsers and Word treat it.
    let w = im.size?.w ?? img.width * 0.75 + o.margin * 2, h = im.size?.h ?? img.height * 0.75 + o.margin * 2;
    if (!im.size && o.fit !== 'image') {
      const [a, b] = SIZE[o.fit], land = o.orientation === 'landscape' || (o.orientation === 'auto' && img.width > img.height);
      [w, h] = land ? [b, a] : [a, b];
    }
    const m = im.size ? 0 : o.margin, k = Math.min((w - 2 * m) / img.width, (h - 2 * m) / img.height);
    const s = new Surface(doc.addPage([w, h])), iw = im.size ? w : img.width * k, ih = im.size ? h : img.height * k;
    s.image(img, (w - iw) / 2, (h - ih) / 2, iw, ih);
    s.commit();
    ctx.progress(i + 1, images.length);
    await breathe();
  }
  return savePdf(doc);
}

/** Lay invisible, selectable text (one single-page PDF per page) over the original pages. */
export async function addTextLayer({ bytes, layers }: { bytes: Uint8Array; layers: { page: number; pdf: Uint8Array }[] }, ctx: Ctx) {
  const { loadPdf, pageMatrix, pageSize } = await import('../pdf');
  const { pushGraphicsState, popGraphicsState, concatTransformationMatrix, drawObject } = await import('@cantoo/pdf-lib');
  const doc = await loadPdf(bytes);
  for (const [i, l] of layers.entries()) {
    const [emb] = await doc.embedPdf(l.pdf, [0]);
    if (!emb) continue;
    await emb.embed();
    const page = doc.getPage(l.page), { w, h } = pageSize(page);
    const name = page.node.newXObject('PEocr', emb.ref);
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...pageMatrix(page)), concatTransformationMatrix(w / emb.width, 0, 0, -h / emb.height, 0, h), drawObject(name), popGraphicsState());
    ctx.progress(i + 1, layers.length);
  }
  return savePdf(doc);
}
