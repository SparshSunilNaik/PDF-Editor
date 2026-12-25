import { call, type Progress } from '../engine/client';
import type { ImagePage } from '../engine/ops/layout';
import { AppError } from './errors';
import type { Box } from './geometry';
import { canvasBlob, freeCanvas, openPdf, renderPage, type OpenPdf, type TextBit } from './pdfjs';

const ruler = () => { const g = document.createElement('canvas').getContext('2d')!; g.font = '100px sans-serif'; return (s: string) => g.measureText(s).width; };
/**
 * Boxes over every occurrence of some words. PDFs tell us how wide a whole run of text is, but not each letter,
 * so two estimates are made (even letters, and real sans-serif widths) and the box covers both, plus a margin. Works for text at any angle.
 */
export function findText(bits: TextBit[], query: string): Box[] {
  const q = query.trim().toLowerCase(), width = ruler(), out: Box[] = [];
  if (q) for (const b of bits) {
    const s = b.str.toLowerCase(), all = width(s) || 1, dx = b.dx ?? 1, dy = b.dy ?? 0;
    for (let at = s.indexOf(q); at >= 0; at = s.indexOf(q, at + q.length)) {
      const end = at + q.length, pad = b.h * 0.25;
      const from = Math.min(at / s.length, width(s.slice(0, at)) / all) * b.w - pad, to = Math.max(end / s.length, width(s.slice(0, end)) / all) * b.w + pad;
      // Corners of the box along the line of text, then the upright box around them.
      const pts = [from, to].flatMap((a) => [-0.35 * b.h, 1.05 * b.h].map((u) => ({ x: b.x + a * dx + u * dy, y: b.y + a * dy - u * dx })));
      const x = Math.min(...pts.map((p) => p.x)), y = Math.min(...pts.map((p) => p.y));
      out.push({ x, y, w: Math.max(...pts.map((p) => p.x)) - x, h: Math.max(...pts.map((p) => p.y)) - y });
    }
  }
  return out;
}

export type Mark = Box & { id: string; page: number };

/**
 * Real redaction. Every page is redrawn as a picture with the boxes painted into the pixels, and a new PDF is made from the pictures alone.
 * No object of the original file is copied, so there is no hidden text, comment, attachment, bookmark or earlier version left to recover.
 * We rebuild all pages, not just marked ones, because pages can refer to each other and carry content along.
 */
export async function redact(pdf: OpenPdf, marks: Mark[], o: { dpi: number; signal: AbortSignal; progress: (p: Progress) => void }) {
  const images: ImagePage[] = [];
  for (let i = 0; i < pdf.count; i++) {
    o.signal.throwIfAborted();
    o.progress({ done: i, total: pdf.count, label: `Rebuilding page ${i + 1}` });
    const v = (await pdf.doc.getPage(i + 1)).getViewport({ scale: 1 }), c = await renderPage(pdf.doc, i, { scale: o.dpi / 72 }).promise, g = c.getContext('2d')!, k = c.width / v.width;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000000';
    // Round outwards, so no sliver of a letter survives at the edge.
    for (const m of marks) if (m.page === i) { const x = Math.floor(m.x * k), y = Math.floor(m.y * k); g.fillRect(x, y, Math.ceil((m.x + m.w) * k) - x, Math.ceil((m.y + m.h) * k) - y); }
    images.push({ bytes: new Uint8Array(await (await canvasBlob(c, 'image/jpeg', 0.9)).arrayBuffer()), type: 'jpg', size: { w: v.width, h: v.height } });
    freeCanvas(c);
  }
  const bytes = await call('imagesToPdf', { images, o: { fit: 'image', margin: 0, orientation: 'auto' } }, { signal: o.signal, onProgress: (p) => o.progress({ ...p, label: 'Writing the new file' }) });
  // Check the result as a stranger would: open it and look for anything readable.
  o.progress({ done: 0, total: 0, label: 'Checking nothing is left' });
  const check = await openPdf({ id: 'check', name: 'check.pdf', size: bytes.length, kind: 'pdf', bytes });
  try {
    for (let i = 1; i <= check.count; i++) { const p = await check.doc.getPage(i); if ((await p.getTextContent()).items.length || (await p.getAnnotations()).length) throw new AppError('failed', 'the redacted file failed its safety check, so it was not saved'); }
    if (await check.doc.getAttachments()) throw new AppError('failed', 'the redacted file failed its safety check, so it was not saved');
  } finally { check.close(); }
  return bytes;
}
