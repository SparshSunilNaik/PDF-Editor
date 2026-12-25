import { expect, test } from '@playwright/test';
import { unzipSync } from 'fflate';
import { Document, Packer, Paragraph, HeadingLevel, TextRun } from 'docx';
import { imageBoxes, makePdf, makePng, openPdfjs, pageText } from '../helpers';
import { asFile, openTool, png, save } from './util';

const dl = { name: 'Download', exact: true } as const, get = (page: import('@playwright/test').Page) => save(page, () => page.getByRole('button', dl).click());
const magic = (b: Uint8Array) => Buffer.from(b.slice(0, 12)).toString('latin1');
const photo = makePng(300, 200, (x, y) => [x % 256, y, 120, 255]);

test('PDF to PNG, JPG and WebP', async ({ page }) => {
  await openTool(page, 'pdf-to-images', asFile('doc.pdf', await makePdf([{}, { rotate: 90 }])));
  for (const [f, sig] of [['PNG', 'PNG'], ['JPG', '\xff\xd8'], ['WebP', 'WEBP']] as const) {
    await page.getByRole('radio', { name: f }).check(); await page.getByRole('button', { name: /^Convert/ }).click();
    const files = Object.values(unzipSync((await save(page, () => page.getByRole('button', { name: 'Download all as ZIP' }).click())).bytes)); expect(files).toHaveLength(2); expect(magic(files[0]!)).toContain(sig); expect(files[0]!.length).toBeGreaterThan(1500);
    await page.getByRole('button', { name: 'Change settings' }).click();
  }
});
test('PDF to text and Word', async ({ page }) => {
  const pdf = asFile('doc.pdf', await makePdf([{}, {}])); await openTool(page, 'pdf-to-text', pdf); await page.getByRole('button', { name: 'Get the text' }).click(); const t = await get(page); expect(t.name).toBe('doc.txt'); expect(new TextDecoder().decode(t.bytes)).toMatch(/Page 1[\s\S]*Page 2/);
  await openTool(page, 'pdf-to-word', pdf); await page.getByRole('button', { name: 'Convert to Word' }).click(); const w = await get(page); expect(w.name).toBe('doc.docx'); expect(new TextDecoder().decode(unzipSync(w.bytes)['word/document.xml'])).toContain('Page 2');
});
test('images to PDF', async ({ page }) => {
  await openTool(page, 'images-to-pdf', [png('a.png', photo), png('b.png', photo)]); await page.getByRole('button', { name: /^Make/ }).click(); const b = (await get(page)).bytes; expect((await openPdfjs(b)).numPages).toBe(2);
  const [i] = await imageBoxes(b, 1); expect(i!.w / i!.h).toBeCloseTo(1.5, 1);
});
test('Word, Markdown, text and HTML to PDF', async ({ page }) => {
  const word = await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph({ text: 'Quarterly plan', heading: HeadingLevel.HEADING_1 }), new Paragraph({ children: [new TextRun({ text: 'Budget is ₹5,000', bold: true })] })] }] }));
  for (const [tool, f, want] of [
    ['word-to-pdf', asFile('plan.docx', word, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), ['Quarterly plan', '₹5,000']],
    ['markdown-to-pdf', asFile('n.md', '# Notes\n\n- one\n- two\n\n| A | B |\n|---|---|\n| x | y |\n\n<img src=x onerror="window.__pwned=1"><script>window.__pwned=1</script>', 'text/markdown'), ['Notes', 'two']],
    ['text-to-pdf', asFile('n.txt', 'Plain words\nnext line', 'text/plain'), ['Plain words', 'next line']],
    ['html-to-pdf', asFile('p.html', '<title>T</title><h1>Saved page</h1><p>Body text</p><script>window.__pwned=1</script><img src="https://example.com/track.png">', 'text/html'), ['Saved page', 'Body text']],
  ] as const) {
    await openTool(page, tool, f); await page.getByRole('button', { name: 'Convert to PDF' }).click(); const t = (await pageText((await get(page)).bytes)).join(' ').replace(/\s+/g, ' ').replace('₹ ', '₹');
    for (const w of want) expect(t).toContain(w); expect(t).not.toContain('pwned'); expect(await page.evaluate(() => '__pwned' in window)).toBe(false);
  }
});
test('image tools', async ({ page }) => {
  const size = (b: Uint8Array) => page.evaluate(async (a) => { const i = await createImageBitmap(new Blob([new Uint8Array(a)])); return [i.width, i.height]; }, [...b]);
  await openTool(page, 'convert-image', png('p.png', photo)); await page.getByRole('radio', { name: 'WebP' }).check(); await page.getByRole('button', { name: 'Convert image to WebP' }).click(); expect(magic((await get(page)).bytes)).toContain('WEBP');
  await openTool(page, 'resize-image', png('p.png', photo)); await page.getByRole('button', { name: 'Resize' }).click(); expect(await size((await get(page)).bytes)).toEqual([150, 100]);
  await openTool(page, 'rotate-image', png('p.png', photo)); await page.getByRole('button', { name: 'Apply' }).click(); expect(await size((await get(page)).bytes)).toEqual([200, 300]);
  await openTool(page, 'compress-image', png('p.png', makePng(400, 300, (x, y) => [(x * y) % 256, (x * 7) % 256, (y * 3) % 256, 255]))); await page.getByRole('button', { name: 'Compress' }).click(); await expect(page.locator('.results')).toContainText('% smaller');
  await openTool(page, 'crop-image', png('p.png', photo)); await page.getByRole('radio', { name: 'Square' }).check(); await page.getByLabel('Width').fill('120'); await page.getByLabel('Width').press('Tab'); await page.getByRole('button', { name: 'Crop', exact: true }).click(); expect(await size((await get(page)).bytes)).toEqual([120, 120]);
});
