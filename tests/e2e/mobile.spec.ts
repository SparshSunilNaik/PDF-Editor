import { expect, test } from '@playwright/test';
import { imageBoxes, makePdf } from '../helpers';
import { asFile, elementBox, openEditor, openTool, save, uploadSignature } from './util';

test('sign on a phone', async ({ page }) => {
  await openEditor(page, await makePdf([{}, {}]), 'letter.pdf', 'sign-pdf'); await uploadSignature(page);
  const v = page.viewportSize()!, tools = (await page.locator('.tools').boundingBox())!; expect(tools.y + tools.height).toBeLessThanOrEqual(v.height + 1); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Signing lines' }).click(); const m = (await page.locator('.pop:popover-open').boundingBox())!; expect(m.y).toBeGreaterThanOrEqual(0); expect(m.y + m.height).toBeLessThanOrEqual(v.height); await page.getByRole('button', { name: /^Page 1: / }).click();
  const a = await elementBox(page), out = await save(page, () => page.getByRole('button', { name: 'Download signed PDF' }).click()), [i] = await imageBoxes(out.bytes, a.page + 1); expect(Math.abs(i!.x - a.x)).toBeLessThan(0.6); expect(Math.abs(i!.y - a.y)).toBeLessThan(0.6);
});
test('no sideways scrolling, and controls are large enough to tap', async ({ page }) => {
  for (const [id, f] of [['', null], ['split-pdf', 2], ['redact-pdf', 1], ['page-numbers', 1], ['protect-pdf', 1]] as const) {
    if (f) { await openTool(page, id, asFile('x.pdf', await makePdf(Array.from({ length: f }, () => ({}))))); await expect(page.locator('.bench, .board').first()).toBeVisible(); } else await page.goto('./');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), id).toBeLessThanOrEqual(0);
    const small = await page.evaluate(() => [...document.querySelectorAll('button,select,.btn,.tool')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.width < 24 || r.height < 24); }).map((e) => e.outerHTML.slice(0, 90))); expect(small, id).toEqual([]);
  }
});
