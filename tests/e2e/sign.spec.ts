import { expect, test } from '@playwright/test';
import { imageBoxes, makePdf, openPdfjs, pageText } from '../helpers';
import { centreOf, dragBy, elementBox, openEditor, pixelDiff, save, scribble, uploadSignature } from './util';

const near = (a: number, b: number, d = 0.6) => expect(Math.abs(a - b), `${a} should be about ${b}`).toBeLessThan(d);

for (const [name, pages] of [['one page', [{}]], ['several pages', [{}, { w: 842, h: 595 }, {}]], ['a sideways page', [{ rotate: 90 }]], ['a cropped, upside-down page', [{ rotate: 180, crop: [40, 60, 480, 640] }]]] as [string, Parameters<typeof makePdf>[0]][]) {
  test(`sign ${name}: upload, move, resize, turn, export`, async ({ page }) => {
    const src = await makePdf(pages);
    await openEditor(page, src, 'letter.pdf', 'sign-pdf');
    await uploadSignature(page);
    const start = await elementBox(page);
    await dragBy(page, await centreOf(page, '.el[data-type=image]'), 90, 120);
    const moved = await elementBox(page);
    expect(moved.x).toBeGreaterThan(start.x + 20); expect(moved.y).toBeGreaterThan(start.y + 20);
    await dragBy(page, await centreOf(page, '[data-handle=se] rect'), 50, 30);
    const big = await elementBox(page);
    expect(big.w).toBeGreaterThan(moved.w + 10); near(big.w / big.h, moved.w / moved.h, 0.02); near(big.x, moved.x, 0.01);
    await dragBy(page, await centreOf(page, '.spin circle:last-child'), -60, 0);
    const want = await elementBox(page);
    expect(want.rot).toBeGreaterThan(5);
    const out = await save(page, () => page.getByRole('button', { name: 'Download signed PDF' }).click());
    expect(out.name).toBe('letter-signed.pdf');
    // Judge the file with PDF.js, not with our own maths.
    const got = (await imageBoxes(out.bytes, want.page + 1))[0]!, cx = got.quad.reduce((s, q) => s + q[0], 0) / 4, cy = got.quad.reduce((s, q) => s + q[1], 0) / 4;
    near(cx, want.x + want.w / 2); near(cy, want.y + want.h / 2);
    near(Math.hypot(got.quad[1]![0] - got.quad[0]![0], got.quad[1]![1] - got.quad[0]![1]), want.w);
    near((Math.atan2(got.quad[1]![1] - got.quad[0]![1], got.quad[1]![0] - got.quad[0]![0]) * 180) / Math.PI, want.rot, 0.5);
    expect(await pageText(out.bytes)).toEqual(await pageText(src)); // nothing lost, nothing added: no watermark
    expect((await openPdfjs(out.bytes)).numPages).toBe(pages.length);
  });
}

test('the exported page looks like the preview, for every kind of element', async ({ page }) => {
  await openEditor(page, await makePdf([{ rotate: 90, w: 500, h: 700 }]));
  const p = (await page.locator('.page').boundingBox())!, at = (x: number, y: number) => ({ x: p.x + p.width * x, y: p.y + p.height * y });
  await page.keyboard.press('t'); await page.mouse.click(at(0.08, 0.1).x, at(0.08, 0.1).y);
  await page.keyboard.type('Accepted by Asha Verma ₹12,00,000'); await page.keyboard.press('Escape');
  for (const [k, x, y, w, h] of [['r', 0.1, 0.25, 0.18, 0.15], ['o', 0.35, 0.25, 0.18, 0.15], ['a', 0.6, 0.35, 0.2, -0.1], ['h', 0.08, 0.42, 0.3, 0.06], ['p', 0.6, 0.55, 0.15, 0.08]] as const) { await page.keyboard.press('v'); await page.keyboard.press(k); await dragBy(page, at(x, y), p.width * w, p.height * h); }
  await page.keyboard.press('v'); await page.keyboard.press('k'); await page.mouse.click(at(0.5, 0.7).x, at(0.5, 0.7).y); await page.keyboard.press('v');
  await page.keyboard.press('s'); await uploadSignature(page); await page.getByRole('button', { name: 'Position and size' }).click(); await page.locator('.pos').getByLabel('Angle').fill('12'); await page.locator('.pos').getByLabel('Angle').press('Enter');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.mouse.move(2, 400);
  await expect(page.locator('.selection')).toHaveCount(0); expect(await page.locator('.el').count()).toBe(8);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  const before = await page.locator('.page').screenshot(), out = await save(page, () => page.keyboard.press('ControlOrMeta+s'));
  await openEditor(page, out.bytes, 'again.pdf'); await page.mouse.move(2, 400);
  const after = await page.locator('.page').screenshot();
  expect(await pixelDiff(page, before, after)).toBeLessThan(0.002);
});

test('draw, type and photograph a signature', async ({ page }) => {
  await openEditor(page, await makePdf([{}]), 'letter.pdf', 'sign-pdf');
  const d = page.getByRole('dialog');
  await d.getByRole('button', { name: 'Place signature' }).click(); await expect(d.getByRole('alert')).toContainText('no ink');
  const pad = (await d.locator('.pad canvas').boundingBox())!;
  await dragBy(page, { x: pad.x + 80, y: pad.y + 90 }, 160, 40, 20); await dragBy(page, { x: pad.x + 260, y: pad.y + 120 }, 90, -60, 20);
  await d.getByRole('button', { name: 'Place signature' }).click(); await expect(page.locator('.el[data-type=image]')).toHaveCount(1);
  await page.keyboard.press('s'); await d.getByRole('radio', { name: 'Type' }).check(); await d.getByLabel('Your name').fill('Asha Verma'); await d.getByRole('button', { name: 'Place signature' }).click();
  await expect(page.locator('.el[data-type=image]')).toHaveCount(2);
  // A photo on grey paper: the paper must become clear and the ink must stay.
  await page.keyboard.press('s'); await d.getByRole('radio', { name: 'Upload' }).check(); await d.locator('input[type=file]').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(scribble([206, 200, 190, 255])) });
  await expect(d.getByLabel('Remove the paper')).toBeChecked();
  const px = await d.locator('.sig-preview canvas').evaluate((c: HTMLCanvasElement) => { const a = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let ink = 0, clear = 0; for (let i = 3; i < a.length; i += 4) { if (a[i]! > 200) ink++; else if (a[i]! < 10) clear++; } return { ink: ink / (a.length / 4), clear: clear / (a.length / 4) }; });
  expect(px.ink).toBeGreaterThan(0.04); expect(px.clear).toBeGreaterThan(0.85);
  await d.getByRole('button', { name: 'Place signature' }).click(); await expect(page.locator('.el[data-type=image]')).toHaveCount(3);
  const out = await save(page, () => page.getByRole('button', { name: 'Download signed PDF' }).click()); expect(await imageBoxes(out.bytes, 1)).toHaveLength(3);
});
