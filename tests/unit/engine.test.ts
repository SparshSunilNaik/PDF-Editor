import { beforeAll, describe, expect, it } from 'vitest';
import { PDFDocument, PDFName } from '@cantoo/pdf-lib';
import { silent } from '../../src/engine/context';
import { assemble } from '../../src/engine/ops/pages';
import { stamp } from '../../src/engine/ops/stamp';
import { pageNumbers, watermark } from '../../src/engine/ops/decorate';
import { readMetadata, writeMetadata } from '../../src/engine/ops/metadata';
import { decrypt, protect, repack } from '../../src/engine/ops/qpdf';
import { imagesToPdf, layout } from '../../src/engine/ops/layout';
import type { El } from '../../src/lib/elements';
import { corners } from '../../src/lib/geometry';
import { imageBoxes, makePdf, openPdfjs, pageText, solidPng, useDiskAssets } from '../helpers';

beforeAll(useDiskAssets);
const sig = { sig: { bytes: solidPng(200, 80, [20, 30, 120, 255]), type: 'png' as const } };
const image = (o: Partial<El> = {}): El => ({ id: 'a', type: 'image', asset: 'sig', role: 'signature', page: 0, x: 330, y: 610, w: 150, h: 60, rot: 0, opacity: 1, ...o }) as El;
const text = (t: string, o: Partial<El> = {}): El => ({ id: 't', type: 'text', text: t, lines: t.split('\n'), page: 0, x: 72, y: 200, w: 300, h: 40, rot: 0, opacity: 1, font: 'sans', size: 14, bold: false, italic: false, color: '#112233', align: 'left', autoWidth: true, ...o }) as El;

describe('signature placement', () => {
  for (const rotate of [0, 90, 180, 270])
    for (const extra of [{}, { crop: [36, 48, 520, 700] as [number, number, number, number] }, { userUnit: 1.5 }])
      it(`lands exactly where the preview shows it: /Rotate ${rotate} ${JSON.stringify(extra)}`, async () => {
        const src = await makePdf([{}, { rotate, ...extra }, {}]);
        const out = await stamp({ bytes: src, elements: [image({ page: 1, x: 210, y: 330 })], assets: sig }, silent);
        const [b, ...rest] = await imageBoxes(out, 2);
        expect(rest).toHaveLength(0);
        expect(b!.x).toBeCloseTo(210, 2); expect(b!.y).toBeCloseTo(330, 2); expect(b!.w).toBeCloseTo(150, 2); expect(b!.h).toBeCloseTo(60, 2);
        // upright, not mirrored: top-left corner of the picture is the top-left corner on screen
        expect(b!.quad[0]![0]).toBeCloseTo(210, 2); expect(b!.quad[0]![1]).toBeCloseTo(330, 2);
        expect(await imageBoxes(out, 1)).toHaveLength(0); expect(await imageBoxes(out, 3)).toHaveLength(0);
      });
  it('honours free rotation of the signature on a rotated page', async () => {
    const el = image({ rot: 33, x: 200, y: 300 });
    const out = await stamp({ bytes: await makePdf([{ rotate: 90 }]), elements: [el], assets: sig }, silent);
    const want = corners(el, 33), got = (await imageBoxes(out, 1))[0]!.quad;
    want.forEach((p, i) => { expect(got[i]![0]).toBeCloseTo(p.x, 2); expect(got[i]![1]).toBeCloseTo(p.y, 2); });
  });
  it('keeps the original text and adds no watermark', async () => {
    const src = await makePdf([{}]);
    expect(await pageText(await stamp({ bytes: src, elements: [image()], assets: sig }, silent))).toEqual(await pageText(src));
  });
  it('puts text baselines where the preview puts them', async () => {
    const out = await stamp({ bytes: await makePdf([{ rotate: 90 }]), elements: [text('Accepted ₹12,00,000\nसाइन')], assets: {} }, silent);
    const pg = await (await openPdfjs(out)).getPage(1), vp = pg.getViewport({ scale: 1 });
    const it = (await pg.getTextContent()).items.find((i) => 'str' in i && i.str.startsWith('Accepted')) as { transform: number[]; str: string };
    const [x, y] = vp.convertToViewportPoint(it.transform[4]!, it.transform[5]!);
    expect(x).toBeCloseTo(72, 1); expect(y).toBeCloseTo(200 + 0.95 * 14, 1);
    expect((await pageText(out))[0]).toContain('₹');
  });
  it('draws every other element type and writes notes as real comments', async () => {
    const b = { page: 0, x: 50, y: 50, w: 60, h: 30, rot: 10, opacity: 0.8 };
    const els = [
      { ...b, id: '1', type: 'rect', stroke: '#000000', strokeWidth: 2, fill: '#ffffff' }, { ...b, id: '2', type: 'ellipse', stroke: '#c56b4e', strokeWidth: 0, fill: '#c56b4e' },
      { ...b, id: '3', type: 'arrow', stroke: '#000', strokeWidth: 2 }, { ...b, id: '4', type: 'pen', stroke: '#000000', strokeWidth: 1, points: [{ x: 0, y: 0 }, { x: 0.5, y: 1 }, { x: 1, y: 0 }] },
      { ...b, id: '5', type: 'highlight', fill: '#ffe08a' }, { ...b, id: '6', type: 'mark', mark: 'dot', stroke: '#000000' }, { ...b, id: '7', type: 'mark', mark: 'check', stroke: '#000000' },
      { ...b, id: '8', type: 'note', text: 'Check clause 4 – ₹', fill: '#ffe08a', w: 22, h: 22 },
    ] as El[];
    const out = await stamp({ bytes: await makePdf([{ rotate: 270 }]), elements: els, assets: {} }, silent);
    const pg = await (await openPdfjs(out)).getPage(1);
    await pg.getOperatorList();
    const [a] = await pg.getAnnotations();
    expect(a.contentsObj.str).toBe('Check clause 4 – ₹');
    const vp = pg.getViewport({ scale: 1 }), r = [...vp.convertToViewportPoint(a.rect[0], a.rect[1]), ...vp.convertToViewportPoint(a.rect[2], a.rect[3])];
    expect(Math.min(r[0]!, r[2]!)).toBeCloseTo(50, 1); expect(Math.min(r[1]!, r[3]!)).toBeCloseTo(50, 1);
  });
});

describe('pages', () => {
  const run = async (sources: Uint8Array[], plans: Parameters<typeof assemble>[0]['plans']) => assemble({ sources, plans }, silent);
  it('merges in order', async () => {
    const [out] = await run([await makePdf([{}, {}], 'A'), await makePdf([{ rotate: 90 }], 'B')], [[{ src: 1, page: 0, rotate: 0 }, { src: 0, page: 0, rotate: 0 }, { src: 0, page: 1, rotate: 0 }]]);
    const t = await pageText(out!);
    expect(t.map((s) => s.slice(0, 3))).toEqual(['B 1', 'A 1', 'A 2']);
    expect((await PDFDocument.load(out!)).getPage(0).getRotation().angle).toBe(90);
  });
  it('splits, reorders, deletes, duplicates, rotates and inserts blanks', async () => {
    const src = await makePdf([{}, {}, { rotate: 270 }, {}]);
    const p = (page: number, rotate = 0) => ({ src: 0, page, rotate });
    const [a, b] = await run([src], [[p(3), p(2, 90)], [p(0), p(0), { blank: { w: 300, h: 200 } }]]);
    expect((await pageText(a!)).map((s) => s.slice(0, 6))).toEqual(['Page 4', 'Page 3']);
    expect((await PDFDocument.load(a!)).getPage(1).getRotation().angle).toBe(0);
    const d = await PDFDocument.load(b!);
    expect(d.getPageCount()).toBe(3); expect(d.getPage(2).getSize()).toEqual({ width: 300, height: 200 });
  });
  it('refuses to make an empty PDF', async () => { await expect(run([await makePdf([{}])], [[]])).rejects.toThrow('at least one page'); });
});

describe('finishing', () => {
  it('numbers pages', async () => {
    const out = await pageNumbers({ bytes: await makePdf([{}, { rotate: 90 }, {}]), o: { position: 'bottom-center', format: 'Page {n} of {total}', start: 1, skipFirst: true, font: 'sans', size: 10, color: '#333333', margin: 30 } }, silent);
    const t = await pageText(out);
    expect(t[0]).not.toContain('Page 1 of 2'); expect(t[1]).toContain('Page 1 of 2'); expect(t[2]).toContain('Page 2 of 2');
  });
  it('watermarks only the chosen pages', async () => {
    const o = { text: 'DRAFT', font: 'sans' as const, size: 60, color: '#aa0000', opacity: 0.2, angle: -45, layout: 'center' as const, imageScale: 0.5, pages: [1] };
    const t = await pageText(await watermark({ bytes: await makePdf([{}, {}]), o }, silent));
    expect(t[0]).not.toContain('DRAFT'); expect(t[1]).toContain('DRAFT');
  });
  it('edits and strips metadata', async () => {
    const src = await makePdf([{}]);
    expect((await readMetadata({ bytes: src })).author).toBe('Test Author');
    const set = await writeMetadata({ bytes: src, set: { title: 'T', author: '', subject: 'S', keywords: 'a, b' } });
    expect(await readMetadata({ bytes: set })).toMatchObject({ title: 'T', author: '', subject: 'S' });
    const none = await writeMetadata({ bytes: src, set: null });
    expect(await readMetadata({ bytes: none })).toMatchObject({ title: '', author: '', producer: '', created: '', modified: '' });
    expect(new TextDecoder('latin1').decode(none)).not.toContain('Test Author');
  });
});

describe('passwords', () => {
  it('encrypts with AES-256 and only opens with the password', async () => {
    const src = await makePdf([{}]);
    const enc = await protect({ bytes: src, o: { password: 'correct horse', owner: '', print: true, copy: false, modify: false } });
    await expect(openPdfjs(enc)).rejects.toMatchObject({ name: 'PasswordException' });
    const d = await openPdfjs(enc, 'correct horse'); expect(d.numPages).toBe(1);
    await expect(stamp({ bytes: enc, elements: [], assets: {} }, silent)).rejects.toMatchObject({ code: 'encrypted' });
    await expect(decrypt({ bytes: enc, password: 'wrong' })).rejects.toMatchObject({ code: 'bad-password' });
    expect(await pageText(await decrypt({ bytes: enc, password: 'correct horse' }))).toEqual(await pageText(src));
  });
  it('repacks without losing content', async () => { const s = await makePdf([{}, {}]); expect(await pageText(await repack({ bytes: s }))).toEqual(await pageText(s)); });
});

describe('invalid input', () => {
  it.each([['garbage', new TextEncoder().encode('%PDF-1.7 nonsense')], ['empty', new Uint8Array()]])('reports %s clearly', async (_n, bytes) => {
    await expect(assemble({ sources: [bytes], plans: [[{ src: 0, page: 0, rotate: 0 }]] }, silent)).rejects.toMatchObject({ name: 'AppError', code: 'invalid' });
  });
});

describe('documents to PDF', () => {
  const o = { size: 'a4' as const, landscape: false, margin: 60, font: 'serif' as const, fontSize: 11 };
  it('lays out headings, lists, tables, code and links as selectable text', async () => {
    const long = Array.from({ length: 900 }, (_, i) => `word${i}`).join(' ');
    const r = await layout({ o, blocks: [
      { t: 'h', level: 1, runs: [{ text: 'A heading' }] }, { t: 'p', runs: [{ text: long }] },
      { t: 'li', depth: 0, marker: '•', runs: [{ text: 'First ' }, { text: 'bold', b: true }] },
      { t: 'table', header: true, rows: [[[{ text: 'Name' }], [{ text: 'Total' }]], [[{ text: 'Tea' }], [{ text: '₹40' }]]] },
      { t: 'code', text: 'const a = 1;\n' + 'x'.repeat(300) }, { t: 'p', runs: [{ text: 'https://example.com', link: 'https://example.com' }] }, { t: 'hr' }, { t: 'break' }, { t: 'quote', runs: [{ text: 'Quoted' }] },
    ] }, silent);
    const t = await pageText(r.bytes);
    expect(r.pages).toBeGreaterThan(2); expect(t.join(' ')).toContain('word899'); expect(t.join('').replace(/\s/g, '')).toContain('NameTotalTea₹40'); expect(t.at(-1)).toContain('Quoted');
    const d = await openPdfjs(r.bytes), links = (await Promise.all(Array.from({ length: d.numPages }, async (_, i) => (await d.getPage(i + 1)).getAnnotations()))).flat();
    expect(links.some((a) => a.url === 'https://example.com/')).toBe(true);
  });
  it('makes one page per image', async () => {
    const im = { bytes: solidPng(300, 100, [1, 2, 3, 255]), type: 'png' as const };
    const d = await PDFDocument.load(await imagesToPdf({ images: [im, im], o: { fit: 'a4', margin: 20, orientation: 'auto' } }, silent));
    expect(d.getPageCount()).toBe(2); expect(d.getPage(0).getWidth()).toBeGreaterThan(d.getPage(0).getHeight()); expect(d.catalog.has(PDFName.of('Pages'))).toBe(true);
  });
});
