import { test, expect } from '@playwright/test';
import { captureErrors } from './helpers.js';

test.use({ viewport: { width: 1600, height: 900 } });

test('production workbench previews class effects', async ({ page }) => {
  const errors = captureErrors(page);
  await page.goto('/');
  await page.click('[data-screen="production"]');
  await expect(page.locator('.workbench-head h2')).toHaveText('Production methods');
  await page.locator('.method-row[data-method="Cooperative mill"]').click();
  await expect(page.locator('.order-preview h3')).toHaveText('Cooperative mill');
  await expect(page.locator('.workbench-content')).toContainText('Class effects');
  expect(errors).toEqual([]);
});

test('nation ledger expands, customizes, and searches nations', async ({ page }) => {
  const errors = captureErrors(page);
  await page.goto('/');
  await page.click('#panelWide');
  await expect(page.locator('#workspace')).toHaveClass(/panel-wide/);
  await page.click('#panelFull');
  await expect(page.locator('#workspace')).toHaveClass(/panel-full/);
  await page.click('#panelFull');
  await page.click('#layoutBtn');
  await page.uncheck('[data-module="ledger"]');
  await expect(page.locator('.dossier-body')).not.toContainText('State ledger');
  await page.click('[data-screen="foreign"]');
  await page.click('[data-section="Nation directory"]');
  await page.fill('#nationSearch', 'Japan');
  await expect(page.locator('.directory-row:visible')).toHaveCount(1);
  await page.locator('.directory-row[data-name="Tokugawa Japan"]').click();
  await expect(page.locator('#dossierTitle')).toHaveText('Tokugawa Japan');
  expect(errors).toEqual([]);
});

test('shell switches between base, split, and focus', async ({ page }) => {
  const errors = captureErrors(page);
  await page.goto('/');
  await expect(page.locator('#workspace')).not.toHaveClass(/workbench-open/);

  await page.click('[data-screen="state"]');
  await expect(page.locator('#workspace')).toHaveClass(/workbench-open/);
  await expect(page.locator('#workspace')).toHaveClass(/split/);
  await expect(page.locator('#splitToggle')).toBeVisible();
  for (const selector of ['.center-stack', '#workbench', '#dossier']) {
    const box = await page.locator(selector).boundingBox();
    expect(box).not.toBeNull();
    expect(box.width).toBeGreaterThan(0);
  }
  expect(await page.locator('.map-shell').evaluate((el) => getComputedStyle(el).visibility)).toBe('visible');

  await page.click('#splitToggle');
  await expect(page.locator('#workspace')).toHaveClass(/focus/);
  expect(await page.locator('.map-shell').evaluate((el) => getComputedStyle(el).visibility)).toBe('hidden');
  expect(await page.locator('#workbench').boundingBox()).not.toBeNull();
  expect(await page.locator('#dossier').boundingBox()).not.toBeNull();

  await page.click('#splitToggle');
  await expect(page.locator('#workspace')).toHaveClass(/split/);

  await page.click('[data-screen="state"]');
  await expect(page.locator('#workspace')).not.toHaveClass(/workbench-open/);

  await page.click('[data-screen="state"]');
  await page.keyboard.press('Escape');
  await expect(page.locator('#workspace')).not.toHaveClass(/workbench-open/);

  await page.click('[data-screen="state"]');
  await page.click('#closeWorkbench');
  await expect(page.locator('#workspace')).not.toHaveClass(/workbench-open/);
  expect(errors).toEqual([]);
});

test('split is forced off below 1280px', async ({ page }) => {
  await page.goto('/');
  await page.click('[data-screen="state"]');
  await expect(page.locator('#workspace')).toHaveClass(/split/);

  await page.setViewportSize({ width: 1200, height: 900 });
  await expect(page.locator('#workspace')).toHaveClass(/focus/);
  await expect(page.locator('#workspace')).not.toHaveClass(/split/);
  await expect(page.locator('#splitToggle')).toBeHidden();

  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.locator('#workspace')).toHaveClass(/split/);
  await expect(page.locator('#splitToggle')).toBeVisible();
});

test('chronicle spans the full workspace width', async ({ page }) => {
  await page.goto('/');
  for (const mode of ['base', 'split']) {
    if (mode === 'split') {
      await page.click('[data-screen="state"]');
      await expect(page.locator('#workspace')).toHaveClass(/split/);
    }
    const workspace = await page.locator('#workspace').boundingBox();
    const chronicle = await page.locator('.chronicle').boundingBox();
    const dossier = await page.locator('#dossier').boundingBox();
    expect(chronicle.width).toBeGreaterThanOrEqual(workspace.width * 0.98);
    expect(dossier.y + dossier.height).toBeLessThanOrEqual(chronicle.y + 1);
  }
});

test('dossier reference tabs and act-toward control', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.tab')).toHaveCount(5);
  await expect(page.locator('[data-tab="orders"]')).toHaveCount(0);
  const playerTabs = await page.locator('.tab').allTextContents();
  const playerSections = await page.locator('.dossier-body .section-title').allTextContents();
  await expect(page.locator('#actTowardBtn')).toBeHidden();

  const capital = page.locator('[data-capital="France"] .capital-dot').first();
  const box = await capital.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('#dossierTitle')).toHaveText('France');
  await expect(page.locator('#actTowardBtn')).toBeVisible();
  expect(await page.locator('.tab').allTextContents()).toEqual(playerTabs);
  expect(await page.locator('.dossier-body .section-title').allTextContents()).toEqual(playerSections);

  await page.click('#actTowardBtn');
  await expect(page.locator('#workspace')).toHaveClass(/split/);
  expect(await page.evaluate(() => window.AtlasDebug.getState().screen)).toBe('foreign');
  expect(await page.evaluate(() => window.AtlasDebug.getState().workbenchSection)).toBe('Relations');
  expect(await page.evaluate(() => window.AtlasDebug.getState().split)).toBe(true);
});

test('workbench decision queue maps event tags to screens', async ({ page }) => {
  await page.goto('/');
  await page.click('[data-screen="production"]');
  await expect(page.locator('aside.desk-queue')).toContainText('No pending decisions in this domain');

  await page.evaluate(() => {
    window.AtlasDebug.seedEvent({ tag: 'Production', title: 'Seeded mill', date: 'April 1804' });
    window.AtlasDebug.seedEvent({ tag: 'Trade', title: 'Seeded tariff', date: 'April 1804' });
  });
  await expect(page.locator('aside.desk-queue .desk-chip')).toHaveCount(1);
  await expect(page.locator('aside.desk-queue')).toContainText('Seeded mill');

  await page.click('[data-screen="military"]');
  await expect(page.locator('aside.desk-queue')).toContainText('No pending decisions in this domain');
  await page.click('[data-screen="institutions"]');
  await expect(page.locator('aside.desk-queue')).toContainText('No pending decisions in this domain');

  await page.click('[data-screen="foreign"]');
  const expected = await page.evaluate(() => {
    const map = {
      Production: 'production',
      'Class politics': 'classes',
      Markets: 'world',
      Trade: 'foreign',
      Empire: 'foreign',
      'Fiscal base': 'state',
      Contradiction: 'contradictions',
      Infrastructure: 'production',
      Organization: 'classes',
      Finance: 'world',
      Government: 'state',
    };
    return window.AtlasDebug.getState().events.filter((event) => map[event.tag] === 'foreign').length;
  });
  await expect(page.locator('aside.desk-queue .desk-chip')).toHaveCount(Math.min(6, expected));
});

test('chronicle desk button opens the mapped screen without changing selection', async ({ page }) => {
  await page.goto('/');
  const before = await page.evaluate(() => window.AtlasDebug.getState().selected);
  const desk = page.locator('.event-card .event-desk').first();
  await expect(desk).toBeVisible();
  const screen = await desk.getAttribute('data-desk-screen');
  await desk.click();
  expect(await page.evaluate(() => window.AtlasDebug.getState().screen)).toBe(screen);
  expect(await page.evaluate(() => window.AtlasDebug.getState().selected)).toBe(before);
  await expect(page.locator('#workspace')).toHaveClass(/workbench-open/);
});
