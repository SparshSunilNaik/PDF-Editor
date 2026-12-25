import {
  PDFDocument, PDFName, PDFArray, PDFNumber, degrees, pushGraphicsState, popGraphicsState, concatTransformationMatrix,
  setGraphicsState, drawObject, moveTo, lineTo, appendBezierCurve, closePath, stroke, fill, fillAndStroke, setLineWidth, setLineCap, setLineJoin,
  setStrokingRgbColor, setFillingRgbColor, beginText, endText, setFontAndSize, setTextMatrix, showText,
  type PDFImage, type PDFOperator, type PDFPage, type PDFRef,
} from '@cantoo/pdf-lib';
import { AppError, toAppError } from '../lib/errors';
import { visualSize, visualToPdf, normalizeRotation, type Matrix, type PageBox } from '../lib/geometry';
import type { Seg } from '../lib/elements';
import type { Segment } from './fonts';

export async function loadPdf(bytes: Uint8Array): Promise<PDFDocument> {
  let doc: PDFDocument, count: number;
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: false });
    count = doc.getPageCount();
  } catch (e) {
    const err = toAppError(e);
    if (err.code === 'encrypted') throw err;
    throw new AppError('invalid', 'This PDF is damaged in a way that prevents editing. Opening it in another reader and re-saving it often helps.');
  }
  if (count === 0) throw new AppError('invalid', 'This PDF has no pages.');
  return doc;
}

export const savePdf = (doc: PDFDocument) => doc.save({ useObjectStreams: true, updateFieldAppearances: false });

/** The part of the page a reader shows: CropBox clipped to MediaBox, as PDF.js does it. */
export function pageBox(page: PDFPage): PageBox {
  const m = page.getMediaBox(), c = page.getCropBox();
  const x0 = Math.max(m.x, c.x), y0 = Math.max(m.y, c.y);
  const x1 = Math.min(m.x + m.width, c.x + c.width), y1 = Math.min(m.y + m.height, c.y + c.height);
  return x1 > x0 && y1 > y0 ? [x0, y0, x1, y1] : [m.x, m.y, m.x + m.width, m.y + m.height];
}
export const userUnit = (page: PDFPage) => {
  const u = page.node.lookup(PDFName.of('UserUnit'));
  return u instanceof PDFNumber && u.asNumber() > 0 ? u.asNumber() : 1;
};
export const pageMatrix = (p: PDFPage): Matrix => visualToPdf(pageBox(p), p.getRotation().angle, userUnit(p));
export const pageSize = (p: PDFPage) => visualSize(pageBox(p), p.getRotation().angle, userUnit(p));
export const rotatePage = (p: PDFPage, by: number) => p.setRotation(degrees(normalizeRotation(p.getRotation().angle + by)));

export function hexRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', ''), v = parseInt(h.length === 3 ? [...h].map((c) => c + c).join('') : h, 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

/**
 * A small drawing surface over a page. Coordinates are visual: top-left origin, y down.
 * Everything we add to a PDF goes through here, so rotation and crop are handled once.
 */
export class Surface {
  private ops: PDFOperator[] = [];
  private states = new Map<string, PDFName>();
  private images = new Map<PDFRef, PDFName>();
  private fontNames = new Map<PDFRef, PDFName>();
  readonly size: { w: number; h: number };
  readonly page: PDFPage;
  constructor(page: PDFPage) {
    this.page = page;
    this.size = pageSize(page);
    this.ops.push(pushGraphicsState(), concatTransformationMatrix(...pageMatrix(page)));
  }
  save() { this.ops.push(pushGraphicsState()); return this; }
  restore() { this.ops.push(popGraphicsState()); return this; }
  transform(m: Matrix) { this.ops.push(concatTransformationMatrix(...m)); return this; }

  state(opacity: number, multiply = false) {
    if (opacity >= 1 && !multiply) return this;
    const key = `${opacity.toFixed(3)}${multiply}`;
    let name = this.states.get(key);
    if (!name) {
      const dict = this.page.doc.context.obj({ Type: 'ExtGState', ca: opacity, CA: opacity, ...(multiply ? { BM: 'Multiply' } : {}) });
      name = this.page.node.newExtGState('PEgs', dict);
      this.states.set(key, name);
    }
    this.ops.push(setGraphicsState(name));
    return this;
  }

  path(segs: Seg[], o: { stroke?: string; width?: number; fill?: string | null; close?: boolean }) {
    if (o.stroke) this.ops.push(setStrokingRgbColor(...hexRgb(o.stroke)), setLineWidth(o.width ?? 1), setLineCap(1), setLineJoin(1));
    if (o.fill) this.ops.push(setFillingRgbColor(...hexRgb(o.fill)));
    for (const s of segs) {
      if (s[0] === 'C') this.ops.push(appendBezierCurve(s[1], s[2], s[3], s[4], s[5], s[6]));
      else this.ops.push((s[0] === 'M' ? moveTo : lineTo)(s[1], s[2]));
    }
    if (o.close) this.ops.push(closePath());
    this.ops.push(o.stroke && o.fill ? fillAndStroke() : o.fill ? fill() : stroke());
    return this;
  }
  rect(x: number, y: number, w: number, h: number, o: { stroke?: string; width?: number; fill?: string | null }) {
    return this.path([['M', x, y], ['L', x + w, y], ['L', x + w, y + h], ['L', x, y + h]], { ...o, close: true });
  }
  image(img: PDFImage, x: number, y: number, w: number, h: number) {
    let name = this.images.get(img.ref);
    if (!name) { name = this.page.node.newXObject('PEim', img.ref); this.images.set(img.ref, name); }
    this.ops.push(pushGraphicsState(), concatTransformationMatrix(w, 0, 0, -h, x, y + h), drawObject(name), popGraphicsState());
    return this;
  }
  /** Draw prepared runs with their baseline at (x, y). Returns the x where the text ended. */
  async text(segs: Segment[], x: number, y: number, size: number, color: string) {
    for (const s of segs) {
      if (s.kind === 'raster') {
        this.image(await this.page.doc.embedPng(s.png), x, y - s.ascent, s.width, s.ascent + s.descent);
      } else {
        let name = this.fontNames.get(s.font.ref);
        if (!name) { name = this.page.node.newFontDictionary('PEf', s.font.ref); this.fontNames.set(s.font.ref, name); }
        this.ops.push(setFillingRgbColor(...hexRgb(color)), beginText(), setFontAndSize(name, size), setTextMatrix(1, 0, 0, -1, x, y), showText(s.font.encodeText(s.text)), endText());
      }
      x += s.width;
    }
    return x;
  }
  commit() { this.ops.push(popGraphicsState()); this.page.pushOperators(...this.ops); this.ops = []; }
}

export function addAnnotation(page: PDFPage, ref: PDFRef) {
  const annots = page.node.lookup(PDFName.of('Annots'));
  if (annots instanceof PDFArray) annots.push(ref);
  else page.node.set(PDFName.of('Annots'), page.doc.context.obj([ref]));
}
