import { PDFDocument } from '@cantoo/pdf-lib';
import { loadPdf, rotatePage, savePdf } from '../pdf';
import { AppError } from '../../lib/errors';
import { breathe, type Ctx } from '../context';

export type PlanPage = { src: number; page: number; rotate: number } | { blank: { w: number; h: number } };

/**
 * Build PDFs out of pages from other PDFs. Merge, split, extract, delete, reorder and rotate are
 * all this one operation with a different plan.
 */
export async function assemble({ sources, plans }: { sources: Uint8Array[]; plans: PlanPage[][] }, ctx: Ctx): Promise<Uint8Array[]> {
  const docs = await Promise.all(sources.map(loadPdf));
  const total = plans.reduce((a, p) => a + p.length, 0);
  let done = 0;
  const out: Uint8Array[] = [];
  for (const plan of plans) {
    if (!plan.length) throw new AppError('empty', 'Keep at least one page.');
    const only = docs.length === 1 ? docs[0]! : null;
    // Nothing moved: edit in place, which keeps bookmarks, links and form fields intact.
    if (only && plans.length === 1 && plan.length === only.getPageCount() && plan.every((p, i) => 'src' in p && p.page === i)) {
      plan.forEach((p, i) => { if ('src' in p && p.rotate) rotatePage(only.getPage(i), p.rotate); });
      ctx.progress(total, total);
      return [await savePdf(only)];
    }
    const doc = await PDFDocument.create();
    // Copy per source in one call so shared fonts and images are stored once.
    const copied = new Map<string, Awaited<ReturnType<PDFDocument['copyPages']>>[number]>();
    for (let s = 0; s < docs.length; s++) {
      const want = [...new Set(plan.flatMap((p) => ('src' in p && p.src === s ? [p.page] : [])))];
      if (!want.length) continue;
      const pages = await doc.copyPages(docs[s]!, want);
      pages.forEach((pg, i) => copied.set(`${s}:${want[i]}`, pg));
    }
    const used = new Set<string>();
    for (const p of plan) {
      if ('blank' in p) doc.addPage([p.blank.w, p.blank.h]);
      else {
        const key = `${p.src}:${p.page}`;
        const pg = used.has(key) ? (await doc.copyPages(docs[p.src]!, [p.page]))[0]! : copied.get(key)!;
        used.add(key);
        if (p.rotate) rotatePage(pg, p.rotate);
        doc.addPage(pg);
      }
      ctx.progress(++done, total);
      if (done % 20 === 0) await breathe();
    }
    if (docs[0]) { const t = docs[0].getTitle(); if (t) doc.setTitle(t); }
    out.push(await savePdf(doc));
  }
  return out;
}
