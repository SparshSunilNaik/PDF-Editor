import { AlignmentType, Document, HeadingLevel, ImageRun, Packer, PageBreak, Paragraph, TextRun } from 'docx';
import { freeCanvas, canvasBlob, pageText, renderPage, type OpenPdf } from './pdfjs';
import { toLines, toParagraphs, type Para } from './textlayout';
import { AppError } from './errors';

type Font = { name?: string; bold?: boolean; italic?: boolean; black?: boolean };
type Report = (done: number, total: number) => void;
const twips = (pt: number) => Math.round(pt * 20);

export async function pdfToDocx(pdf: OpenPdf, mode: 'text' | 'pictures', report: Report, signal?: AbortSignal): Promise<Blob> {
  const sections: ConstructorParameters<typeof Document>[0]['sections'][number][] = [];
  const pages: { paras: Para[]; w: number; h: number; fonts: Map<string, Font> }[] = [];
  for (let i = 0; i < pdf.count; i++) {
    signal?.throwIfAborted(); report(i, pdf.count);
    const page = await pdf.doc.getPage(i + 1), { width: w, height: h } = page.getViewport({ scale: 1 });
    if (mode === 'pictures') {
      const c = await renderPage(pdf.doc, i, { scale: 2 }).promise, data = new Uint8Array(await (await canvasBlob(c, 'image/jpeg', 0.88)).arrayBuffer());
      freeCanvas(c);
      const k = Math.min(1, (h - 2) / h);
      sections.push({ properties: { page: { size: { width: twips(w), height: twips(h) }, margin: { top: 0, bottom: 0, left: 0, right: 0, header: 0, footer: 0 } } },
        children: [new Paragraph({ spacing: { line: 240, before: 0, after: 0 }, children: [new ImageRun({ type: 'jpg', data, transformation: { width: (w * 96) / 72 * k, height: (h * 96) / 72 * k }, altText: { title: `Page ${i + 1}`, description: `Page ${i + 1}`, name: `page${i + 1}` } })] })] });
      continue;
    }
    // Font names arrive with the drawing instructions, not with the text.
    await page.getOperatorList();
    const bits = await pageText(page), fonts = new Map<string, Font>();
    for (const n of new Set(bits.map((b) => b.font))) if (page.commonObjs.has(n)) fonts.set(n, page.commonObjs.get(n) as Font);
    const lines = toLines(bits), right = Math.max(0, ...lines.map((l) => l.right));
    pages.push({ paras: toParagraphs(lines, right), w, h, fonts });
  }
  if (mode === 'text') {
    if (!pages.some((p) => p.paras.length)) throw new AppError('empty', 'There is no text in this PDF; its pages are pictures. Try “Read scanned pages” first, or choose “Exact look”.');
    // The size used by most characters is body text; clearly larger text is a heading.
    const count = new Map<number, number>();
    for (const p of pages) for (const q of p.paras) { const s = Math.round(q.size); count.set(s, (count.get(s) ?? 0) + q.lines.reduce((a, l) => a + l.text.length, 0)); }
    const body = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11;
    const children: Paragraph[] = [];
    pages.forEach((p, pi) => {
      const left = Math.min(...p.paras.flatMap((q) => q.lines.map((l) => l.x)));
      p.paras.forEach((q, qi) => {
        const first = q.lines[0]!, ratio = q.size / body, short = q.lines.length <= 2;
        const heading = short && ratio > 1.55 ? HeadingLevel.HEADING_1 : short && ratio > 1.25 ? HeadingLevel.HEADING_2 : short && ratio > 1.1 ? HeadingLevel.HEADING_3 : undefined;
        const centred = q.lines.every((l) => Math.abs((l.x + l.right) / 2 - p.w / 2) < 6 && l.x > left + 20);
        const runs = q.lines.flatMap((l, li) => {
          const out: TextRun[] = []; let at = l.x, tail = '';
          for (const b of l.bits) {
            const f = p.fonts.get(b.font), name = f?.name ?? '';
            const space = b.x - at > l.h * 0.18 && tail && !/\s$/.test(tail) && !/^\s/.test(b.str) ? ' ' : '';
            out.push(new TextRun({ text: space + b.str, bold: f?.bold || f?.black || /bold|black|semibold/i.test(name) || undefined, italics: f?.italic || /italic|oblique/i.test(name) || undefined, size: Math.round(b.h * 2) || undefined, color: '000000',
              font: /courier|mono|consol/i.test(name) ? 'Courier New' : /times|serif|roman|georgia|garamond|minion/i.test(name) && !/sans/i.test(name) ? 'Times New Roman' : 'Arial' }));
            tail = b.str || tail; at = b.x + b.w;
          }
          if (li < q.lines.length - 1 && !/[\s-]$/.test(l.text)) out.push(new TextRun(' '));
          return out;
        });
        const prev = p.paras[qi - 1]?.lines.at(-1), gap = prev ? first.y - prev.y - first.h * 1.2 : 0;
        children.push(new Paragraph({ heading, alignment: centred ? AlignmentType.CENTER : undefined, indent: !centred && first.x - left > 8 ? { left: twips(Math.min(first.x - left, p.w / 2)) } : undefined, spacing: { before: twips(Math.min(24, Math.max(0, gap))), after: 0 },
          children: qi === 0 && pi > 0 ? [new PageBreak(), ...runs] : runs }));
      });
    });
    const p0 = pages[0]!, m = twips(56);
    sections.push({ properties: { page: { size: { width: twips(p0.w), height: twips(p0.h) }, margin: { top: m, bottom: m, left: m, right: m } } }, children });
  }
  report(pdf.count, pdf.count);
  return Packer.toBlob(new Document({ creator: 'PDF Editor', sections }));
}
