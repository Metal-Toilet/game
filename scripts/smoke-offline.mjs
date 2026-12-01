import { chromium } from 'playwright';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
const fileUrl = pathToFileURL(path.join(root, 'index.html')).href;
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
const errors = [];
const requests = [];

page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});
page.on('request', (request) => requests.push(request.url()));

await page.goto(`${fileUrl}?debug=1`);
await page.waitForTimeout(350);

const result = await page.evaluate(() => ({
  debugApi: typeof window.AtlasDebug,
  countryCount: document.querySelectorAll('.country').length,
  reportedCountryCount: window.AtlasDebug?.getMetrics?.().countryCount,
  date: document.getElementById('dateMain').textContent,
  title: document.getElementById('dossierTitle').textContent,
}));

await page.click('[data-debug-tab="actions"]');
await page.click('[data-debug-action="advance1"]');
await page.waitForTimeout(350);
const advancedDate = await page.textContent('#dateMain');

const externalRequests = requests.filter((url) => !url.startsWith('file:'));
if (errors.length) throw new Error(`Browser errors: ${errors.join('\n')}`);
if (externalRequests.length) throw new Error(`External requests detected: ${externalRequests.join('\n')}`);
if (result.debugApi !== 'object') throw new Error('Debug API was not installed.');
if (result.countryCount !== result.reportedCountryCount)
  throw new Error(
    `Country count mismatch: rendered ${result.countryCount}, reported ${result.reportedCountryCount}`,
  );
if (result.countryCount < 3 * 150) throw new Error(`Suspiciously few country paths: ${result.countryCount}`);
if (advancedDate !== 'April 1804') throw new Error(`Time advance failed: ${advancedDate}`);

console.log(JSON.stringify({ ...result, advancedDate, externalRequests: externalRequests.length }, null, 2));
await browser.close();
