import { expect, test } from '@playwright/test';
import { makePdf } from '../helpers';
import { asFile, openEditor, save, uploadSignature } from './util';
import { createRequire } from 'node:module';
import { TOOL_IDS } from './ids';

const lint = createRequire(import.meta.url).resolve('@accesslint/core/iife');

for (const part of [0, 1, 2]) test.describe(`addresses, part ${part + 1}`, () => {
  test.use({ serviceWorkers: 'block' });
  test('every tool has its own working address under the site folder', async ({ page, request }) => {
    const errors: string[] = [], ids = TOOL_IDS.filter((_, i) => i % 3 === part); page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    for (const id of ids) { const r = await request.get(`tools/${id}/`); expect(r.status(), id).toBe(200); expect(await r.text()).toMatch(/<title>[^<]+privately in your browser/); await page.goto(`tools/${id}/`); await expect(page.locator('h1').first()).toBeVisible(); await expect(page.locator('.drop')).toBeVisible(); }
    expect(errors).toEqual([]);
  });
});
test('an unknown address explains itself', async ({ page }) => { await page.goto('tools/no-such-tool'); await expect(page.locator('h1')).toBeVisible(); await expect(page.getByRole('main').getByRole('link').first()).toBeVisible(); });
test('search, categories, back button', async ({ page }) => {
  await page.goto('./'); await page.getByRole('searchbox').fill('offer letter'); await expect(page.getByRole('link', { name: /Sign a PDF/ }).last()).toBeVisible(); await page.getByRole('searchbox').fill('zzzz'); await expect(page.getByText(/Nothing|No tool/).first()).toBeVisible(); await page.getByRole('searchbox').fill('');
  await page.locator('#tools').getByRole('link', { name: /Merge PDFs/ }).click(); await expect(page).toHaveURL(/tools\/merge-pdf/); await page.goBack(); await expect(page.locator('#tools')).toBeVisible();
});
test('dropping a file on the home page offers the right tools', async ({ page }) => {
  await page.goto('./'); await page.locator('input[type=file]').first().setInputFiles(asFile('x.pdf', await makePdf([{}]))); await page.getByRole('dialog').getByRole('button', { name: /Sign a PDF/ }).click(); await expect(page.getByRole('heading', { name: 'Your signature' })).toBeVisible();
});
test('signing talks to nobody, and works with the connection off', async ({ page, context, baseURL }) => {
  const sent: string[] = [], home = new URL(baseURL!).host; page.on('request', (r) => { const u = new URL(r.url()); if (!['blob:', 'data:'].includes(u.protocol) && (u.host !== home || r.method() !== 'GET' || r.postData())) sent.push(`${r.method()} ${r.url()}`); });
  await page.goto('./'); await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForFunction(async () => (await caches.keys()).length > 0); await page.reload(); await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true); await page.goto('tools/sign-pdf/'); await page.locator('.drop input[type=file]').setInputFiles(asFile('x.pdf', await makePdf([{}]))); await uploadSignature(page);
  expect((await save(page, () => page.getByRole('button', { name: 'Download signed PDF' }).click())).bytes.length).toBeGreaterThan(1000); expect(sent).toEqual([]);
});
test('the page cannot reach other sites even if asked', async ({ page }) => { await page.goto('./'); expect(await page.evaluate(() => fetch('https://example.com/').then(() => 'sent', () => 'blocked'))).toBe('blocked'); });

test.describe('accessibility', () => {
  test.use({ bypassCSP: true, contextOptions: { reducedMotion: 'reduce' } });
  const audit = async (page: import('@playwright/test').Page) => { await page.addScriptTag({ path: lint }); return page.evaluate(() => (window as never as { AccessLint: { runAudit: (d: Document) => { violations: { ruleId: string; message: string; selector: string }[] } } }).AccessLint.runAudit(document).violations.map((v) => `${v.ruleId}: ${v.message} @ ${v.selector}`)); };
  for (const theme of ['light', 'dark'] as const) test(`no violations found, ${theme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme }); await page.goto('./'); expect.soft(await audit(page), 'home').toEqual([]);
    await page.goto('tools/organize-pdf/'); await expect(page.locator('.drop')).toBeVisible(); expect.soft(await audit(page), 'drop').toEqual([]); await page.locator('.drop input[type=file]').setInputFiles(asFile('x.pdf', await makePdf([{}, {}]))); await expect(page.locator('.tile')).toHaveCount(2); expect.soft(await audit(page), 'board').toEqual([]);
    await page.goto('tools/protect-pdf/'); await page.locator('.drop input[type=file]').setInputFiles(asFile('x.pdf', await makePdf([{}]))); await expect(page.locator('.bench')).toBeVisible(); expect.soft(await audit(page), 'options').toEqual([]);
    await openEditor(page, await makePdf([{}, {}])); expect.soft(await audit(page), 'editor').toEqual([]); await page.keyboard.press('s'); expect.soft(await audit(page), 'signature dialog').toEqual([]); await uploadSignature(page); expect.soft(await audit(page), 'editor with item').toEqual([]);
  });
});
