import { expect, test } from '@playwright/test';
import { makePdf, imageBoxes, solidPng } from '../helpers';
import { asFile, centreOf, dragBy, elementBox, openEditor, openTool, save, uploadSignature } from './util';

test('undo, redo, duplicate, repeat on every page, delete', async ({ page }) => {
  await openEditor(page, await makePdf([{}, {}, {}])); const els = page.locator('.el');
  await page.keyboard.press('s'); await uploadSignature(page); const a = await elementBox(page);
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('Shift+ArrowDown'); const b = await elementBox(page); expect(b.x).toBeCloseTo(a.x + 1, 3); expect(b.y).toBeCloseTo(a.y + 10, 3);
  await page.keyboard.press('ControlOrMeta+z'); expect(await elementBox(page)).toEqual(a);
  await page.keyboard.press('ControlOrMeta+Shift+z'); expect(await elementBox(page)).toEqual(b);
  await page.keyboard.press('ControlOrMeta+d'); await expect(els).toHaveCount(2); await page.keyboard.press('Delete'); await expect(els).toHaveCount(1);
  await els.first().focus(); await page.getByRole('button', { name: 'Repeat on every page' }).click();
  const out = await save(page, () => page.keyboard.press('ControlOrMeta+s')); for (const n of [1, 2, 3]) expect(await imageBoxes(out.bytes, n)).toHaveLength(1);
});
test('fits the window, with the page strip in view', async ({ page }) => {
  await openEditor(page, await makePdf([{}, {}, {}])); const f = (await page.locator('.film').boundingBox())!, v = page.viewportSize()!;
  expect(f.y + f.height).toBeLessThanOrEqual(v.height + 0.5); expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Page 3' }).click(); await expect(page.getByRole('button', { name: 'Page 3' })).toHaveAttribute('aria-current', 'page');
});
test('works from the keyboard alone', async ({ page }) => {
  await openEditor(page, await makePdf([{}])); await page.keyboard.press('t'); await page.getByRole('button', { name: 'Place it for me' }).focus(); await page.keyboard.press('Enter');
  await page.keyboard.type('Typed only'); await page.keyboard.press('Escape'); await expect(page.locator('.el')).toHaveAttribute('aria-label', /Typed only/);
  await page.locator('.el').focus(); await page.keyboard.press('Enter'); await expect(page.locator('.text-edit textarea')).toBeFocused(); await page.keyboard.press('Escape');
  await page.keyboard.press('t'); await page.getByRole('button', { name: 'Place it for me' }).click(); await page.keyboard.press('Escape'); await expect(page.locator('.el')).toHaveCount(1); // empty text leaves nothing behind
});
test('zoom keeps placement, and handles stay usable', async ({ page }) => {
  await openEditor(page, await makePdf([{}])); await page.keyboard.press('s'); await uploadSignature(page);
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.locator('.el').scrollIntoViewIfNeeded(); const a = await elementBox(page), z = (await page.locator('.page').boundingBox())!.width / 612;
  await dragBy(page, await centreOf(page, '.el'), 60 * z, 43 * z); const b = await elementBox(page); expect(Math.abs(b.x - a.x - 60)).toBeLessThan(5 / z + 1); expect(Math.abs(b.y - a.y - 43)).toBeLessThan(5 / z + 1);
});
test('moves an item to another page by dragging', async ({ page }) => {
  await openEditor(page, await makePdf([{ h: 260 }, { h: 260 }])); await page.keyboard.press('s'); await uploadSignature(page); await page.locator('.stage').evaluate((e) => e.scrollTo(0, 0));
  const to = (await page.locator('.page').nth(1).boundingBox())!, c = await centreOf(page, '.el'); await dragBy(page, c, 0, to.y + 90 - c.y); expect((await elementBox(page)).page).toBe(1);
});
test('jumps to a signing line', async ({ page }) => {
  await openEditor(page, await makePdf([{}, {}])); await page.keyboard.press('s'); await uploadSignature(page);
  await page.getByRole('button', { name: 'Signing lines' }).click(); await page.getByRole('button', { name: /^Page 2: / }).click();
  const b = await elementBox(page); expect(b.page).toBe(1); expect(Math.abs(b.y + b.h - (792 - 90))).toBeLessThan(6);
});
test('nothing is kept unless asked, and asking works', async ({ page }) => {
  await openEditor(page, await makePdf([{}])); await page.keyboard.press('s'); await uploadSignature(page);
  const names = () => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name)); expect(await names()).toEqual([]);
  await page.getByRole('button', { name: 'Keep a copy in this browser' }).click(); await page.waitForTimeout(1300);
  await page.goto('./'); await page.getByRole('link', { name: /letter\.pdf/ }).click(); await expect(page.locator('.el[data-type=image]')).toHaveCount(1);
  await page.keyboard.press('s'); await page.getByRole('dialog').getByLabel(/Remember this signature/).check(); await page.getByRole('dialog').getByRole('radio', { name: 'Type' }).check(); await page.getByLabel('Your name').fill('A'); await page.getByRole('button', { name: 'Place signature' }).click(); await expect(page.locator('.el[data-type=image]')).toHaveCount(2);
  await page.keyboard.press('s'); await page.getByRole('button', { name: 'Use saved signature 1' }).click(); await expect(page.locator('.el[data-type=image]')).toHaveCount(3);
  await page.waitForTimeout(1000); await page.goto('./'); await page.getByRole('button', { name: 'Erase saved data' }).click(); await page.getByRole('button', { name: 'Erase everything' }).click(); await expect(page.getByText('Pick up where you left off')).toHaveCount(0); await page.reload(); await expect(page.locator('h1')).toBeVisible(); await expect(page.getByText('Pick up where you left off')).toHaveCount(0);
});
test('refuses files it cannot use, in plain words', async ({ page }) => {
  await openTool(page, 'edit-pdf', asFile('photo.pdf', solidPng(4, 4, [0, 0, 0, 255]))); await expect(page.getByRole('alert')).toContainText('is PNG');
  await page.locator('.drop input[type=file]').setInputFiles(asFile('broken.pdf', '%PDF-1.7 not really')); await expect(page.getByRole('alert')).toContainText('damaged');
  await page.locator('.drop input[type=file]').setInputFiles(asFile('zero.pdf', '')); await expect(page.getByRole('alert')).toContainText('empty');
});
