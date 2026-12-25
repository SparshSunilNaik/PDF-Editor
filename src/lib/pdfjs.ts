import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { call } from '../engine/client';
import { askPassword, confirmAction } from '../ui/overlays';
import { AppError } from './errors';
import type { AppFile } from './files';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
export type { PDFDocumentProxy, PDFPageProxy };
const vendor = new URL(`${import.meta.env.BASE_URL}vendor/pdfjs/`, location.href).href;

const load = (bytes: Uint8Array, password?: string) =>
  pdfjs.getDocument({
    data: bytes.slice(), password, cMapUrl: `${vendor}cmaps/`, cMapPacked: true, standardFontDataUrl: `${vendor}standard_fonts/`,
    wasmUrl: `${vendor}wasm/`, iccUrl: `${vendor}iccs/`, enableXfa: false, verbosity: 0,
  }).promise;

export type OpenPdf = {
  file: AppFile; bytes: Uint8Array; doc: PDFDocumentProxy; count: number;
  /** It carries a certificate signature, which any change will invalidate. */
  certified: boolean; wasProtected: boolean; close: () => void;
};

/** Open a PDF for reading and changing. Protected files are unlocked in memory, after asking. */
export async function openPdf(file: AppFile): Promise<OpenPdf> {
  if (file.kind !== 'pdf') throw new AppError('unsupported', `“${file.name}” is not a PDF.`);
  let password: string | undefined, doc: PDFDocumentProxy;
  for (let wrong = false; ; wrong = true) {
    try { doc = await load(file.bytes, password); break; }
    catch (e) {
      if ((e as Error).name !== 'PasswordException') throw new AppError('invalid', `“${file.name}” is damaged or is not really a PDF, so it cannot be opened.`);
      const p = await askPassword(file.name, wrong);
      if (p === null) throw new AppError('cancelled', `“${file.name}” was skipped because it needs a password.`);
      password = p;
    }
  }
  let bytes = file.bytes;
  const permissions = await doc.getPermissions();
  if (permissions) {
    const M = pdfjs.PermissionFlag;
    if (!permissions.has(M.MODIFY_CONTENTS) || !permissions.has(M.MODIFY_ANNOTATIONS)) {
      const ok = await confirmAction({ title: 'The sender restricted changes', body: `“${file.name}” is marked as not to be edited. Continue only if you own it or were asked to change it, for example to sign it. The copy you download will no longer be protected.`, yes: 'I have permission, continue', no: 'Leave it' });
      if (!ok) { void doc.loadingTask.destroy(); throw new AppError('cancelled', `“${file.name}” was left unopened.`); }
    }
    bytes = await call('decrypt', { bytes: file.bytes, password: password ?? '' });
    void doc.loadingTask.destroy();
    doc = await load(bytes);
  }
  const tail = new TextDecoder('latin1').decode(bytes);
  return { file, bytes, doc, count: doc.numPages, certified: /\/ByteRange\s*\[/.test(tail), wasProtected: !!permissions, close: () => { void doc.loadingTask.destroy(); } };
}

/** Phones run out of canvas memory long before they run out of screen. */
const MAX_PIXELS = matchMedia('(pointer: coarse)').matches ? 8_000_000 : 24_000_000;

export type RenderJob = { promise: Promise<HTMLCanvasElement>; cancel: () => void };
export function renderPage(doc: PDFDocumentProxy, index: number, o: { scale?: number; width?: number; maxPixels?: number; background?: string }): RenderJob {
  let cancelled = false, task: { cancel: () => void } | null = null;
  const promise = (async () => {
    const page = await doc.getPage(index + 1), base = page.getViewport({ scale: 1 });
    let scale = o.width ? o.width / base.width : (o.scale ?? 1);
    scale = Math.min(scale, Math.sqrt((o.maxPixels ?? MAX_PIXELS) / (base.width * base.height)));
    if (cancelled) throw new AppError('cancelled', 'Cancelled.');
    const viewport = page.getViewport({ scale }), canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const t = page.render({ canvas, viewport, background: o.background });
    task = t;
    try { await t.promise; } catch (e) { if (cancelled) throw new AppError('cancelled', 'Cancelled.'); throw e; }
    return canvas;
  })();
  return { promise, cancel: () => { cancelled = true; task?.cancel(); } };
}

/** `dx, dy` is the unit direction the words run in: (1, 0) for ordinary text, (0, 1) for text running down the screen. */
export type TextBit = { str: string; x: number; y: number; w: number; h: number; font: string; eol: boolean; dx?: number; dy?: number };
/** Text with positions in visual points (top-left origin), y at the baseline. */
export async function pageText(page: PDFPageProxy): Promise<TextBit[]> {
  const { transform: v } = page.getViewport({ scale: 1 });
  const { items } = await page.getTextContent();
  return items.flatMap((i) => {
    if (!('str' in i)) return [];
    const t = pdfjs.Util.transform(v, i.transform) as number[];
    const n = Math.hypot(t[0]!, t[1]!) || 1;
    return [{ str: i.str, x: t[4]!, y: t[5]!, w: i.width, h: Math.hypot(t[2]!, t[3]!), font: i.fontName, eol: i.hasEOL, dx: t[0]! / n, dy: t[1]! / n }];
  });
}
export const canvasBlob = (c: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new AppError('too-large', 'Your browser ran out of memory while drawing this page.'))), type, quality));
/** Return the memory now instead of waiting for garbage collection; iOS needs this. */
export const freeCanvas = (c: HTMLCanvasElement) => { c.width = c.height = 0; };
