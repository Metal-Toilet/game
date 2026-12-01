import { test, expect } from '@playwright/test';
import { captureErrors } from './helpers.js';

test.use({ viewport: { width: 1600, height: 900 } });

test('manual time controls advance and restore the date', async ({ page }) => {
  const errors = captureErrors(page);
  await page.goto('/');
  await expect(page.locator('#dateMain')).toHaveText('March 1804');
  await page.click('#saveBtn');
  await page.click('#advanceThree');
  await expect(page.locator('#dateMain')).toHaveText('June 1804');
  await page.click('#loadBtn');
  await expect(page.locator('#dateMain')).toHaveText('March 1804');
  expect(errors).toEqual([]);
});

test('debug console exposes state, actions, and snapshots', async ({ page }) => {
  const errors = captureErrors(page);
  await page.goto('/?debug=1');
  await expect(page.locator('#atlasDebugPanel')).toHaveClass(/open/);
  const initialState = await page.evaluate(() => window.AtlasDebug.getState());
  expect(initialState.player).toBe('United Kingdom');
  await page.click('[data-debug-tab="actions"]');
  await page.click('[data-debug-action="france"]');
  await expect(page.locator('#dossierTitle')).toHaveText('France');
  await page.click('[data-debug-action="advance1"]');
  await expect(page.locator('#dateMain')).toHaveText('April 1804');
  const metrics = await page.evaluate(() => window.AtlasDebug.getMetrics());
  const renderedCountries = await page.locator('.country').count();
  expect(metrics.countryCount).toBe(renderedCountries);
  expect(metrics.lastTickMs).toBeGreaterThanOrEqual(0);
  const downloadPromise = page.waitForEvent('download');
  await page.click('[data-debug-action="snapshot"]');
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toContain('atlas-1804-04.json');
  expect(errors).toEqual([]);
});

test('save and load preserve the split preference', async ({ page }) => {
  await page.goto('/');
  await page.click('[data-screen="production"]');
  await page.click('#splitToggle');
  await expect(page.locator('#workspace')).toHaveClass(/focus/);
  expect(await page.evaluate(() => window.AtlasDebug.getState().split)).toBe(false);
  await page.click('#saveBtn');

  await page.reload();
  await expect(page.locator('#dossierTitle')).toHaveText('United Kingdom');
  await page.waitForFunction(() => Boolean(window.AtlasDebug?.getState));
  await page.click('#loadBtn');
  await page.click('[data-screen="production"]');
  await expect(page.locator('#workspace')).toHaveClass(/focus/);
  expect(await page.evaluate(() => window.AtlasDebug.getState().split)).toBe(false);
});
