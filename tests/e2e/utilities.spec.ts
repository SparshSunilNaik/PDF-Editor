import { expect, test } from '@playwright/test';
import { PDFDocument } from '@cantoo/pdf-lib';
import { imageBoxes, makePdf, makePng, openPdfjs, pageText } from '../helpers';
import { asFile, openTool, png, save } from './util';

const dl = { name: 'Download', exact: true } as const, get = (page: import('@playwright/test').Page) => save(page, () => page.getByRole('button', dl).click());
const raw = (b: Uint8Array) => Buffer.from(b).toString('latin1');

test('redaction destroys what is underneath', async ({ page }) => {
  const src = await makePdf([{}, { rotate: 90 }], 'Secret'); await openTool(page, 'redact-pdf', asFile('s.pdf', src));
  await page.getByLabel('Find and mark words').fill('secret'); await page.getByRole('button', { name: 'Find and mark' }).click(); await expect(page.getByText('Marked 2 places')).toBeVisible();
  const box = (await page.locator('.page-wrap svg').first().boundingBox())!; await page.mouse.move(box.x + 40, box.y + 40); await page.mouse.down(); await page.mouse.move(box.x + 140, box.y + 90, { steps: 4 }); await page.mouse.up();
  await page.getByRole('button', { name: 'Redact 3 areas' }).click(); const out = (await get(page)).bytes;
  expect((await pageText(out)).join('').trim()).toBe(''); expect(raw(out)).not.toContain('Secret'); expect(raw(out)).not.toContain('Test Author');
  const d = await openPdfjs(out), p = (await d.getPage(2)).getViewport({ scale: 1 }); expect([Math.round(p.width), Math.round(p.height)]).toEqual([792, 612]);
  // The word must be solid black in the picture itself, and the rest of the page must still be there.
  await openTool(page, 'edit-pdf', asFile('out.pdf', out)); await expect(page.locator('.page .page-canvas[data-ready]').first()).toBeVisible();
  const dark = (n: number, areas: number[][]) => page.locator('.page').nth(n).locator('canvas').evaluate((c: HTMLCanvasElement, areas) => { const k = c.width / c.getBoundingClientRect().width * (c.closest('.page')!.getBoundingClientRect().width / Number((c.closest('.page')!.querySelector('svg')!.getAttribute('viewBox')!).split(' ')[2])), g = c.getContext('2d')!; return areas.map(([x, y, w, h]) => { const a = g.getImageData(x! * k, y! * k, w! * k, h! * k).data; let n = 0; for (let i = 0; i < a.length; i += 4) if (a[i]! < 90) n++; return n / (a.length / 4); }); }, areas);
  const [word, line] = await dark(0, [[60, 374, 74, 28], [60, 690, 150, 14]]); expect(word).toBe(1); expect(line).toBeGreaterThan(0.03); expect(line).toBeLessThan(0.6);
  // On the sideways page the word runs down the screen.
  await page.getByRole('button', { name: 'Page 2' }).click(); await expect(page.locator('.page').nth(1).locator('.page-canvas[data-ready]')).toBeVisible(); expect((await dark(1, [[392, 60, 26, 74]]))[0]).toBe(1);
});
test('compare finds a changed word and an unchanged page', async ({ page }) => {
  await openTool(page, 'compare-pdf', [asFile('old.pdf', await makePdf([{}, {}])), asFile('new.pdf', await (async () => { const d = await PDFDocument.load(await makePdf([{}, {}])); d.getPage(1).drawText('Extra clause', { x: 60, y: 300, size: 14 }); return d.save(); })())]);
  await page.getByRole('button', { name: 'Compare', exact: true }).click(); await expect(page.getByRole('heading', { name: '1 of 2 pages changed' })).toBeVisible(); await expect(page.locator('ins').filter({ hasText: 'Extra clause' })).toBeVisible();
  const r = await save(page, () => page.getByRole('button', { name: 'Download the list' }).click()); expect(new TextDecoder().decode(r.bytes)).toContain('+ Extra clause');
});
test('compress, number, watermark', async ({ page }) => {
  const d = await PDFDocument.create(), im = await d.embedPng(makePng(1600, 1200, (x, y) => [(x * 3 + y) % 256, (y * 5) % 256, (x ^ y) & 255, 255])); d.addPage([400, 300]).drawImage(im, { x: 0, y: 0, width: 400, height: 300 }); const big = await d.save();
  await openTool(page, 'compress-pdf', asFile('big.pdf', big)); await page.getByRole('radio', { name: 'Smallest' }).check(); await page.getByRole('button', { name: /^Compress/ }).click(); const c = (await get(page)).bytes; expect(c.length).toBeLessThan(big.length * 0.6); expect(await imageBoxes(c, 1)).toHaveLength(1);
  await openTool(page, 'page-numbers', asFile('n.pdf', await makePdf([{}, {}]))); await page.getByRole('radio', { name: 'Page 1 of 9' }).check(); await page.getByRole('button', { name: 'Number the pages' }).click(); expect((await pageText((await get(page)).bytes))[1]).toContain('Page 2 of 2');
  await openTool(page, 'watermark-pdf', asFile('n.pdf', await makePdf([{}]))); await page.getByRole('button', { name: 'Add watermark' }).click(); expect((await pageText((await get(page)).bytes))[0]).toMatch(/draft|confidential/i);
});
test('encrypt, open with a password, unlock', async ({ page }) => {
  await openTool(page, 'protect-pdf', asFile('p.pdf', await makePdf([{}]))); await page.getByRole('button', { name: 'Encrypt' }).click(); await expect(page.getByRole('alert')).toContainText('Choose a password');
  await page.getByLabel('Password to open').fill('kite 42'); await page.getByLabel('Type it again').fill('kite 42'); await page.getByRole('button', { name: 'Encrypt' }).click(); const e = (await get(page)).bytes;
  await expect(openPdfjs(e)).rejects.toThrow(/password/i); expect((await openPdfjs(e, 'kite 42')).numPages).toBe(1);
  await openTool(page, 'edit-pdf', asFile('locked.pdf', e)); const q = page.getByRole('dialog'); await q.getByLabel(/Password for/).fill('nope'); await q.getByRole('button', { name: 'Open PDF' }).click(); await expect(q).toContainText('does not open'); await q.getByLabel(/Password for/).fill('kite 42'); await q.getByRole('button', { name: 'Open PDF' }).click(); await expect(page.locator('.page .page-canvas[data-ready]')).toBeVisible();
  await openTool(page, 'unlock-pdf', asFile('locked.pdf', e)); await page.getByRole('button', { name: 'Remove password' }).click(); await q.getByLabel(/Password for/).fill('kite 42'); await q.getByRole('button', { name: 'Open PDF' }).click(); expect((await openPdfjs((await get(page)).bytes)).numPages).toBe(1);
});
test('see, change and erase document details', async ({ page }) => {
  const f = asFile('m.pdf', await makePdf([{}])); await openTool(page, 'pdf-metadata', f); await expect(page.getByLabel('Author')).toHaveValue('Test Author'); await page.getByLabel('Title').fill('New title'); await page.getByRole('button', { name: 'Save details' }).click();
  expect((await PDFDocument.load((await get(page)).bytes, { updateMetadata: false })).getTitle()).toBe('New title');
  await openTool(page, 'pdf-metadata', f); await page.getByRole('button', { name: 'Erase everything' }).click(); const b = (await get(page)).bytes; expect((await PDFDocument.load(b, { updateMetadata: false })).getAuthor()).toBeUndefined(); expect(raw(b)).not.toContain('Test Author');
});
test('reads a scan into a searchable PDF and text', async ({ page }) => {
  test.setTimeout(60_000);
  // Make a scan: text drawn as pixels only.
  await page.goto('./'); const scan = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 1240; c.height = 500; const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, 1240, 500); g.fillStyle = '#111'; g.font = '64px Georgia'; g.fillText('The quick brown fox', 90, 170); g.fillText('jumps over lazy dogs', 90, 300); return c.toDataURL('image/png').split(',')[1]!; }), 'base64');
  await openTool(page, 'ocr', png('scan.png', new Uint8Array(scan))); await page.getByRole('radio', { name: 'Both' }).check(); await page.getByRole('button', { name: 'Read the text' }).click(); await expect(page.getByRole('heading', { name: '2 files are ready' })).toBeVisible({ timeout: 45_000 });
  const pdf = (await save(page, () => page.getByRole('button', { name: 'Download scan-searchable.pdf' }).click())).bytes, txt = (await save(page, () => page.getByRole('button', { name: 'Download scan.txt' }).click())).bytes;
  expect(new TextDecoder().decode(txt)).toContain('quick brown fox'); expect((await pageText(pdf)).join(' ').replace(/\s+/g, ' ')).toContain('brown'); expect(await imageBoxes(pdf, 1)).toHaveLength(1);
  // The hidden words must lie over the picture of the words.
  const pg = await (await openPdfjs(pdf)).getPage(1), vp = pg.getViewport({ scale: 1 }), it = (await pg.getTextContent()).items.find((i) => 'str' in i && /quick/i.test(i.str)) as { transform: number[] }; const [x, y] = vp.convertToViewportPoint(it.transform[4]!, it.transform[5]!); expect(Math.abs((y as number) / vp.height - 0.34)).toBeLessThan(0.05); expect((x as number) / vp.width).toBeLessThan(0.45);
});
