import fontkit from '@cantoo/fontkit';
import type { PDFDocument, PDFFont } from '@cantoo/pdf-lib';
import type { FontId } from '../lib/elements';

type Loader = (file: string) => Promise<Uint8Array>;
let load: Loader = async (file) => {
  const r = await fetch(`${import.meta.env.BASE_URL}fonts/pdf/${file}`);
  if (!r.ok) throw new Error(`Font ${file} could not be loaded.`);
  return new Uint8Array(await r.arrayBuffer());
};
/** Tests read fonts from disk instead. */
export const setFontLoader = (l: Loader) => { load = l; };
const bytes = new Map<string, Promise<Uint8Array>>();
export const fontBytes = (file: string) => {
  let p = bytes.get(file);
  if (!p) { p = load(file); bytes.set(file, p); p.catch(() => bytes.delete(file)); }
  return p;
};

const FAMILY = { sans: 'LiberationSans', serif: 'LiberationSerif', mono: 'LiberationMono' } as const;
export const fontFile = (id: FontId, bold: boolean, italic: boolean) =>
  id === 'hand' ? 'Caveat-Regular.ttf' : `${FAMILY[id]}-${bold ? (italic ? 'BoldItalic' : 'Bold') : italic ? 'Italic' : 'Regular'}.ttf`;
export const fallbackFile = (bold: boolean) => `NotoSans-${bold ? 'Bold' : 'Regular'}.ttf`;

export type Style = { font: FontId; bold: boolean; italic: boolean };
export type Segment =
  | { kind: 'font'; font: PDFFont; text: string; width: number }
  | { kind: 'raster'; text: string; width: number; png: Uint8Array; ascent: number; descent: number };

const canRaster = typeof OffscreenCanvas !== 'undefined' && typeof FontFace !== 'undefined';
const faces = new Set<string>();

/** Characters no embedded font covers (for example Kannada) are drawn by the browser and placed as a picture. */
async function raster(text: string, style: Style, size: number, color: string) {
  const file = fontFile(style.font, style.bold, style.italic);
  const scope = globalThis as unknown as { fonts: FontFaceSet };
  if (!faces.has(file)) {
    const face = new FontFace(file, (await fontBytes(file)) as BufferSource);
    scope.fonts.add(await face.load());
    faces.add(file);
  }
  const k = 4, css = `${style.italic ? 'italic ' : ''}${style.bold ? 'bold ' : ''}${size * k}px "${file}", sans-serif`;
  const probe = new OffscreenCanvas(1, 1).getContext('2d')!;
  probe.font = css;
  const m = probe.measureText(text);
  const ascent = Math.ceil(Math.max(m.actualBoundingBoxAscent, size * k)) + k;
  const descent = Math.ceil(Math.max(m.actualBoundingBoxDescent, size * k * 0.3)) + k;
  const c = new OffscreenCanvas(Math.max(1, Math.ceil(m.width)), ascent + descent);
  const g = c.getContext('2d')!;
  g.font = css; g.fillStyle = color; g.fillText(text, 0, ascent);
  const png = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
  return { width: c.width / k, png, ascent: ascent / k, descent: descent / k };
}

export class FontSet {
  private fonts = new Map<string, Promise<{ font: PDFFont; chars: Set<number> }>>();
  /** Characters that ended up as pictures or were replaced, so the interface can say so. */
  rasterised = false;
  replaced = new Set<string>();
  private doc: PDFDocument;
  constructor(doc: PDFDocument) { this.doc = doc; doc.registerFontkit(fontkit as never); }

  private get(file: string) {
    let p = this.fonts.get(file);
    if (!p) {
      p = (async () => {
        const font = await this.doc.embedFont(await fontBytes(file), { subset: true, features: { liga: false, kern: false } });
        return { font, chars: new Set(font.getCharacterSet()) };
      })();
      this.fonts.set(file, p);
    }
    return p;
  }

  /** Split a line into runs, each with a font that really contains its characters. */
  async segments(text: string, style: Style, size: number, color = '#000000'): Promise<Segment[]> {
    const main = await this.get(fontFile(style.font, style.bold, style.italic));
    const clean = text.replace(/\t/g, '    ').replace(/[\u0000-\u001f\u200b\ufeff]/g, '');
    const cover = (ch: string) => main.chars.has(ch.codePointAt(0)!);
    const chars = [...clean];
    if (chars.every(cover)) return clean ? [{ kind: 'font', font: main.font, text: clean, width: main.font.widthOfTextAtSize(clean, size) }] : [];
    const back = await this.get(fallbackFile(style.bold));
    const pick = (ch: string) => (cover(ch) ? 0 : back.chars.has(ch.codePointAt(0)!) ? 1 : 2);
    const runs: { k: number; s: string }[] = [];
    for (const ch of chars) {
      const last = runs[runs.length - 1];
      let k = pick(ch);
      // Joiners and marks must stay with the script they shape.
      if (last?.k === 2 && /[\p{M}\u200c\u200d]/u.test(ch)) k = 2;
      if (last && last.k === k) last.s += ch; else runs.push({ k, s: ch });
    }
    const out: Segment[] = [];
    for (const { k, s } of runs) {
      if (k < 2) {
        const font = k ? back.font : main.font;
        out.push({ kind: 'font', font, text: s, width: font.widthOfTextAtSize(s, size) });
      } else if (canRaster) {
        this.rasterised = true;
        out.push({ kind: 'raster', text: s, ...(await raster(s, style, size, color)) });
      } else {
        for (const ch of s) this.replaced.add(ch);
        const q = '?'.repeat([...s].length);
        out.push({ kind: 'font', font: main.font, text: q, width: main.font.widthOfTextAtSize(q, size) });
      }
    }
    return out;
  }
  async width(text: string, style: Style, size: number) {
    return (await this.segments(text, style, size)).reduce((a, s) => a + s.width, 0);
  }
}
