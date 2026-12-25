import { expect, type Download, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { makePng } from '../helpers';

export const SHOTS = new URL('../../documentation/screenshots/', import.meta.url).pathname;
/** A made-up scribble: dark blue waves on clear paper. Not anybody's signature. */
export const scribble = (paper: [number, number, number, number] = [0, 0, 0, 0]) =>
  makePng(420, 160, (x, y) => { const c = 80 + Math.sin(x / 17) * 42 * Math.cos(x / 110) + Math.sin(x / 41) * 14; return x > 20 && x < 400 && Math.abs(y - c) < 5 ? [31, 58, 122, 255] : paper; });
export const asFile = (name: string, b: Uint8Array | string, mimeType = 'application/pdf') => ({ name, mimeType, buffer: Buffer.from(b) });
export const png = (name: string, b: Uint8Array) => asFile(name, b, 'image/png');

export const bytesOf = async (d: Download) => new Uint8Array(await readFile(await d.path()));
export const save = async (page: Page, click: () => Promise<unknown>) => { const [d] = await Promise.all([page.waitForEvent('download'), click()]); return { name: d.suggestedFilename(), bytes: await bytesOf(d) }; };

export async function openTool(page: Page, id: string, files: ReturnType<typeof asFile> | ReturnType<typeof asFile>[]) {
  await page.goto(`tools/${id}/`);
  await page.locator('.drop input[type=file]').setInputFiles(files);
}
export async function openEditor(page: Page, pdf: Uint8Array, name = 'letter.pdf', tool = 'edit-pdf') {
  await openTool(page, tool, asFile(name, pdf));
  await expect(page.locator('.page .page-canvas[data-ready]').first()).toBeVisible();
}
export async function uploadSignature(page: Page, img = scribble()) {
  const d = page.getByRole('dialog');
  await d.getByRole('radio', { name: 'Upload' }).check();
  await d.locator('input[type=file]').setInputFiles(png('scribble.png', img));
  await expect(d.locator('.sig-preview canvas')).toBeVisible();
  await d.getByRole('button', { name: 'Place signature' }).click();
  await expect(page.locator('.el[data-type=image]')).toHaveCount(1);
}
/** Numbers the preview is using, read from the page itself. */
export const elementBox = (page: Page, sel = '.el[data-type=image]') => page.locator(sel).last().evaluate((g) => {
  const [, x, y] = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(g.getAttribute('transform')!)!, r = /rotate\(([-\d.]+)/.exec(g.getAttribute('transform')!)!, b = g.querySelector('image,rect:first-child')!;
  return { x: +x!, y: +y!, w: +b.getAttribute('width')!, h: +b.getAttribute('height')!, rot: +r[1]!, page: +g.closest('svg')!.getAttribute('data-page')! };
});
export async function dragBy(page: Page, from: { x: number; y: number }, dx: number, dy: number, steps = 8) { await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(from.x + dx, from.y + dy, { steps }); await page.mouse.up(); }
export const centreOf = async (page: Page, sel: string) => { const b = (await page.locator(sel).last().boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };

/** Share of clearly different pixels between two screenshots, compared inside the browser. */
export const pixelDiff = (page: Page, a: Buffer, b: Buffer) => page.evaluate(async ([x, y]) => {
  const px = async (s: string) => { const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob()), c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d')!; g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height); };
  const [p, q] = [await px(x!), await px(y!)]; if (p.width !== q.width || Math.abs(p.height - q.height) > 1) return 1;
  // Ignore antialiasing: a pixel counts only when nothing within one pixel of it matches.
  const W = p.width, H = Math.min(p.height, q.height), at = (d: ImageData, X: number, Y: number) => { const k = (Y * W + X) * 4; return [d.data[k]!, d.data[k + 1]!, d.data[k + 2]!]; }; let n = 0;
  for (let Y = 1; Y < H - 1; Y++) for (let X = 1; X < W - 1; X++) { const u = at(p, X, Y); let ok = false; for (let j = -1; j <= 1 && !ok; j++) for (let i = -1; i <= 1 && !ok; i++) { const v = at(q, X + i, Y + j); ok = Math.max(Math.abs(u[0]! - v[0]!), Math.abs(u[1]! - v[1]!), Math.abs(u[2]! - v[2]!)) < 70; } if (!ok) n++; }
  return n / (W * H);
}, [a.toString('base64'), b.toString('base64')]);
