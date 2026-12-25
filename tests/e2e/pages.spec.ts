import { expect, test } from '@playwright/test';
import { unzipSync } from 'fflate';
import { makePdf, openPdfjs, pageText } from '../helpers';
import { asFile, openTool, save } from './util';

const five = () => makePdf([{}, {}, {}, {}, {}]);
const dl = { name: 'Download', exact: true } as const;
const nums = async (b: Uint8Array) => (await pageText(b)).map((t) => +(/Page (\d)/.exec(t)?.[1] ?? 0));

test('split evenly and at chosen cuts', async ({ page }) => {
  await openTool(page, 'split-pdf', asFile('five.pdf', await five())); await page.getByRole('button', { name: 'Cut evenly' }).click();
  await page.getByRole('button', { name: 'Split into 3 PDFs' }).click(); const zip = await save(page, () => page.getByRole('button', { name: 'Download all as ZIP' }).click()), files = unzipSync(zip.bytes);
  expect(Object.keys(files)).toEqual(['five-part-1.pdf', 'five-part-2.pdf', 'five-part-3.pdf']); expect(await nums(files['five-part-2.pdf']!)).toEqual([3, 4]);
  await page.getByRole('button', { name: 'Change settings' }).click(); await page.getByRole('button', { name: 'Clear cuts' }).click(); await page.getByRole('button', { name: 'Cut after page 1' }).click(); await expect(page.getByRole('button', { name: 'Split into 2 PDFs' })).toBeEnabled();
});
test('extract and delete by typing ranges or pressing pages', async ({ page }) => {
  await openTool(page, 'extract-pages', asFile('five.pdf', await five())); await page.getByLabel('Pages', { exact: true }).fill('9'); await expect(page.getByRole('alert')).toBeVisible();
  await page.getByLabel('Pages', { exact: true }).fill('2, 4-5'); await page.getByRole('button', { name: 'Page 2', exact: true }).click(); await expect(page.getByLabel('Pages', { exact: true })).toHaveValue('4-5');
  await page.getByRole('button', { name: 'Extract 2 pages' }).click(); expect(await nums((await save(page, () => page.getByRole('button', dl).click())).bytes)).toEqual([4, 5]);
  await openTool(page, 'delete-pages', asFile('five.pdf', await five())); await page.getByRole('button', { name: 'Page 3, delete' }).click(); await page.getByRole('button', { name: 'Delete 1 page' }).click(); expect(await nums((await save(page, () => page.getByRole('button', dl).click())).bytes)).toEqual([1, 2, 4, 5]);
});
test('reorder by button and by drag, turn, duplicate, blank page, second PDF', async ({ page }) => {
  await openTool(page, 'organize-pdf', asFile('five.pdf', await five())); await expect(page.locator('.tile')).toHaveCount(5);
  await page.getByRole('button', { name: 'Move page 1 later' }).click(); // 2 1 3 4 5
  await page.locator('.tile').nth(4).dragTo(page.locator('.tile').nth(0)); // 5 2 1 3 4
  await page.getByRole('button', { name: 'Remove page 5' }).click(); await page.getByRole('button', { name: 'Undo' }).click(); await page.getByRole('button', { name: 'Remove page 5' }).click(); // 5 2 1 3
  await page.getByRole('button', { name: 'Turn page 1 right' }).click(); await page.getByRole('button', { name: 'Duplicate page 2' }).click(); await page.getByRole('button', { name: 'Add blank page' }).click(); // 5r 2 2 1 3 _
  await page.locator('input[type=file]').setInputFiles(asFile('two.pdf', await makePdf([{}], 'Other'))); await expect(page.locator('.tile')).toHaveCount(7);
  await page.getByRole('button', { name: 'Save new order' }).click(); const out = (await save(page, () => page.getByRole('button', dl).click())).bytes;
  expect(await nums(out)).toEqual([5, 2, 2, 1, 3, 0, 0]); expect((await pageText(out))[6]).toContain('Other 1'); expect((await (await openPdfjs(out)).getPage(1)).rotate).toBe(90);
});
test('rotate pages adds to the rotation already there', async ({ page }) => {
  await openTool(page, 'rotate-pdf', asFile('r.pdf', await makePdf([{ rotate: 90 }, {}]))); await page.getByRole('button', { name: 'Turn all right' }).click(); await page.getByRole('button', { name: /Turn page 2 right/ }).click(); await page.getByRole('button', { name: 'Save turned pages' }).click();
  const d = await openPdfjs((await save(page, () => page.getByRole('button', dl).click())).bytes); expect([(await d.getPage(1)).rotate, (await d.getPage(2)).rotate]).toEqual([180, 180]);
});
test('merge in the chosen order', async ({ page }) => {
  await openTool(page, 'merge-pdf', [asFile('a.pdf', await makePdf([{}], 'Alpha')), asFile('b.pdf', await makePdf([{}, {}], 'Beta'))]); await page.getByRole('button', { name: 'Move b.pdf up' }).click(); await page.getByRole('button', { name: /^Merge/ }).click();
  expect((await pageText((await save(page, () => page.getByRole('button', dl).click())).bytes)).map((t) => t.split(' ')[0])).toEqual(['Beta', 'Beta', 'Alpha']);
});
