import fs from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';
import { WORLD } from '../src/world-data.js';
import {
  GRID_BROWSER_LIB,
  channelDelta,
  compositeOverGradient,
  decodePng,
  decodePngDataUrl,
  eff,
  gradientParameter,
  landGradientRgb,
  maxChannelDelta,
  mulberry32,
  pixelAt,
  politicalFill,
} from '../scripts/qa/png.mjs';
import { captureErrors } from './helpers.js';

const require = createRequire(import.meta.url);
const { project } = require('../scripts/lib/geo.cjs');

const CONFIG = JSON.parse(
  fs.readFileSync(new URL('../scripts/qa/examples/grid.json', import.meta.url), 'utf8'),
);

const GRID_W = 1500;
const GRID_H = 760;
const TILE_W = Math.round(760 * Math.sqrt(3) * 10) / 10;
const EXPECTED_EXCEPTIONS = [
  'Hesse-Darmstadt',
  'Martinique',
  'Guadeloupe',
  'Ryukyu Kingdom',
  'Kingdom of Tahiti',
  'Tonga',
  'Canary Islands',
  'Île de France (Mauritius)',
  'Île Bourbon (Réunion)',
];
const POLITY_COLOUR_CHECKS = ['United Kingdom', 'Qing Empire', 'Brazil', 'Ashanti Empire', 'Kaarta'];

function rootToBase(rx, ry) {
  if (rx < TILE_W) return [rx, ry];
  return [Math.floor(TILE_W + GRID_W - rx - 0.5), GRID_H - 1 - ry];
}

function isBorder(ids, x, y) {
  const id = ids[y * GRID_W + x];
  if (!id || x < 1 || y < 1 || x > GRID_W - 2 || y > GRID_H - 2) return false;
  return [
    ids[y * GRID_W + x - 1],
    ids[y * GRID_W + x + 1],
    ids[(y - 1) * GRID_W + x],
    ids[(y + 1) * GRID_W + x],
  ].some((value) => value !== 0 && value !== id);
}

function isInterior(ids, landAlpha, x, y) {
  if (x < 1 || y < 1 || x > GRID_W - 2 || y > GRID_H - 2) return false;
  const id = ids[y * GRID_W + x];
  if (!id) return false;
  for (let dy = -1; dy <= 1; dy += 1)
    for (let dx = -1; dx <= 1; dx += 1) {
      const index = (y + dy) * GRID_W + (x + dx);
      if (!landAlpha[index] || ids[index] !== id) return false;
    }
  return true;
}

function seamPairs(landMask, row) {
  const land = (x, y) => landMask[y * GRID_W + x] === 1;
  const pairs = [];
  for (let x = 1; x <= GRID_W - 2; x += 1) {
    if (
      land(x - 1, row) &&
      land(x, row) &&
      land(x + 1, row) &&
      land(GRID_W - 2 - x, row) &&
      land(GRID_W - 1 - x, row) &&
      land(GRID_W - x, row)
    )
      pairs.push(x);
  }
  return pairs;
}

function screenPixel(coordinate, scale) {
  return Math.floor(coordinate * scale + scale / 2);
}

function baseToScreen(x, y, scale) {
  if (x < TILE_W) return [Math.floor(scale * (x + 0.5)), Math.floor(scale * (y + 0.5))];
  return [Math.floor(scale * (TILE_W + GRID_W - x - 0.5)), Math.floor(scale * (GRID_H - y - 0.5))];
}

function decodeOwnerPng(grid) {
  const png = decodePngDataUrl(grid.owners);
  if (png.indices === null) throw new Error('owner PNG is not a palette PNG');
  const ids = new Uint16Array(GRID_W * GRID_H);
  const counts = new Map();
  let land = 0;
  let unowned = 0;
  let owned = 0;
  for (let i = 0; i < png.indices.length; i += 1) {
    const index = png.indices[i];
    if (index === 0) continue;
    land += 1;
    if (index === 1) {
      unowned += 1;
      continue;
    }
    const [r, g] = png.palette[index];
    const id = (r << 8) | g;
    ids[i] = id;
    owned += 1;
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  let border = 0;
  for (let y = 1; y < GRID_H - 1; y += 1)
    for (let x = 1; x < GRID_W - 1; x += 1) if (isBorder(ids, x, y)) border += 1;
  const landAlpha = new Uint8Array(GRID_W * GRID_H);
  for (let i = 0; i < landAlpha.length; i += 1) landAlpha[i] = png.rgba[i * 4 + 3] > 0 ? 1 : 0;
  return { png, ids, counts, land, unowned, owned, border, landAlpha };
}

async function openAtlas(page) {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.addInitScript(GRID_BROWSER_LIB);
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.AtlasDebug?.gridReady), undefined, {
    timeout: 60_000,
  });
  const ready = await page.evaluate(() => Promise.resolve(window.AtlasDebug.gridReady));
  expect(ready).toBe(true);
  await page.evaluate(() => window.AtlasDebug.setMode('political'));
}

async function setupMap(page, scale) {
  const box = await page.evaluate((value) => window.__gridQa.setup(value), scale);
  await page.evaluate(() => window.__gridQa.raf2());
  expect(box.width).toBe(GRID_W * scale);
  expect(box.height).toBe(GRID_H * scale);
  return box;
}

async function mapScreenshot(page, scale) {
  await page.evaluate(() => window.__gridQa.raf2());
  const buffer = await page.screenshot({
    clip: { x: 0, y: 0, width: GRID_W * scale, height: GRID_H * scale },
  });
  return decodePng(buffer);
}

async function hoverAt(page, scale, basePoint) {
  const root = await page.evaluate((point) => window.__gridQa.rootForBase(point[0], point[1]), basePoint);
  expect(root).not.toBeNull();
  await page.mouse.move(scale * root.x, scale * root.y);
  return root;
}

async function classifyChunks(page, points, chunkSize = 300) {
  const results = [];
  for (let offset = 0; offset < points.length; offset += chunkSize) {
    const chunk = points.slice(offset, offset + chunkSize);
    const classified = await page.evaluate((pts) => window.__gridQa.classifyMany(pts), chunk);
    results.push(...classified);
  }
  return results;
}

test('G2 ownership: 29 probes, capitals, 1000 seeded random points, coverage', async ({ page }) => {
  const errors = captureErrors(page);
  await openAtlas(page);
  const grid = await page.evaluate(() => window.AtlasDebug.getGrid());
  expect(grid).not.toBeNull();
  expect(grid.width).toBe(GRID_W);
  expect(grid.height).toBe(GRID_H);
  expect(grid.stats.entities).toBe(204);

  const decoded = decodeOwnerPng(grid);
  const { png, ids, counts } = decoded;
  expect(png.colorType).toBe(3);
  expect(png.bitDepth).toBe(8);
  expect(png.interlace).toBe(0);
  expect(png.chunks).toEqual(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND']);
  expect(png.palette.length).toBe(197);
  expect(png.trns.length).toBe(png.palette.length);
  expect(png.palette[0]).toEqual([0, 0, 0]);
  expect(png.trns[0]).toBe(0);
  expect(png.palette[1]).toEqual([0, 0, 0]);
  expect(png.trns[1]).toBe(255);
  let previous = 0;
  for (let index = 2; index < png.palette.length; index += 1) {
    const [r, g, b] = png.palette[index];
    const id = (r << 8) | g;
    expect(b).toBe(0);
    expect(png.trns[index]).toBe(255);
    expect(id).toBeGreaterThan(previous);
    previous = id;
  }
  expect(png.byteLength).toBeLessThanOrEqual(45 * 1024);

  expect(grid.stats.landPixels).toBe(decoded.land);
  expect(grid.stats.ownedLandPixels).toBe(decoded.owned);
  expect(grid.stats.unownedLandPixels).toBe(decoded.unowned);
  expect(grid.stats.borderPixelsOwned).toBe(decoded.border);
  expect(grid.stats.ownerEntities).toBe(195);
  expect(counts.size).toBe(195);

  const zeroOwned = grid.countries.filter((country, index) => !counts.has(index + 1)).map((c) => c.name);
  expect([...zeroOwned].sort()).toEqual([...EXPECTED_EXCEPTIONS].sort());

  // §4 inline probe table, including the inland Tripoli probe.
  const probePoints = CONFIG.probes.map((probe) => project(probe.lon, probe.lat));
  const probeResults = await page.evaluate((pts) => window.__gridQa.ownerAtMany(pts), probePoints);
  CONFIG.probes.forEach((probe, index) => {
    const result = probeResults[index];
    expect(result, `${probe.name}: no owner`).not.toBeNull();
    expect(result.land, `${probe.name}: not closed land`).toBe(true);
    expect(result.name, `${probe.name}`).toBe(probe.owner);
  });

  // Capitals: 12 direct + the pinned Constantinople/Batavia own-country fallbacks.
  const directPoints = WORLD.capitals.map((capital) => {
    const projected = project(capital.lon, capital.lat);
    return [Math.floor(projected[0]), Math.floor(projected[1])];
  });
  const direct = await page.evaluate((pts) => window.__gridQa.ownerAtMany(pts), directPoints);
  const fallbacks = [];
  WORLD.capitals.forEach((capital, index) => {
    const result = direct[index];
    if (result && result.id > 0 && result.name === capital.country) return;
    fallbacks.push({ capital, point: directPoints[index], direct: result });
  });
  expect(fallbacks.map((entry) => entry.capital.name).sort()).toEqual(['Batavia', 'Constantinople']);

  const directByName = new Map(WORLD.capitals.map((capital, index) => [capital.name, direct[index]]));
  expect(directByName.get('Constantinople')).toBeNull();
  expect(directByName.get('Batavia')).toMatchObject({ id: 0, name: 'Unowned', land: true });

  const candidatePoints = [];
  const candidateMeta = [];
  fallbacks.forEach((entry) => {
    for (let dy = -3; dy <= 3; dy += 1)
      for (let dx = -3; dx <= 3; dx += 1) {
        const distance = Math.hypot(dx, dy);
        if ((!dx && !dy) || distance > 3) continue;
        candidatePoints.push([entry.point[0] + dx, entry.point[1] + dy]);
        candidateMeta.push({ capital: entry.capital, dx, dy, distance });
      }
  });
  const candidates = await page.evaluate((pts) => window.__gridQa.ownerAtMany(pts), candidatePoints);
  const fallbackMatches = new Map();
  fallbacks.forEach((entry) => {
    const matches = [];
    candidateMeta.forEach((meta, index) => {
      if (meta.capital !== entry.capital) return;
      const result = candidates[index];
      if (result && result.id > 0 && result.name === entry.capital.country) matches.push(meta);
    });
    matches.sort((a, b) => a.distance - b.distance || a.dy - b.dy || a.dx - b.dx);
    expect(matches.length, `${entry.capital.name}: no own-country fallback`).toBeGreaterThan(0);
    fallbackMatches.set(entry.capital.name, matches[0]);
  });
  expect(fallbackMatches.get('Constantinople')).toMatchObject({ dx: -1, dy: 0 });
  expect(fallbackMatches.get('Constantinople').distance).toBeCloseTo(1, 12);
  expect(fallbackMatches.get('Batavia')).toMatchObject({ dx: 1, dy: 1 });
  expect(fallbackMatches.get('Batavia').distance).toBeCloseTo(Math.SQRT2, 12);

  expect(
    direct.filter((result, index) => result && result.name === WORLD.capitals[index].country),
  ).toHaveLength(12);

  // §5 G2: 1,000 accepted seeded interior-land points (pinned Mulberry32 draws).
  const random = mulberry32(CONFIG.seed);
  const accepted = [];
  const exclusions = { draws: 0, sea: 0, unowned: 0, mixed: 0 };
  while (accepted.length < CONFIG.randomPoints && exclusions.draws < 200_000) {
    const x = 1 + Math.floor(random() * (GRID_W - 2));
    const y = 1 + Math.floor(random() * (GRID_H - 2));
    exclusions.draws += 1;
    const index = y * GRID_W + x;
    if (!decoded.png.rgba[index * 4 + 3]) {
      exclusions.sea += 1;
      continue;
    }
    const id = ids[index];
    if (!id) {
      exclusions.unowned += 1;
      continue;
    }
    let mixed = false;
    for (let dy = -1; dy <= 1 && !mixed; dy += 1)
      for (let dx = -1; dx <= 1; dx += 1) {
        if (ids[(y + dy) * GRID_W + (x + dx)] !== id) {
          mixed = true;
          break;
        }
      }
    if (mixed) {
      exclusions.mixed += 1;
      continue;
    }
    accepted.push([x, y]);
  }
  expect(accepted, JSON.stringify(exclusions)).toHaveLength(CONFIG.randomPoints);
  const randomOwners = await page.evaluate((pts) => window.__gridQa.ownerAtMany(pts), accepted);
  const randomClassified = await classifyChunks(page, accepted);
  const mismatches = [];
  accepted.forEach((point, index) => {
    const id = ids[point[1] * GRID_W + point[0]];
    const name = grid.countries[id - 1].name;
    if (randomClassified[index].country !== name || !randomOwners[index] || randomOwners[index].name !== name)
      mismatches.push({ point, id, name, svg: randomClassified[index], raster: randomOwners[index] });
  });
  expect(mismatches, JSON.stringify(mismatches.slice(0, 5))).toHaveLength(0);

  // Raw entity-path coverage (no WORLD.land intersection): 332/333, Pitcairn sole exception.
  const coverage = await page.evaluate(() => window.__gridQa.entityCoverage());
  expect(coverage.error).toBeUndefined();
  expect(coverage.entries).toHaveLength(333);
  expect(coverage.entries.filter((entry) => entry.pixels > 0)).toHaveLength(332);
  expect(coverage.entries.filter((entry) => entry.pixels === 0).map((entry) => entry.name)).toEqual([
    'Pitcairn (Bounty community)',
  ]);

  expect(errors).toEqual([]);
});

test('G3 rendering: political colours, five-polity chips, precedence, seam parity, decode hooks', async ({
  page,
}) => {
  const errors = captureErrors(page);
  await openAtlas(page);
  const grid = await page.evaluate(() => window.AtlasDebug.getGrid());
  const decoded = decodeOwnerPng(grid);
  const political = decodePngDataUrl(grid.political);
  expect(political.colorType).toBe(3);
  expect(political.bitDepth).toBe(8);
  expect(political.chunks).toEqual(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND']);
  expect(political.byteLength).toBeLessThanOrEqual(60 * 1024);
  expect(grid.owners.length + grid.political.length).toBeLessThanOrEqual(140 * 1024);
  expect(political.palette.length).toBe(66);
  expect(political.trns.length).toBe(political.palette.length);
  expect(political.trns[0]).toBe(0);
  expect(political.palette[political.palette.length - 1]).toEqual([0x8d, 0x74, 0x3f]);
  expect(political.trns[political.trns.length - 1]).toBe(255);
  const politicalColours = new Set();
  const expectedSourceColours = [];
  grid.countries.forEach((country) => {
    const fill = politicalFill(country, grid.groups);
    politicalColours.add(fill);
    const rgb = hexToRgbLocal(fill);
    if (!expectedSourceColours.some((entry) => entry.join(',') === rgb.join(',')))
      expectedSourceColours.push(rgb);
  });
  expect(politicalColours.size).toBe(64);
  expect(grid.stats.politicalColors).toBe(64);
  expect(expectedSourceColours).toHaveLength(64);
  expect(political.palette.slice(1, -1)).toEqual(expectedSourceColours);
  for (let index = 0; index < expectedSourceColours.length; index += 1)
    expect(political.trns[index + 1]).toBe(230);
  let politicalBorder = 0;
  for (let i = 0; i < political.indices.length; i += 1)
    if (political.indices[i] === political.palette.length - 1) politicalBorder += 1;
  expect(politicalBorder).toBe(decoded.border);

  await page.evaluate(() => window.__gridQa.decode());
  const statsBefore = await page.evaluate(() => window.__gridQa.stats());
  expect(statsBefore.ownerDecodes).toBe(1);
  expect(statsBefore.politicalDecodes).toBe(1);
  expect(statsBefore.recolours).toBe(0);
  expect(statsBefore.firstPaintMs).toBeGreaterThan(0);
  // Quiet-stage benchmark: run before setupMap/hover/screenshots so the five
  // decode timings are not polluted by screenshot-heavy gates.
  const perf = await page.evaluate((runs) => window.__gridQa.decodeRuns(runs), CONFIG.performanceRuns);
  const sorted = [...perf.durations].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];

  const box = await setupMap(page, 1);
  void box;

  // Hover precedence: nation > raster polity, capital > everything, unowned text.
  await page.evaluate(() => window.__gridQa.overlays(false));
  const warsaw = project(
    CONFIG.probes.find((probe) => probe.name === 'Warsaw').lon,
    CONFIG.probes.find((probe) => probe.name === 'Warsaw').lat,
  );
  await hoverAt(page, 1, [Math.floor(warsaw[0]), Math.floor(warsaw[1])]);
  await expect(page.locator('#tooltip')).toBeVisible();
  await expect(page.locator('#tooltip strong')).toHaveText('Prussia');
  const outline = page.locator('#hoverOutline');
  await expect(outline).toHaveCount(1);
  const outlineInfo = await page.evaluate(() => {
    const path = document.getElementById('hoverOutline');
    const tile = path.parentElement;
    const prussia = [...tile.querySelectorAll('.country')].find((p) => p.dataset.name === 'Prussia');
    return {
      matches: path.getAttribute('d') === prussia.getAttribute('d'),
      last: tile.lastElementChild === path,
      pointerEvents: getComputedStyle(path).pointerEvents,
    };
  });
  expect(outlineInfo.matches).toBe(true);
  expect(outlineInfo.last).toBe(true);
  expect(outlineInfo.pointerEvents).toBe('none');

  const nationPoint = await page.evaluate(() => {
    const qa = window.__gridQa;
    const tile = qa.identityTile();
    const path = [...tile.querySelectorAll('.nation')].find((p) => p.dataset.name === 'Comanchería');
    const bounds = path.getBBox();
    for (
      let y = Math.max(0, Math.floor(bounds.y));
      y < Math.min(760, Math.ceil(bounds.y + bounds.height));
      y += 2
    )
      for (
        let x = Math.max(0, Math.floor(bounds.x));
        x < Math.min(1500, Math.ceil(bounds.x + bounds.width));
        x += 2
      ) {
        if (!path.isPointInFill(new DOMPoint(x + 0.5, y + 0.5))) continue;
        const sample = window.AtlasDebug.ownerAt(x, y);
        if (sample && sample.id > 0 && !qa.isBorder(x, y)) return { x, y, owner: sample.name };
      }
    return null;
  });
  expect(nationPoint).not.toBeNull();
  await hoverAt(page, 1, [nationPoint.x, nationPoint.y]);
  await expect(page.locator('#tooltip strong')).toHaveText('Comanchería');

  const capital = page.locator('[data-capital="Ottoman Empire"] .capital-dot').first();
  const capitalBox = await capital.boundingBox();
  expect(capitalBox).not.toBeNull();
  await page.mouse.move(capitalBox.x + capitalBox.width / 2, capitalBox.y + capitalBox.height / 2);
  await expect(page.locator('#tooltip strong')).toHaveText('Constantinople');

  const unowned = await page.evaluate((scale) => window.__gridQa.unownedTarget(scale), 1);
  expect(unowned).not.toBeNull();
  await page.mouse.move(unowned.clientX, unowned.clientY);
  await expect(page.locator('#tooltip')).toContainText('Unowned / no effective polity');

  // Classify samples while .country/.nation are visible: isPointInFill returns
  // false on display:none, so overlays are hidden only for the screenshot.
  const landBox = await page.evaluate(() => window.__gridQa.landBBox());
  const colourRandom = mulberry32(CONFIG.seed);
  const colourPoints = [];
  let colourDraws = 0;
  while (colourPoints.length < CONFIG.colorPoints && colourDraws < 200_000) {
    const candidates = [];
    while (candidates.length < 400 && colourDraws < 200_000) {
      const rx = 1 + Math.floor(colourRandom() * (GRID_W - 2));
      const ry = 1 + Math.floor(colourRandom() * (GRID_H - 2));
      colourDraws += 1;
      const [x, y] = rootToBase(rx, ry);
      if (x < 0 || y < 0 || x >= GRID_W || y >= GRID_H) continue;
      const index = y * GRID_W + x;
      const id = decoded.ids[index];
      if (!isInterior(decoded.ids, decoded.landAlpha, x, y)) continue;
      candidates.push({ rx, ry, x, y, id });
    }
    const classified = await classifyChunks(
      page,
      candidates.map((point) => [point.x, point.y]),
    );
    candidates.forEach((point, index) => {
      if (classified[index].nation) return;
      if (classified[index].country !== grid.countries[point.id - 1].name) return;
      if (colourPoints.length >= CONFIG.colorPoints) return;
      colourPoints.push(point);
    });
  }
  expect(colourPoints).toHaveLength(CONFIG.colorPoints);

  const chips = await page.evaluate(() => window.__gridQa.legendChips());
  expect(chips.length).toBeGreaterThan(5);
  const politySamples = [];
  for (const name of POLITY_COLOUR_CHECKS) {
    const countryIndex = grid.countries.findIndex((country) => country.name === name);
    expect(countryIndex, name).toBeGreaterThanOrEqual(0);
    const id = countryIndex + 1;
    const pixels = [];
    for (let y = 1; y < GRID_H - 1 && pixels.length < 600; y += 1)
      for (let x = 1; x < GRID_W - 1 && pixels.length < 600; x += 1) {
        if (decoded.ids[y * GRID_W + x] === id && isInterior(decoded.ids, decoded.landAlpha, x, y))
          pixels.push([x, y]);
      }
    const classified = await classifyChunks(page, pixels);
    const chosen = pixels
      .map((point, index) => ({ point, classified: classified[index] }))
      .filter((entry) => !entry.classified.nation && entry.classified.country === name)
      .slice(0, 20);
    expect(chosen.length, `${name}: pixels`).toBe(20);
    politySamples.push({ name, countryIndex, chosen });
  }

  // Overlay-hidden colour plate (status/nation/relief/coast/ice/graticule/capital/route/label hidden).
  await page.evaluate(() => window.__gridQa.overlays(true));
  await page.mouse.move(1590, 10);
  const shot = await mapScreenshot(page, 1);

  let colourChecks = 0;
  colourPoints.forEach((point) => {
    const country = grid.countries[point.id - 1];
    const fill = politicalFill(country, grid.groups);
    const background = landGradientRgb(gradientParameter(landBox, point.x, point.y));
    const expected = compositeOverGradient(fill, background);
    const actual = pixelAt(shot, screenPixel(point.rx, 1), screenPixel(point.ry, 1));
    const delta = channelDelta(expected, actual);
    expect(Math.max(...delta), `${country.name} @ ${point.rx},${point.ry} ${delta}`).toBeLessThanOrEqual(6);
    colourChecks += 1;
  });
  expect(colourChecks).toBe(CONFIG.colorPoints);

  // Border share and raw-vs-closed land IoU.
  expect(decoded.border / decoded.owned).toBeLessThanOrEqual(0.04);
  const iou = await page.evaluate(() => window.__gridQa.rawLandIoU());
  expect(iou.iou).toBeGreaterThanOrEqual(0.99);
  expect(iou.closedLand).toBeGreaterThan(iou.rawLand);

  // Five polities vs the nearest applicable legend chip background (eff(fill, 0.9)).
  politySamples.forEach(({ name, countryIndex, chosen }) => {
    const expected = hexToRgbLocal(eff(politicalFill(grid.countries[countryIndex], grid.groups), 0.9));
    let nearest = null;
    chosen.forEach((entry) => {
      const [screenX, screenY] = baseToScreen(entry.point[0], entry.point[1], 1);
      const actual = pixelAt(shot, screenX, screenY);
      expect(maxChannelDelta(expected, actual), `${name} @ ${entry.point}`).toBeLessThanOrEqual(6);
      const chip = chips
        .map((candidate) => ({
          ...candidate,
          distance: maxChannelDelta(expected, candidate.rgb),
        }))
        .sort((a, b) => a.distance - b.distance)[0];
      expect(chip.distance, `${name}: legend chip`).toBeLessThanOrEqual(6);
      nearest = chip;
    });
    expect(nearest).not.toBeNull();
  });

  // 180° y-wrap parity seam pairs: 234 top-row / 82 bottom-row pairs, 1× and 3×.
  // landMask from the decoded owner PNG alpha (>0).
  const landMask = new Uint8Array(GRID_W * GRID_H);
  for (let i = 0; i < landMask.length; i += 1) landMask[i] = decoded.png.rgba[i * 4 + 3] > 0 ? 1 : 0;
  const top = seamPairs(landMask, 0);
  const bottom = seamPairs(landMask, GRID_H - 1);
  expect(top).toHaveLength(234);
  expect(bottom).toHaveLength(82);

  const ownerId = (x, row) => decoded.ids[row * GRID_W + x];
  const topSame = top.filter((x) => ownerId(x, 0) === ownerId(GRID_W - 1 - x, 0));
  const topDifferent = top.filter((x) => ownerId(x, 0) !== ownerId(GRID_W - 1 - x, 0));
  const bottomSame = bottom.filter((x) => ownerId(x, GRID_H - 1) === ownerId(GRID_W - 1 - x, GRID_H - 1));
  const bottomDifferent = bottom.filter(
    (x) => ownerId(x, GRID_H - 1) !== ownerId(GRID_W - 1 - x, GRID_H - 1),
  );
  expect(topSame.length + topDifferent.length).toBe(top.length);
  expect(bottomSame.length + bottomDifferent.length).toBe(bottom.length);

  const stats = [];
  const captureSeamShots = async (scale) => {
    const shots = {};
    for (const mode of ['identity-top', 'parity-top', 'identity-bottom', 'parity-bottom']) {
      await page.evaluate((args) => window.__gridQa.seamView(args[0], args[1]), [mode, scale]);
      shots[mode] = await mapScreenshot(page, scale);
    }
    return shots;
  };
  const compareSeam = (identity, parity, pairs, identityRow, parityRow, scale) => {
    const flat = [];
    pairs.forEach((x) => {
      const left = pixelAt(identity, screenPixel(x, scale), screenPixel(identityRow, scale));
      const right = pixelAt(parity, screenPixel(x, scale), screenPixel(parityRow, scale));
      flat.push(...channelDelta(left, right));
    });
    return {
      mean: flat.reduce((sum, value) => sum + value, 0) / flat.length,
      max: Math.max(...flat),
    };
  };
  const seam1 = await captureSeamShots(1);
  stats.push({
    scale: 1,
    row: 0,
    total: top.length,
    same: topSame.length,
    different: topDifferent.length,
    ...compareSeam(seam1['identity-top'], seam1['parity-top'], topSame, 0, 0, 1),
  });
  stats.push({
    scale: 1,
    row: GRID_H - 1,
    total: bottom.length,
    same: bottomSame.length,
    different: bottomDifferent.length,
    ...compareSeam(seam1['identity-bottom'], seam1['parity-bottom'], bottomSame, GRID_H - 1, 0, 1),
  });
  await page.setViewportSize({ width: GRID_W * 3, height: GRID_H * 3 });
  await setupMap(page, 3);
  const seam3 = await captureSeamShots(3);
  stats.push({
    scale: 3,
    row: 0,
    total: top.length,
    same: topSame.length,
    different: topDifferent.length,
    ...compareSeam(seam3['identity-top'], seam3['parity-top'], topSame, 0, 0, 3),
  });
  stats.push({
    scale: 3,
    row: GRID_H - 1,
    total: bottom.length,
    same: bottomSame.length,
    different: bottomDifferent.length,
    ...compareSeam(seam3['identity-bottom'], seam3['parity-bottom'], bottomSame, GRID_H - 1, 0, 3),
  });
  stats.forEach((entry) => {
    expect(entry.mean, JSON.stringify(entry)).toBeLessThanOrEqual(15);
    expect(entry.max, JSON.stringify(entry)).toBeLessThanOrEqual(25);
  });

  // Pure decode hook + live counters + ownerAt budget + no decode work on pan/zoom.
  expect(median).toBeLessThan(50);
  ['ownerDecodes', 'politicalDecodes', 'recolours'].forEach((key) => {
    expect(perf.after[key]).toBe(perf.before[key]);
  });
  const acceptedPoints = acceptedPointsForPerf(decoded);
  expect(acceptedPoints).toHaveLength(1000);
  // Dev-server sanity bound: strict `<5 ms` is enforced on the built artifact by
  // scripts/qa/grid-built.mjs G4.
  const ownerAtMedianMs = await page.evaluate((points) => {
    window.__gridQa.ownerAtDuration(points); // warm-up
    const spans = [];
    for (let i = 0; i < 5; i += 1) spans.push(window.__gridQa.ownerAtDuration(points));
    spans.sort((a, b) => a - b);
    return spans[2];
  }, acceptedPoints);
  console.log(`ownerAt median ${ownerAtMedianMs.toFixed(2)} ms`);
  expect(ownerAtMedianMs).toBeLessThan(10);
  const countersBefore = await page.evaluate(() => window.__gridQa.stats());
  await page.evaluate(() => window.AtlasDebug.setView({ x: 120, y: 40, w: 900, h: 456 }));
  await page.evaluate(() => window.__gridQa.raf2());
  const countersAfter = await page.evaluate(() => window.__gridQa.stats());
  ['ownerDecodes', 'politicalDecodes', 'recolours'].forEach((key) => {
    expect(countersAfter[key]).toBe(countersBefore[key]);
  });

  expect(errors).toEqual([]);
});

function hexToRgbLocal(hex) {
  return [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));
}

function acceptedPointsForPerf(decoded) {
  const points = [];
  for (let y = 1; y < GRID_H - 1 && points.length < 1000; y += 1)
    for (let x = 1; x < GRID_W - 1 && points.length < 1000; x += 1) {
      const id = decoded.ids[y * GRID_W + x];
      if (id && !isBorder(decoded.ids, x, y)) {
        let mixed = false;
        for (let dy = -1; dy <= 1 && !mixed; dy += 1)
          for (let dx = -1; dx <= 1; dx += 1)
            if (decoded.ids[(y + dy) * GRID_W + (x + dx)] !== id) {
              mixed = true;
              break;
            }
        if (!mixed) points.push([x, y]);
      }
    }
  return points;
}
