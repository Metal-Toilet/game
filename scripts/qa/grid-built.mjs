#!/usr/bin/env node
// Built-artifact QA for spec 011 (G6): opens dist/index.html, awaits the grid
// runtime, independently decodes the palette PNGs/screenshots, re-measures
// G2-G5 and writes JSON/Markdown/screenshots under /tmp/opencode/qa/grid/.
//
//   node scripts/qa/grid-built.mjs scripts/qa/examples/grid.json
//
// Exit codes: 0 pass, 1 gate failure, 2 config/runtime error.

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import {
  GRID_BROWSER_LIB,
  channelDelta,
  compositeOverGradient,
  decodePng,
  decodePngDataUrl,
  eff,
  gradientParameter,
  landGradientRgb,
  mulberry32,
  pixelAt,
  politicalFill,
} from './png.mjs';

const require = createRequire(import.meta.url);
const { project } = require('../lib/geo.cjs');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const DIST_INDEX = path.join(ROOT, 'dist', 'index.html');
const OUT_DIR = '/tmp/opencode/qa/grid';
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
const MODES = [
  'political',
  'formations',
  'production',
  'classes',
  'institutions',
  'contradictions',
  'empire',
  'infrastructure',
];

class ConfigError extends Error {}
class RuntimeError extends Error {}

const round = (value, digits = 3) => Number(Number(value).toFixed(digits));

function parseArgs(argv) {
  const configPath = argv[0];
  if (!configPath) throw new ConfigError('usage: node scripts/qa/grid-built.mjs <config.json>');
  if (argv.length > 1) throw new ConfigError(`unexpected argument: ${argv[1]}`);
  return path.resolve(configPath);
}

function validateConfig(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw))
    throw new ConfigError('config must be a JSON object');
  if (raw.seed !== 1804) throw new ConfigError('seed must be 1804');
  if (raw.prng !== 'mulberry32') throw new ConfigError('prng must be mulberry32');
  if (raw.randomPoints !== 1000) throw new ConfigError('randomPoints must be 1000');
  if (raw.colorPoints !== 200) throw new ConfigError('colorPoints must be 200');
  if (raw.performanceRuns !== 5) throw new ConfigError('performanceRuns must be 5');
  if (!Array.isArray(raw.probes) || raw.probes.length !== 29)
    throw new ConfigError('probes must contain exactly 29 entries');
  raw.probes.forEach((probe, index) => {
    if (!probe || typeof probe.name !== 'string' || typeof probe.owner !== 'string')
      throw new ConfigError(`probes[${index}] needs name/owner strings`);
    if (!Number.isFinite(probe.lon) || !Number.isFinite(probe.lat))
      throw new ConfigError(`probes[${index}] needs finite lon/lat`);
  });
  const shotNames = ['political-default', 'nation-hover', 'unowned-hover', 'europe-3x'];
  if (
    !Array.isArray(raw.screenshots) ||
    raw.screenshots.length !== shotNames.length ||
    raw.screenshots.some((name, index) => name !== shotNames[index])
  )
    throw new ConfigError(`screenshots must be ${shotNames.join(', ')}`);
  return raw;
}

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

function hexToRgb(hex) {
  return [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));
}

function decodeOwnerPng(grid) {
  const png = decodePngDataUrl(grid.owners);
  if (png.indices === null) throw new RuntimeError('owner PNG is not a palette PNG');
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

async function waitForGrid(page, timeout = 60_000) {
  await page.goto(pathToFileURL(DIST_INDEX).href, { waitUntil: 'load', timeout });
  await page.waitForFunction(() => Boolean(window.AtlasDebug?.gridReady), undefined, {
    timeout,
  });
  return page.evaluate(() => Promise.resolve(window.AtlasDebug.gridReady));
}

async function setupMap(page, scale) {
  const box = await page.evaluate((value) => window.__gridQa.setup(value), scale);
  await page.evaluate(() => window.__gridQa.raf2());
  if (box.width !== GRID_W * scale || box.height !== GRID_H * scale)
    throw new RuntimeError(
      `map box ${box.width}x${box.height}, expected ${GRID_W * scale}x${GRID_H * scale}`,
    );
  return box;
}

async function mapShot(page, scale) {
  await page.evaluate(() => window.__gridQa.raf2());
  const buffer = await page.screenshot({
    clip: { x: 0, y: 0, width: GRID_W * scale, height: GRID_H * scale },
  });
  return decodePng(buffer);
}

async function classifyChunks(page, points, chunkSize = 300) {
  const results = [];
  for (let offset = 0; offset < points.length; offset += chunkSize) {
    const chunk = points.slice(offset, offset + chunkSize);
    results.push(...(await page.evaluate((pts) => window.__gridQa.classifyMany(pts), chunk)));
  }
  return results;
}

async function hoverAt(page, scale, point) {
  const root = await page.evaluate((value) => window.__gridQa.rootForBase(value[0], value[1]), point);
  if (!root) return null;
  await page.mouse.move(scale * root.x, scale * root.y);
  return root;
}

async function capitalList(page) {
  return page.evaluate(() => {
    const byCountry = new Map();
    document.querySelectorAll('.capital').forEach((group) => {
      if (byCountry.has(group.dataset.capital)) return;
      const dot = group.querySelector('.capital-dot');
      if (!dot) return;
      byCountry.set(group.dataset.capital, {
        country: group.dataset.capital,
        name: group.dataset.name,
        x: Number(dot.getAttribute('cx')),
        y: Number(dot.getAttribute('cy')),
      });
    });
    return [...byCountry.values()];
  });
}

function makeGate(id, name, pass, detail, metrics = {}) {
  return { id, name, pass: Boolean(pass), detail, metrics };
}

function writeMarkdown(result) {
  const lines = [];
  lines.push(`# Grid built-artifact QA ${result.startedAt}`);
  lines.push('');
  lines.push(`- Status: **${result.status}** (exit ${result.exitCode})`);
  lines.push(`- Artifact: \`${result.artifact}\``);
  lines.push(`- Config: \`${result.configPath}\``);
  lines.push(`- Duration: ${result.durationMs} ms`);
  lines.push('');
  lines.push('## Gates');
  lines.push('');
  lines.push('| Gate | Name | Pass | Detail |');
  lines.push('| --- | --- | --- | --- |');
  result.gates.forEach((gate) =>
    lines.push(`| ${gate.id} | ${gate.name} | ${gate.pass ? 'yes' : 'NO'} | ${gate.detail} |`),
  );
  lines.push('');
  lines.push('## Screenshots');
  lines.push('');
  result.screenshots.forEach((shot) => lines.push(`- ${shot.name}: \`${shot.file}\``));
  lines.push('');
  lines.push('## Page errors');
  lines.push('');
  if (!result.pageErrors.length) lines.push('_none_');
  else result.pageErrors.forEach((error) => lines.push(`- [${error.phase}] ${error.message}`));
  lines.push('');
  return `${lines.join('\n')}\n`;
}

async function main() {
  const started = Date.now();
  const startedAt = new Date().toISOString();
  const configPath = parseArgs(process.argv.slice(2));
  const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const config = validateConfig(raw);
  if (!fs.existsSync(DIST_INDEX)) throw new RuntimeError(`missing dist artifact: ${DIST_INDEX}`);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const name of config.screenshots) fs.rmSync(path.join(OUT_DIR, `${name}.png`), { force: true });

  const gateList = [];
  const screenshots = [];
  const pageErrors = [];
  const errors = { phase: 'setup' };
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  page.on('pageerror', (error) =>
    pageErrors.push({ phase: errors.phase, type: 'pageerror', message: error.message }),
  );
  page.on('console', (message) => {
    if (message.type() === 'error')
      pageErrors.push({ phase: errors.phase, type: 'console', message: message.text() });
  });
  await page.addInitScript(GRID_BROWSER_LIB);

  try {
    errors.phase = 'boot';
    const ready = await waitForGrid(page);
    if (ready !== true) throw new RuntimeError('AtlasDebug.gridReady did not resolve true');
    await page.evaluate(() => window.AtlasDebug.setMode('political'));
    const grid = await page.evaluate(() => window.AtlasDebug.getGrid());
    if (!grid) throw new RuntimeError('AtlasDebug.getGrid() is null');
    const decoded = decodeOwnerPng(grid);
    const political = decodePngDataUrl(grid.political);
    const countryNames = grid.countries.map((country) => country.name);
    const idOf = (name) => countryNames.indexOf(name) + 1;
    const ownerAt = (points) => page.evaluate((pts) => window.__gridQa.ownerAtMany(pts), points);

    // ------------------------------------------------------------- G4
    errors.phase = 'G4';
    await page.evaluate(() => window.__gridQa.decode());
    const statsBefore = await page.evaluate(() => window.__gridQa.stats());
    const perf = await page.evaluate((runs) => window.__gridQa.decodeRuns(runs), config.performanceRuns);
    const sorted = [...perf.durations].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const perfPoints = [];
    for (let y = 1; y < GRID_H - 1 && perfPoints.length < 1000; y += 1)
      for (let x = 1; x < GRID_W - 1 && perfPoints.length < 1000; x += 1) {
        const id = decoded.ids[y * GRID_W + x];
        if (!id || isBorder(decoded.ids, x, y)) continue;
        let mixed = false;
        for (let dy = -1; dy <= 1 && !mixed; dy += 1)
          for (let dx = -1; dx <= 1; dx += 1)
            if (decoded.ids[(y + dy) * GRID_W + (x + dx)] !== id) {
              mixed = true;
              break;
            }
        if (!mixed) perfPoints.push([x, y]);
      }
    const ownerAtMs = await page.evaluate((points) => window.__gridQa.ownerAtDuration(points), perfPoints);
    const countersBefore = await page.evaluate(() => window.__gridQa.stats());
    await page.evaluate(() => window.AtlasDebug.setView({ x: 120, y: 40, w: 900, h: 456 }));
    await page.evaluate(() => window.__gridQa.raf2());
    const countersAfter = await page.evaluate(() => window.__gridQa.stats());
    const countersStable = ['ownerDecodes', 'politicalDecodes', 'recolours'].every(
      (key) => countersAfter[key] === countersBefore[key],
    );
    const decodePurity = ['ownerDecodes', 'politicalDecodes', 'recolours'].every(
      (key) => perf.after[key] === perf.before[key],
    );
    const g4Pass =
      median < 50 &&
      statsBefore.ownerDecodes === 1 &&
      statsBefore.politicalDecodes === 1 &&
      statsBefore.recolours === 0 &&
      statsBefore.firstPaintMs > 0 &&
      decodePurity &&
      perfPoints.length === 1000 &&
      ownerAtMs < 5 &&
      countersStable;
    gateList.push(
      makeGate(
        'G4',
        'performance',
        g4Pass,
        `decode median ${round(median, 2)} ms, first paint ${round(statsBefore.firstPaintMs, 2)} ms, ` +
          `ownerAt×1000 ${round(ownerAtMs, 2)} ms, counters ${statsBefore.ownerDecodes}/${statsBefore.politicalDecodes}/${statsBefore.recolours}, stable ${countersStable}`,
        {
          decodeMedianMs: round(median, 2),
          decodeRuns: perf.durations.map((value) => round(value, 2)),
          firstPaintMs: round(statsBefore.firstPaintMs, 2),
          ownerAt1000Ms: round(ownerAtMs, 2),
          ownerDecodes: statsBefore.ownerDecodes,
          politicalDecodes: statsBefore.politicalDecodes,
          recolours: statsBefore.recolours,
          decodePurity,
          countersStable,
        },
      ),
    );

    // ------------------------------------------------------------- G2
    errors.phase = 'G2';
    const g2Metrics = { probes: 0, capitals: 0, direct: 0, fallbacks: [], random: 0, entityCoverage: 0 };
    const g2Pass = [];
    const g2Detail = [];

    const probePoints = config.probes.map((probe) => project(probe.lon, probe.lat));
    const probeResults = await ownerAt(probePoints);
    const failedProbes = [];
    config.probes.forEach((probe, index) => {
      const result = probeResults[index];
      if (!result || !result.land || result.name !== probe.owner) failedProbes.push({ probe, result });
      else g2Metrics.probes += 1;
    });
    g2Pass.push(failedProbes.length === 0);
    g2Detail.push(`probes ${g2Metrics.probes}/29`);

    const capitals = await capitalList(page);
    const directPoints = capitals.map((capital) => [Math.floor(capital.x), Math.floor(capital.y)]);
    const direct = await ownerAt(directPoints);
    const fallbacks = [];
    capitals.forEach((capital, index) => {
      const result = direct[index];
      if (result && result.id > 0 && result.name === capital.country) return;
      fallbacks.push({ capital, point: directPoints[index], direct: result });
    });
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
    const candidates = candidatePoints.length ? await ownerAt(candidatePoints) : [];
    const fallbackMatches = new Map();
    fallbacks.forEach((entry) => {
      const matches = [];
      candidateMeta.forEach((meta, index) => {
        if (meta.capital !== entry.capital) return;
        const result = candidates[index];
        if (result && result.id > 0 && result.name === entry.capital.country) matches.push(meta);
      });
      matches.sort((a, b) => a.distance - b.distance || a.dy - b.dy || a.dx - b.dx);
      if (matches.length) fallbackMatches.set(entry.capital.name, matches[0]);
    });
    const directCount = capitals.filter(
      (capital, index) => direct[index] && direct[index].name === capital.country,
    ).length;
    const constantinople = fallbackMatches.get('Constantinople');
    const batavia = fallbackMatches.get('Batavia');
    const capitalPass =
      capitals.length === 14 &&
      directCount === 12 &&
      fallbacks.length === 2 &&
      constantinople &&
      constantinople.dx === -1 &&
      constantinople.dy === 0 &&
      batavia &&
      batavia.dx === 1 &&
      batavia.dy === 1 &&
      direct[capitals.findIndex((c) => c.name === 'Constantinople')] === null &&
      direct[capitals.findIndex((c) => c.name === 'Batavia')]?.id === 0;
    g2Metrics.capitals = capitals.length;
    g2Metrics.direct = directCount;
    g2Metrics.fallbacks = [...fallbackMatches.entries()].map(([name, meta]) => ({
      name,
      ...meta,
      capital: undefined,
    }));
    g2Pass.push(Boolean(capitalPass));
    g2Detail.push(`capitals ${directCount} direct + ${fallbacks.length} fallback`);

    const random = mulberry32(config.seed);
    const accepted = [];
    const exclusions = { draws: 0, sea: 0, unowned: 0, mixed: 0 };
    while (accepted.length < config.randomPoints && exclusions.draws < 200_000) {
      const x = 1 + Math.floor(random() * (GRID_W - 2));
      const y = 1 + Math.floor(random() * (GRID_H - 2));
      exclusions.draws += 1;
      const index = y * GRID_W + x;
      if (!decoded.png.rgba[index * 4 + 3]) {
        exclusions.sea += 1;
        continue;
      }
      const id = decoded.ids[index];
      if (!id) {
        exclusions.unowned += 1;
        continue;
      }
      let mixed = false;
      for (let dy = -1; dy <= 1 && !mixed; dy += 1)
        for (let dx = -1; dx <= 1; dx += 1)
          if (decoded.ids[(y + dy) * GRID_W + (x + dx)] !== id) {
            mixed = true;
            break;
          }
      if (mixed) {
        exclusions.mixed += 1;
        continue;
      }
      accepted.push([x, y]);
    }
    const randomOwners = await ownerAt(accepted);
    const randomClassified = await classifyChunks(page, accepted);
    const mismatches = [];
    accepted.forEach((point, index) => {
      const id = decoded.ids[point[1] * GRID_W + point[0]];
      const name = countryNames[id - 1];
      if (
        randomClassified[index].country !== name ||
        !randomOwners[index] ||
        randomOwners[index].name !== name
      )
        mismatches.push({ point, name, svg: randomClassified[index], raster: randomOwners[index] });
    });
    g2Metrics.random = accepted.length;
    g2Metrics.randomExclusions = exclusions;
    g2Metrics.randomMismatches = mismatches.length;
    g2Pass.push(accepted.length === config.randomPoints && mismatches.length === 0);
    g2Detail.push(`random ${accepted.length}/${config.randomPoints}, mismatches ${mismatches.length}`);

    const coverage = await page.evaluate(() => window.__gridQa.entityCoverage());
    if (coverage.error) throw new RuntimeError(coverage.error);
    const uncovered = coverage.entries.filter((entry) => entry.pixels === 0);
    g2Metrics.entityCoverage = coverage.entries.filter((entry) => entry.pixels > 0).length;
    g2Metrics.uncovered = uncovered.map((entry) => entry.name);
    g2Pass.push(
      coverage.entries.length === 333 &&
        g2Metrics.entityCoverage === 332 &&
        uncovered.length === 1 &&
        uncovered[0].name === 'Pitcairn (Bounty community)',
    );
    g2Detail.push(`entity coverage ${g2Metrics.entityCoverage}/333`);

    const zeroOwned = grid.countries
      .filter((country, index) => !decoded.counts.has(index + 1))
      .map((c) => c.name);
    let paletteAscending = true;
    let previousOwner = 0;
    for (let index = 2; index < decoded.png.palette.length; index += 1) {
      const [r, g, b] = decoded.png.palette[index];
      const id = (r << 8) | g;
      if (b !== 0 || id <= previousOwner || decoded.png.trns[index] !== 255) paletteAscending = false;
      previousOwner = id;
    }
    const ownerStatsPass =
      decoded.png.colorType === 3 &&
      decoded.png.bitDepth === 8 &&
      decoded.png.chunks.join(',') === 'IHDR,PLTE,tRNS,IDAT,IEND' &&
      decoded.png.palette.length === 197 &&
      decoded.png.trns.length === 197 &&
      paletteAscending &&
      decoded.png.palette[0].join(',') === '0,0,0' &&
      decoded.png.trns[0] === 0 &&
      decoded.png.palette[1].join(',') === '0,0,0' &&
      decoded.png.trns[1] === 255 &&
      decoded.png.byteLength <= 45 * 1024 &&
      decoded.counts.size === 195 &&
      zeroOwned.length === 9 &&
      [...zeroOwned].sort().join('|') === [...EXPECTED_EXCEPTIONS].sort().join('|') &&
      grid.stats.entities === 204 &&
      grid.stats.ownerEntities === 195 &&
      grid.stats.landPixels === decoded.land &&
      grid.stats.ownedLandPixels === decoded.owned &&
      grid.stats.unownedLandPixels === decoded.unowned &&
      grid.stats.borderPixelsOwned === decoded.border;
    g2Metrics.zeroOwned = zeroOwned;
    g2Metrics.png = {
      ownerBytes: decoded.png.byteLength,
      politicalBytes: political.byteLength,
      land: decoded.land,
      owned: decoded.owned,
      unowned: decoded.unowned,
      border: decoded.border,
    };
    g2Pass.push(ownerStatsPass);
    g2Detail.push(`owner PNG ${decoded.png.byteLength} B, ${decoded.counts.size} owned polities`);

    gateList.push(makeGate('G2', 'ownership', g2Pass.every(Boolean), g2Detail.join('; '), g2Metrics));

    // ------------------------------------------------------------- G3
    errors.phase = 'G3';
    const expectedSource = [];
    const seen = new Set();
    grid.countries.forEach((country) => {
      const rgb = hexToRgb(politicalFill(country, grid.groups));
      const key = rgb.join(',');
      if (seen.has(key)) return;
      seen.add(key);
      expectedSource.push(rgb);
    });
    let politicalBorder = 0;
    for (let i = 0; i < political.indices.length; i += 1)
      if (political.indices[i] === political.palette.length - 1) politicalBorder += 1;
    const politicalPass =
      political.colorType === 3 &&
      political.bitDepth === 8 &&
      political.chunks.join(',') === 'IHDR,PLTE,tRNS,IDAT,IEND' &&
      political.palette.length === 66 &&
      political.trns.length === 66 &&
      political.trns[0] === 0 &&
      political.palette[political.palette.length - 1].join(',') === '141,116,63' &&
      political.trns[political.trns.length - 1] === 255 &&
      expectedSource.length === 64 &&
      political.palette
        .slice(1, -1)
        .every((rgb, index) => rgb.join(',') === expectedSource[index].join(',')) &&
      politicalBorder === decoded.border &&
      grid.stats.politicalColors === 64 &&
      political.byteLength <= 60 * 1024 &&
      grid.owners.length + grid.political.length <= 140 * 1024;
    const g3Metrics = {
      politicalBytes: political.byteLength,
      palette: political.palette.length,
      politicalBorder,
      borderShare: round(decoded.border / decoded.owned, 4),
      colourPoints: 0,
      colourMaxDelta: 0,
      polityMaxDelta: 0,
      polityChipMaxDelta: 0,
      iou: 0,
      rawLand: 0,
      closedLand: 0,
    };

    await setupMap(page, 1);
    const landBox = await page.evaluate(() => window.__gridQa.landBBox());
    const colourRandom = mulberry32(config.seed);
    const colourPoints = [];
    let colourDraws = 0;
    while (colourPoints.length < config.colorPoints && colourDraws < 200_000) {
      const candidates = [];
      while (candidates.length < 400 && colourDraws < 200_000) {
        const rx = 1 + Math.floor(colourRandom() * (GRID_W - 2));
        const ry = 1 + Math.floor(colourRandom() * (GRID_H - 2));
        colourDraws += 1;
        const [x, y] = rootToBase(rx, ry);
        if (x < 0 || y < 0 || x >= GRID_W || y >= GRID_H) continue;
        const id = decoded.ids[y * GRID_W + x];
        if (!isInterior(decoded.ids, decoded.landAlpha, x, y)) continue;
        candidates.push({ rx, ry, x, y, id });
      }
      const classified = await classifyChunks(
        page,
        candidates.map((point) => [point.x, point.y]),
      );
      candidates.forEach((point, index) => {
        if (classified[index].nation) return;
        if (classified[index].country !== countryNames[point.id - 1]) return;
        if (colourPoints.length >= config.colorPoints) return;
        colourPoints.push(point);
      });
    }

    const chips = await page.evaluate(() => window.__gridQa.legendChips());
    const politySamples = [];
    for (const name of POLITY_COLOUR_CHECKS) {
      const index = countryNames.indexOf(name);
      if (index < 0) throw new RuntimeError(`missing polity ${name}`);
      const expected = hexToRgb(eff(politicalFill(grid.countries[index], grid.groups), 0.9));
      const pixels = [];
      for (let y = 1; y < GRID_H - 1 && pixels.length < 600; y += 1)
        for (let x = 1; x < GRID_W - 1 && pixels.length < 600; x += 1) {
          if (decoded.ids[y * GRID_W + x] === index + 1 && isInterior(decoded.ids, decoded.landAlpha, x, y))
            pixels.push([x, y]);
        }
      const classified = await classifyChunks(page, pixels);
      const chosen = pixels
        .map((point, i) => ({ point, classified: classified[i] }))
        .filter((entry) => !entry.classified.nation && entry.classified.country === name)
        .slice(0, 20);
      if (chosen.length < 20) throw new RuntimeError(`${name}: only ${chosen.length} colour pixels`);
      politySamples.push({ name, expected, chosen });
    }

    // Classifications complete: hide overlays only for the analytical screenshot.
    await page.evaluate(() => window.__gridQa.overlays(true));
    await page.mouse.move(1590, 10);
    const shot1 = await mapShot(page, 1);

    let colourMaxDelta = 0;
    colourPoints.forEach((point) => {
      const country = grid.countries[point.id - 1];
      const background = landGradientRgb(gradientParameter(landBox, point.x, point.y));
      const expected = compositeOverGradient(politicalFill(country, grid.groups), background);
      const actual = pixelAt(shot1, screenPixel(point.rx, 1), screenPixel(point.ry, 1));
      colourMaxDelta = Math.max(colourMaxDelta, Math.max(...channelDelta(expected, actual)));
    });
    g3Metrics.colourPoints = colourPoints.length;
    g3Metrics.colourMaxDelta = colourMaxDelta;

    const iou = await page.evaluate(() => window.__gridQa.rawLandIoU());
    g3Metrics.iou = round(iou.iou, 6);
    g3Metrics.rawLand = iou.rawLand;
    g3Metrics.closedLand = iou.closedLand;

    let polityMaxDelta = 0;
    let polityChipMaxDelta = 0;
    const polityDetail = [];
    for (const { name, expected, chosen } of politySamples) {
      const deltas = [];
      const chipDeltas = [];
      chosen.forEach((entry) => {
        const [screenX, screenY] = baseToScreen(entry.point[0], entry.point[1], 1);
        const actual = pixelAt(shot1, screenX, screenY);
        deltas.push(Math.max(...channelDelta(expected, actual)));
        const nearest = chips
          .map((chip) => Math.max(...channelDelta(expected, chip.rgb)))
          .sort((a, b) => a - b)[0];
        chipDeltas.push(nearest);
      });
      polityMaxDelta = Math.max(polityMaxDelta, ...deltas);
      polityChipMaxDelta = Math.max(polityChipMaxDelta, ...chipDeltas);
      polityDetail.push(`${name} ${Math.max(...deltas)}/${Math.max(...chipDeltas)}`);
    }
    g3Metrics.polityMaxDelta = polityMaxDelta;
    g3Metrics.polityChipMaxDelta = polityChipMaxDelta;
    const g3Pass =
      politicalPass &&
      decoded.border / decoded.owned <= 0.04 &&
      iou.iou >= 0.99 &&
      colourPoints.length === config.colorPoints &&
      colourMaxDelta <= 6 &&
      polityMaxDelta <= 6 &&
      polityChipMaxDelta <= 6;
    gateList.push(
      makeGate(
        'G3',
        'rendering',
        g3Pass,
        `palette ${political.palette.length}, border ${(decoded.border / decoded.owned).toFixed(2)}%, ` +
          `colour max Δ${colourMaxDelta}, polity Δ${polityMaxDelta}, chip Δ${polityChipMaxDelta}, IoU ${g3Metrics.iou} ` +
          `(${polityDetail.join('; ')})`,
        g3Metrics,
      ),
    );

    // ------------------------------------------------------------- G5
    errors.phase = 'G5';
    await page.setViewportSize({ width: 1600, height: 900 });
    await setupMap(page, 1);
    await page.evaluate(() => window.__gridQa.overlays(false));

    const g5Metrics = { modes: 0, capitals: 0 };
    const g5Pass = [];
    const g5Detail = [];

    for (const mode of MODES) {
      await page.evaluate((value) => window.AtlasDebug.setMode(value), mode);
      const active = await page.evaluate(() => window.AtlasDebug.getState().mode);
      if (active === mode) g5Metrics.modes += 1;
    }
    g5Pass.push(g5Metrics.modes === 8);
    g5Detail.push(`modes ${g5Metrics.modes}/8`);
    await page.evaluate(() => window.AtlasDebug.setMode('political'));

    g5Metrics.capitals = (await capitalList(page)).length;
    g5Pass.push(g5Metrics.capitals === 14);
    g5Detail.push(`capitals ${g5Metrics.capitals}/14`);

    const warsaw = config.probes.find((probe) => probe.name === 'Warsaw');
    const warsawPoint = project(warsaw.lon, warsaw.lat);
    await hoverAt(page, 1, [Math.floor(warsawPoint[0]), Math.floor(warsawPoint[1])]);
    const polityTip = await page.evaluate(() => {
      const tooltip = document.getElementById('tooltip');
      return {
        text: tooltip.querySelector('strong')?.textContent || '',
        visible: getComputedStyle(tooltip).display !== 'none',
      };
    });
    const polityTooltip = polityTip.text;
    const outlineInfo = await page.evaluate(() => {
      const path = document.getElementById('hoverOutline');
      if (!path) return null;
      const tile = path.parentElement;
      const prussia = [...tile.querySelectorAll('.country')].find((p) => p.dataset.name === 'Prussia');
      return {
        matches: prussia ? path.getAttribute('d') === prussia.getAttribute('d') : false,
        last: tile.lastElementChild === path,
        pointerEvents: getComputedStyle(path).pointerEvents,
      };
    });
    g5Pass.push(
      polityTooltip === 'Prussia' &&
        polityTip.visible &&
        Boolean(outlineInfo) &&
        outlineInfo.matches &&
        outlineInfo.last &&
        outlineInfo.pointerEvents === 'none',
    );
    g5Detail.push(`polity tooltip ${polityTooltip}, outline ${Boolean(outlineInfo)}`);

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
    let nationTip = { text: '', visible: false };
    if (nationPoint) {
      await hoverAt(page, 1, [nationPoint.x, nationPoint.y]);
      nationTip = await page.evaluate(() => {
        const tooltip = document.getElementById('tooltip');
        return {
          text: tooltip.querySelector('strong')?.textContent || '',
          visible: getComputedStyle(tooltip).display !== 'none',
        };
      });
    }
    const nationTooltip = nationTip.text;
    g5Pass.push(nationTooltip === 'Comanchería' && nationTip.visible);
    g5Detail.push(`nation tooltip ${nationTooltip || '(none)'}`);

    const capitalDot = page.locator('[data-capital="Ottoman Empire"] .capital-dot').first();
    const capitalBox = await capitalDot.boundingBox();
    if (capitalBox)
      await page.mouse.move(capitalBox.x + capitalBox.width / 2, capitalBox.y + capitalBox.height / 2);
    const capitalTip = await page.evaluate(() => {
      const tooltip = document.getElementById('tooltip');
      return {
        text: tooltip.querySelector('strong')?.textContent || '',
        visible: getComputedStyle(tooltip).display !== 'none',
      };
    });
    const capitalTooltip = capitalTip.text;
    g5Pass.push(capitalTooltip === 'Constantinople' && capitalTip.visible);
    g5Detail.push(`capital tooltip ${capitalTooltip}`);

    const unownedTarget = await page.evaluate((scale) => window.__gridQa.unownedTarget(scale), 1);
    if (!unownedTarget) throw new RuntimeError('no closed-land unowned .ownership target found');
    await page.mouse.move(unownedTarget.clientX, unownedTarget.clientY);
    const unownedTip = await page.evaluate(() => {
      const tooltip = document.getElementById('tooltip');
      return {
        text: tooltip.innerText || '',
        visible: getComputedStyle(tooltip).display !== 'none',
      };
    });
    const unownedText = unownedTip.text;
    g5Pass.push(unownedTip.visible && unownedText.includes('Unowned / no effective polity'));
    g5Detail.push(`unowned tooltip ${unownedText.replace(/\s+/g, ' ').slice(0, 40)}`);

    // Raster-polity click selects the owner; unowned click does not.
    const prussiaPoint = [Math.floor(warsawPoint[0]), Math.floor(warsawPoint[1])];
    const prussiaRoot = await page.evaluate(
      (point) => window.__gridQa.rootForBase(point[0], point[1]),
      prussiaPoint,
    );
    await page.evaluate(() => window.AtlasDebug.selectNation('United Kingdom'));
    await page.mouse.click(prussiaRoot.x, prussiaRoot.y);
    const selectedAfterClick = await page.evaluate(() => window.AtlasDebug.getState().selected);
    await page.mouse.click(unownedTarget.clientX, unownedTarget.clientY);
    const selectedAfterUnowned = await page.evaluate(() => window.AtlasDebug.getState().selected);
    await page.mouse.move(1590, 10);
    g5Pass.push(selectedAfterClick === 'Prussia' && selectedAfterUnowned === 'Prussia');
    g5Detail.push(`click ${selectedAfterClick}, unowned keeps ${selectedAfterUnowned}`);

    // Selection keeps the polity colour (owner raster unchanged).
    await page.evaluate(() => window.__gridQa.overlays(true));
    const selectionShot = await mapShot(page, 1);
    const prussiaIndex = countryNames.indexOf('Prussia');
    const selectionExpected = hexToRgb(eff(politicalFill(grid.countries[prussiaIndex], grid.groups), 0.9));
    const [selectionX, selectionY] = baseToScreen(prussiaPoint[0], prussiaPoint[1], 1);
    const selectionActual = pixelAt(selectionShot, selectionX, selectionY);
    const selectionDelta = Math.max(...channelDelta(selectionExpected, selectionActual));
    g5Pass.push(selectionDelta <= 6);
    g5Detail.push(`selection Δ${selectionDelta}`);

    // Relief hidden-vs-shown on >8% of closed-land pixels.
    await page.evaluate(() => window.__gridQa.overlays(true));
    const hiddenShot = await mapShot(page, 1);
    await page.evaluate(() => {
      document.getElementById('__gridQaOverlays')?.remove();
      let style = document.getElementById('__gridQaRelief');
      if (!style) {
        style = document.createElement('style');
        style.id = '__gridQaRelief';
        document.head.appendChild(style);
      }
      style.textContent =
        '.status-overlay,.nation,.coast,.ice,.graticule,.capital,.trade-route,.ocean-label,.continent-label,.country,#hoverOutline{display:none!important}';
    });
    const reliefShot = await mapShot(page, 1);
    await page.evaluate(() => document.getElementById('__gridQaRelief')?.remove());
    let changed = 0;
    let closed = 0;
    for (let index = 0; index < decoded.landAlpha.length; index += 1) {
      if (!decoded.landAlpha[index]) continue;
      closed += 1;
      const x = index % GRID_W;
      const y = Math.floor(index / GRID_W);
      const [screenX, screenY] = baseToScreen(x, y, 1);
      const hidden = pixelAt(hiddenShot, screenX, screenY).slice(0, 3);
      const shown = pixelAt(reliefShot, screenX, screenY).slice(0, 3);
      if (channelDelta(hidden, shown).some((value) => value > 0)) changed += 1;
    }
    const reliefShare = closed ? changed / closed : 0;
    g5Pass.push(reliefShare > 0.08);
    g5Detail.push(`relief Δ on ${(reliefShare * 100).toFixed(1)}% of closed land`);

    // Legend collapse/expand.
    await page.evaluate(() => document.getElementById('legendToggle').click());
    const legendCollapsed = await page.evaluate(() =>
      document.getElementById('mapLegend').classList.contains('collapsed'),
    );
    await page.evaluate(() => document.getElementById('legendToggle').click());
    const legendExpanded = await page.evaluate(
      () => !document.getElementById('mapLegend').classList.contains('collapsed'),
    );
    g5Pass.push(legendCollapsed && legendExpanded);
    g5Detail.push(`legend ${legendCollapsed && legendExpanded}`);

    // Split / focus / base tab.
    await page.evaluate(() => window.AtlasDebug.openScreen('state'));
    const splitOpen = await page.evaluate(() => ({
      open: document.getElementById('workspace').classList.contains('workbench-open'),
      split: document.getElementById('workspace').classList.contains('split'),
    }));
    await page.evaluate(() => document.getElementById('splitToggle')?.click());
    const focusOpen = await page.evaluate(() =>
      document.getElementById('workspace').classList.contains('focus'),
    );
    await page.evaluate(() => document.querySelector('.tab[data-tab="base"]')?.click());
    const baseTab = await page.evaluate(() => window.AtlasDebug.getState().tab);
    await page.evaluate(() => window.AtlasDebug.openScreen('atlas'));
    g5Pass.push(splitOpen.open && splitOpen.split && focusOpen && baseTab === 'base');
    g5Detail.push(`split/focus/base ${splitOpen.open}/${focusOpen}/${baseTab}`);

    // Save/load round-trip (localStorage may be unavailable on file://).
    const saveLoad = await page.evaluate(() => {
      try {
        localStorage.setItem('__grid_qa_probe', '1');
        localStorage.removeItem('__grid_qa_probe');
      } catch (error) {
        return { skipped: String(error && error.message ? error.message : error) };
      }
      try {
        window.AtlasDebug.setMode('political');
        document.getElementById('saveBtn').click();
        window.AtlasDebug.setMode('classes');
        document.getElementById('loadBtn').click();
        return { ok: window.AtlasDebug.getState().mode === 'political' };
      } catch (error) {
        return { error: String(error && error.message ? error.message : error) };
      }
    });
    g5Pass.push(saveLoad.ok === true || Boolean(saveLoad.skipped));
    g5Detail.push(saveLoad.skipped ? `save/load skipped (${saveLoad.skipped})` : `save/load ${saveLoad.ok}`);

    // 180° y-wrap parity seam pairs.
    const landMask = new Uint8Array(GRID_W * GRID_H);
    for (let i = 0; i < landMask.length; i += 1) landMask[i] = decoded.png.rgba[i * 4 + 3] > 0 ? 1 : 0;
    const top = seamPairs(landMask, 0);
    const bottom = seamPairs(landMask, GRID_H - 1);
    await page.evaluate(() => window.__gridQa.overlays(true));
    const seamStats = [];
    const captureSeamShots = async (scale) => {
      const shots = {};
      for (const mode of ['identity-top', 'parity-top', 'identity-bottom', 'parity-bottom']) {
        await page.evaluate((args) => window.__gridQa.seamView(args[0], args[1]), [mode, scale]);
        shots[mode] = await mapShot(page, scale);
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
    const ownerId = (x, row) => decoded.ids[row * GRID_W + x];
    const topSame = top.filter((x) => ownerId(x, 0) === ownerId(GRID_W - 1 - x, 0));
    const topDifferent = top.filter((x) => ownerId(x, 0) !== ownerId(GRID_W - 1 - x, 0));
    const bottomSame = bottom.filter((x) => ownerId(x, GRID_H - 1) === ownerId(GRID_W - 1 - x, GRID_H - 1));
    const bottomDifferent = bottom.filter(
      (x) => ownerId(x, GRID_H - 1) !== ownerId(GRID_W - 1 - x, GRID_H - 1),
    );
    const seam1 = await captureSeamShots(1);
    seamStats.push({
      scale: 1,
      row: 0,
      total: top.length,
      same: topSame.length,
      different: topDifferent.length,
      ...compareSeam(seam1['identity-top'], seam1['parity-top'], topSame, 0, 0, 1),
    });
    seamStats.push({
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
    seamStats.push({
      scale: 3,
      row: 0,
      total: top.length,
      same: topSame.length,
      different: topDifferent.length,
      ...compareSeam(seam3['identity-top'], seam3['parity-top'], topSame, 0, 0, 3),
    });
    seamStats.push({
      scale: 3,
      row: GRID_H - 1,
      total: bottom.length,
      same: bottomSame.length,
      different: bottomDifferent.length,
      ...compareSeam(seam3['identity-bottom'], seam3['parity-bottom'], bottomSame, GRID_H - 1, 0, 3),
    });
    g5Metrics.seams = seamStats;
    g5Metrics.reliefShare = round(reliefShare, 4);
    g5Pass.push(
      topSame.length + topDifferent.length === 234 &&
        bottomSame.length + bottomDifferent.length === 82 &&
        seamStats.every((entry) => entry.mean <= 15 && entry.max <= 25),
    );
    g5Detail.push(
      `seams ${top.length}/${bottom.length} same ${topSame.length}/${bottomSame.length} ` +
        `different ${topDifferent.length}/${bottomDifferent.length} ` +
        seamStats
          .map((entry) => `${entry.scale}×r${entry.row} ${round(entry.mean, 1)}/${entry.max}`)
          .join(' '),
    );
    g5Pass.push(pageErrors.length === 0);
    g5Detail.push(`errors ${pageErrors.length}`);
    gateList.push(makeGate('G5', 'regressions', g5Pass.every(Boolean), g5Detail.join('; '), g5Metrics));

    // ------------------------------------------------------------- screenshots
    errors.phase = 'screenshots';
    if (!nationPoint) throw new RuntimeError('Comanchería nation point not found');
    await page.setViewportSize({ width: 1600, height: 900 });
    await setupMap(page, 1);
    await page.evaluate(() => window.__gridQa.overlays(false));
    await page.mouse.move(1590, 10);
    const saveShot = (name, buffer) => {
      const file = path.join(OUT_DIR, `${name}.png`);
      fs.writeFileSync(file, buffer);
      screenshots.push({ name, file });
    };
    saveShot(
      'political-default',
      await page.screenshot({ clip: { x: 0, y: 0, width: GRID_W, height: GRID_H } }),
    );

    await page.evaluate(() => window.__gridQa.overlays(false));
    await hoverAt(page, 1, [nationPoint.x, nationPoint.y]);
    saveShot('nation-hover', await page.screenshot({ clip: { x: 0, y: 0, width: GRID_W, height: GRID_H } }));
    await page.mouse.move(unownedTarget.clientX, unownedTarget.clientY);
    saveShot('unowned-hover', await page.screenshot({ clip: { x: 0, y: 0, width: GRID_W, height: GRID_H } }));

    await page.evaluate(() => window.__gridQa.overlays(true));
    await page.mouse.move(1590, 10);
    await page.evaluate((point) => {
      window.AtlasDebug.setView({
        x: Math.max(0, Math.round(point[0]) - 250),
        y: Math.max(0, Math.round(point[1]) - 127),
        w: 500,
        h: 253.333,
      });
    }, warsawPoint);
    await page.evaluate(() => window.__gridQa.raf2());
    saveShot('europe-3x', await page.screenshot({ clip: { x: 0, y: 0, width: GRID_W, height: GRID_H } }));
  } finally {
    await browser.close();
  }

  const allPass = gateList.length === 4 && gateList.every((gate) => gate.pass);
  const result = {
    schema: 1,
    startedAt,
    finishedAt: new Date().toISOString(),
    durationMs: Date.now() - started,
    status: allPass ? 'pass' : 'fail',
    exitCode: allPass ? 0 : 1,
    artifact: DIST_INDEX,
    configPath,
    gates: gateList,
    screenshots,
    pageErrors,
  };
  fs.writeFileSync(path.join(OUT_DIR, 'report.json'), `${JSON.stringify(result, null, 2)}\n`);
  fs.writeFileSync(path.join(OUT_DIR, 'report.md'), writeMarkdown(result));
  console.log(
    `${result.status}: ${gateList.map((gate) => `${gate.id}=${gate.pass ? 'PASS' : 'FAIL'}`).join(' ')}`,
  );
  console.log(`report: ${path.join(OUT_DIR, 'report.md')}`);
  process.exitCode = result.exitCode;
}

main().catch((error) => {
  const configError = error instanceof ConfigError;
  console.error(`${configError ? 'config error' : 'runtime error'}: ${error.message}`);
  process.exitCode = 2;
});
