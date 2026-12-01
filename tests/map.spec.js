import { test, expect } from '@playwright/test';
import { captureErrors } from './helpers.js';

test.use({ viewport: { width: 1600, height: 900 } });

test('loads the atlas shell and all analytical map plates', async ({ page }) => {
  const errors = captureErrors(page);
  await page.goto('/');
  await expect(page.locator('#dossierTitle')).toHaveText('United Kingdom');
  await expect(page.locator('.menu-tab')).toHaveCount(8);
  await expect(page.locator('.tab')).toHaveCount(5);
  await expect(page.locator('[data-tab="orders"]')).toHaveCount(0);
  await expect(page.locator('.mode-btn')).toHaveCount(8);
  await expect(page.locator('.mode-btn').first()).toHaveText('Political');
  await expect(page.locator('.mode-btn').first()).toHaveClass(/active/);
  await expect(page.locator('#workspace')).not.toHaveClass(/workbench-open/);
  expect(await page.locator('.map-shell').evaluate((el) => getComputedStyle(el).visibility)).toBe('visible');
  expect(await page.evaluate(() => window.AtlasDebug.getState().mode)).toBe('political');
  const count = await page.locator('.country').count();
  const metrics = await page.evaluate(() => window.AtlasDebug.getMetrics());
  expect(metrics.countryCount).toBe(count);
  await expect(page.locator('#tiles .tile').first().locator('.continent-label')).toHaveCount(7);
  await expect(page.locator('.map-label')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('clicking a foreign capital opens its dossier', async ({ page }) => {
  const errors = captureErrors(page);
  await page.goto('/');
  const capital = page.locator('[data-capital="France"] .capital-dot').first();
  const box = await capital.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('#dossierTitle')).toHaveText('France');
  await expect(page.locator('#dossierKicker')).toHaveText('Foreign dossier');
  await page.click('#returnPlayer');
  await expect(page.locator('#dossierTitle')).toHaveText('United Kingdom');
  expect(errors).toEqual([]);
});

test('map plates, tooltips, and debug close stay intact', async ({ page }) => {
  const errors = captureErrors(page);
  await page.goto('/');
  for (const mode of [
    'political',
    'formations',
    'production',
    'classes',
    'institutions',
    'contradictions',
    'empire',
    'infrastructure',
  ]) {
    await page.click(`.mode-btn[data-mode="${mode}"]`);
    expect(await page.evaluate(() => window.AtlasDebug.getState().mode)).toBe(mode);
  }

  const country = page.locator('[data-capital="France"] .capital-dot').first();
  const box = await country.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('#tooltip')).toBeVisible();

  await page.click('[data-screen="state"]');
  await expect(page.locator('#workspace')).toHaveClass(/workbench-open/);
  await page.evaluate(() => window.AtlasDebug.openScreen('atlas'));
  await expect(page.locator('#workspace')).not.toHaveClass(/workbench-open/);
  expect(errors).toEqual([]);
});

test('legend collapses, expands, and persists across modes and saves', async ({ page }) => {
  const errors = captureErrors(page);
  await page.goto('/');
  const legend = page.locator('#mapLegend');
  const toggle = page.locator('#legendToggle');
  const body = page.locator('#legendBody');

  await expect(body).toBeVisible();
  await expect(legend).not.toHaveClass(/collapsed/);
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle).toHaveText('▾');
  const expandedWidth = (await legend.boundingBox()).width;
  expect(expandedWidth).toBeGreaterThan(200);

  await toggle.click();
  await expect(body).toBeHidden();
  await expect(legend).toHaveClass(/collapsed/);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toHaveText('▸');
  await expect(toggle).toHaveAttribute('title', 'Expand key');
  const collapsedWidth = (await legend.boundingBox()).width;
  expect(collapsedWidth).toBeLessThanOrEqual(180);
  expect(collapsedWidth).toBeLessThan(expandedWidth);

  await toggle.click();
  await expect(body).toBeVisible();
  await expect(legend).not.toHaveClass(/collapsed/);
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle).toHaveText('▾');
  expect((await legend.boundingBox()).width).toBeGreaterThan(200);

  await toggle.click();
  await expect(legend).toHaveClass(/collapsed/);
  await page.click('.mode-btn[data-mode="formations"]');
  await expect(legend).toHaveClass(/collapsed/);
  await expect(body).toBeHidden();
  await expect(body).toContainText('Social formation');
  await expect(page.locator('#legendPlate')).toContainText('Formations');

  await page.click('#saveBtn');
  await page.reload();
  await expect(page.locator('#dossierTitle')).toHaveText('United Kingdom');
  await expect(legend).not.toHaveClass(/collapsed/);
  await page.click('#loadBtn');
  await expect(legend).toHaveClass(/collapsed/);
  await expect(body).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');

  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(legend).not.toHaveClass(/collapsed/);
  await expect(body).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect(errors).toEqual([]);
});
