import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';
import { asFile, openEditor, openTool, SHOTS } from './util';

/** An invented letter from an invented company, used for the screenshots in the README. Run with SHOTS=1. */
async function letter() {
  const d = await PDFDocument.create(), serif = await d.embedFont(StandardFonts.TimesRoman), bold = await d.embedFont(StandardFonts.TimesRomanBold); d.setTitle('Paperkite letter');
  const p = d.addPage([595, 842]), ink = rgb(0.17, 0.14, 0.12), t = (s: string, x: number, y: number, size = 12, f = serif) => p.drawText(s, { x, y, size, font: f, color: ink });
  t('Paperkite Studio', 64, 762, 24, bold); p.drawLine({ start: { x: 64, y: 742 }, end: { x: 531, y: 742 }, thickness: 0.8, color: rgb(0.64, 0.29, 0.18) }); t('Dear Asha,', 64, 704);
  ['We loved meeting you, and we would like you to join us as a design intern this summer.', 'You will work with a small team on books, posters and one very large map.', '', 'Your first day is Monday 1 June. The studio opens at ten, and there is always tea.', 'If the terms on the next page suit you, sign below and send this back by Friday.', '', 'Warm regards,', 'Mira Dsouza, Paperkite Studio'].forEach((l, i) => t(l, 64, 676 - i * 20));
  t('Signature: ______________________________', 64, 420); t('Date: ________________', 360, 420);
  const q = d.addPage([595, 842]); q.drawText('Terms', { x: 64, y: 762, size: 24, font: bold, color: ink }); ['1. The internship lasts ten weeks.', '2. You keep the rights to your own sketches.', '3. Either side may end it with a week of notice.'].forEach((l, i) => q.drawText(l, { x: 64, y: 710 - i * 24, size: 12, font: serif, color: ink }));
  return d.save();
}
test.skip(!process.env.SHOTS, 'only when asked');
for (const [name, w, h, theme] of [['desktop', 1440, 900, 'light'], ['dark', 1440, 900, 'dark'], ['tablet', 820, 1180, 'light'], ['phone', 390, 844, 'light'], ['phone-dark', 390, 844, 'dark']] as const) test(name, async ({ browser }) => {
  test.setTimeout(60_000); await mkdir(SHOTS, { recursive: true });
  const c = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, reducedMotion: 'reduce', baseURL: 'http://localhost:4173/PDF-Editor/', hasTouch: w < 900, isMobile: w < 900, deviceScaleFactor: 1 }), page = await c.newPage(), shot = (n: string) => page.screenshot({ path: `${SHOTS}${n}-${name}.png` }), pdf = await letter();
  await page.goto('./'); await page.waitForTimeout(500); await shot('home'); await page.locator('#tools').scrollIntoViewIfNeeded(); await page.locator('#tools').evaluate((e) => e.scrollIntoView()); await shot('catalogue'); await page.locator('#privacy').evaluate((e) => e.scrollIntoView()); await shot('privacy');
  await openEditor(page, pdf, 'paperkite-letter.pdf', 'sign-pdf'); await page.getByRole('dialog').getByRole('radio', { name: 'Type' }).check(); await page.getByLabel('Your name').fill('Asha Verma'); await page.waitForTimeout(500); await shot('signature');
  await page.getByRole('button', { name: 'Place signature' }).click(); await page.getByRole('button', { name: 'Signing lines' }).click(); await page.waitForTimeout(250); await shot('signing-lines'); await page.getByRole('button', { name: /^Page 1: / }).click(); await expect(page.locator('.selection')).toBeVisible(); await page.waitForTimeout(400); await shot('editor');
  await openTool(page, 'organize-pdf', asFile('paperkite-letter.pdf', pdf)); await expect(page.locator('.page-canvas[data-ready]')).toHaveCount(2); await shot('pages');
  await openTool(page, 'split-pdf', asFile('paperkite-letter.pdf', pdf)); await page.getByRole('button', { name: 'Cut after page 1' }).click(); await page.waitForTimeout(400); await shot('split');
  await openTool(page, 'page-numbers', asFile('paperkite-letter.pdf', pdf)); await page.waitForTimeout(200); await shot('numbers'); await page.getByRole('button', { name: 'Number the pages' }).click(); await expect(page.getByRole('heading', { name: 'Your file is ready' })).toBeVisible(); await shot('result');
  await openTool(page, 'redact-pdf', asFile('paperkite-letter.pdf', pdf)); await page.getByLabel('Find and mark words').fill('Asha'); await page.getByRole('button', { name: 'Find and mark' }).click(); await page.waitForTimeout(500); await shot('redact');
  await c.close();
});
