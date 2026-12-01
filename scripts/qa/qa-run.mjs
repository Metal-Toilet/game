#!/usr/bin/env node
// Reusable built-artifact QA harness (spec 012 §2).
//
//   node scripts/qa/qa-run.mjs <config.json> [--reuse] [--headed]
//
// Default artifact is file://<repo>/dist/index.html (no server).  With --reuse
// and no config.baseURL the harness serves dist/ over node:http on port 0 and
// closes the server at the end.  A config.baseURL always wins: an http(s) base
// URL is used as-is (never started/stopped), a file URL is read directly.
//
// Exit codes: 0 pass, 1 gate failure, 2 config/runtime error (incl. missing dist).

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { writeReports } from './report.mjs';

const require = createRequire(import.meta.url);
const { project } = require('../lib/geo.cjs');

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const DIST_INDEX = path.join(ROOT, 'dist', 'index.html');
const OUT_ROOT = '/tmp/opencode/qa';
const CHECK_NAMES = new Set(['pageErrors', 'modeCount', 'countryCount']);

class ConfigError extends Error {}
class RuntimeError extends Error {}

const round = (value, digits = 3) => Number(Number(value).toFixed(digits));

function usage() {
  return `usage: node scripts/qa/qa-run.mjs <config.json> [--reuse] [--headed]

  --reuse   serve dist/ over an ephemeral http://127.0.0.1:<port> server unless
            config.baseURL is set (an explicit baseURL always wins)
  --headed  show the Chromium window`;
}

function parseArgs(argv) {
  let configPath = null;
  let reuse = false;
  let headed = false;
  for (const arg of argv) {
    if (arg === '--reuse') reuse = true;
    else if (arg === '--headed') headed = true;
    else if (arg === '--help' || arg === '-h') {
      process.stdout.write(`${usage()}\n`);
      process.exit(0);
    } else if (arg.startsWith('--')) {
      throw new ConfigError(`unknown flag: ${arg}\n${usage()}`);
    } else if (configPath) {
      throw new ConfigError(`unexpected extra argument: ${arg}\n${usage()}`);
    } else {
      configPath = arg;
    }
  }
  if (!configPath) throw new ConfigError(`missing <config.json>\n${usage()}`);
  return { configPath: path.resolve(configPath), reuse, headed };
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const isStringArray = (value) => Array.isArray(value) && value.every((item) => typeof item === 'string');

function expectKeys(object, allowed, where) {
  for (const key of Object.keys(object)) {
    if (!allowed.includes(key)) throw new ConfigError(`${where}: unknown key "${key}"`);
  }
}

function readBBox(value, where) {
  if (!Array.isArray(value) || value.length !== 4 || !value.every(isNumber))
    throw new ConfigError(`${where}: expected [west, south, east, north] numbers`);
  const [west, south, east, north] = value;
  if (west > east || south > north)
    throw new ConfigError(`${where}: expected west <= east and south <= north`);
  return [west, south, east, north];
}

function validateConfig(raw) {
  if (!isObject(raw)) throw new ConfigError('config must be a JSON object');
  expectKeys(
    raw,
    ['baseURL', 'viewport', 'timeout', 'maxPoints', 'modes', 'boxes', 'probes', 'screenshots', 'checks'],
    'config',
  );

  const config = {
    baseURL: undefined,
    viewport: [1600, 900],
    timeout: 30_000,
    maxPoints: 5000,
    modes: ['political'],
    boxes: [],
    probes: [],
    screenshots: [],
    checks: ['pageErrors'],
  };

  if (raw.baseURL !== undefined) {
    if (typeof raw.baseURL !== 'string' || !raw.baseURL.trim())
      throw new ConfigError('baseURL: expected a non-empty string');
    config.baseURL = raw.baseURL.trim();
  }
  if (raw.viewport !== undefined) {
    if (
      !Array.isArray(raw.viewport) ||
      raw.viewport.length !== 2 ||
      !raw.viewport.every((n) => Number.isInteger(n) && n > 0)
    )
      throw new ConfigError('viewport: expected [width, height] positive integers');
    config.viewport = [...raw.viewport];
  }
  if (raw.timeout !== undefined) {
    if (!isNumber(raw.timeout) || raw.timeout <= 0)
      throw new ConfigError('timeout: expected a positive number');
    config.timeout = raw.timeout;
  }
  if (raw.maxPoints !== undefined) {
    if (!Number.isInteger(raw.maxPoints) || raw.maxPoints <= 0)
      throw new ConfigError('maxPoints: expected a positive integer');
    config.maxPoints = raw.maxPoints;
  }
  if (raw.modes !== undefined) {
    if (!isStringArray(raw.modes) || !raw.modes.length || raw.modes.some((mode) => !mode))
      throw new ConfigError('modes: expected a non-empty string array');
    config.modes = [...raw.modes];
  }
  if (raw.checks !== undefined) {
    if (!isStringArray(raw.checks)) throw new ConfigError('checks: expected a string array');
    for (const name of raw.checks) {
      if (!CHECK_NAMES.has(name))
        throw new ConfigError(`checks: unknown check "${name}" (allowed: ${[...CHECK_NAMES].join(', ')})`);
    }
    config.checks = [...new Set(raw.checks)];
  }

  if (raw.boxes !== undefined) {
    if (!Array.isArray(raw.boxes)) throw new ConfigError('boxes: expected an array');
    config.boxes = raw.boxes.map((box, index) => {
      const where = `boxes[${index}]`;
      if (!isObject(box)) throw new ConfigError(`${where}: expected an object`);
      expectKeys(box, ['name', 'bbox', 'step', 'allowDouble', 'maxUnfilled', 'maxDouble'], where);
      if (typeof box.name !== 'string' || !box.name)
        throw new ConfigError(`${where}.name: expected a string`);
      const bbox = readBBox(box.bbox, `${where}.bbox`);
      if (!isNumber(box.step) || box.step <= 0)
        throw new ConfigError(`${where}.step: expected a positive number`);
      let allowDouble = [];
      if (box.allowDouble !== undefined) {
        if (!isStringArray(box.allowDouble) || box.allowDouble.some((pair) => !pair))
          throw new ConfigError(`${where}.allowDouble: expected a string array`);
        allowDouble = box.allowDouble.map((pair) =>
          [
            ...new Set(
              pair
                .split('|')
                .map((name) => name.trim())
                .filter(Boolean),
            ),
          ].sort(),
        );
      }
      for (const key of ['maxUnfilled', 'maxDouble']) {
        if (box[key] !== undefined && (!Number.isInteger(box[key]) || box[key] < 0))
          throw new ConfigError(`${where}.${key}: expected a non-negative integer`);
      }
      return {
        name: box.name,
        bbox,
        step: box.step,
        allowDouble,
        maxUnfilled: box.maxUnfilled ?? 0,
        maxDouble: box.maxDouble ?? 0,
      };
    });
  }

  if (raw.probes !== undefined) {
    if (!Array.isArray(raw.probes)) throw new ConfigError('probes: expected an array');
    config.probes = raw.probes.map((probe, index) => {
      const where = `probes[${index}]`;
      if (!isObject(probe)) throw new ConfigError(`${where}: expected an object`);
      expectKeys(probe, ['name', 'lon', 'lat', 'expect', 'not'], where);
      if (typeof probe.name !== 'string' || !probe.name)
        throw new ConfigError(`${where}.name: expected a string`);
      if (!isNumber(probe.lon) || probe.lon < -180 || probe.lon > 180)
        throw new ConfigError(`${where}.lon: expected -180..180`);
      if (!isNumber(probe.lat) || probe.lat < -90 || probe.lat > 90)
        throw new ConfigError(`${where}.lat: expected -90..90`);
      for (const key of ['expect', 'not']) {
        if (probe[key] !== undefined && (!isStringArray(probe[key]) || probe[key].some((name) => !name)))
          throw new ConfigError(`${where}.${key}: expected a string array`);
      }
      if (probe.expect === undefined && probe.not === undefined)
        throw new ConfigError(`${where}: needs expect or not`);
      return {
        name: probe.name,
        lon: probe.lon,
        lat: probe.lat,
        expect: probe.expect ? [...new Set(probe.expect)] : undefined,
        not: probe.not ? [...new Set(probe.not)] : undefined,
      };
    });
  }

  if (raw.screenshots !== undefined) {
    if (!Array.isArray(raw.screenshots)) throw new ConfigError('screenshots: expected an array');
    config.screenshots = raw.screenshots.map((shot, index) => {
      const where = `screenshots[${index}]`;
      if (!isObject(shot)) throw new ConfigError(`${where}: expected an object`);
      expectKeys(shot, ['name', 'mode', 'region', 'zoom', 'hide'], where);
      if (typeof shot.name !== 'string' || !shot.name)
        throw new ConfigError(`${where}.name: expected a string`);
      if (shot.mode !== undefined && (typeof shot.mode !== 'string' || !shot.mode))
        throw new ConfigError(`${where}.mode: expected a string`);
      const region = shot.region === undefined ? undefined : readBBox(shot.region, `${where}.region`);
      if (shot.zoom !== undefined && (!isNumber(shot.zoom) || shot.zoom <= 0))
        throw new ConfigError(`${where}.zoom: expected a positive number`);
      if (shot.hide !== undefined && (!isStringArray(shot.hide) || shot.hide.some((sel) => !sel)))
        throw new ConfigError(`${where}.hide: expected a non-empty string array`);
      return {
        name: shot.name,
        mode: shot.mode,
        region,
        zoom: shot.zoom,
        hide: shot.hide ? [...shot.hide] : [],
      };
    });
  }

  const objects = [...config.boxes, ...config.probes, ...config.screenshots];
  const seen = new Set();
  for (const item of objects) {
    if (seen.has(item.name)) throw new ConfigError(`duplicate name "${item.name}"`);
    seen.add(item.name);
  }

  let expectedPoints = 0;
  for (const box of config.boxes) {
    const [west, south, east, north] = box.bbox;
    const nx = Math.floor((east - west) / box.step + 1e-9) + 1;
    const ny = Math.floor((north - south) / box.step + 1e-9) + 1;
    expectedPoints += nx * ny;
  }
  if (expectedPoints > config.maxPoints)
    throw new ConfigError(`maxPoints ${config.maxPoints} exceeded by ${expectedPoints} box samples`);

  return config;
}

function sampleBBox(box) {
  const [west, south, east, north] = box.bbox;
  const nx = Math.floor((east - west) / box.step + 1e-9) + 1;
  const ny = Math.floor((north - south) / box.step + 1e-9) + 1;
  const points = [];
  for (let x = 0; x < nx; x += 1) {
    for (let y = 0; y < ny; y += 1) {
      points.push([west + x * box.step, south + y * box.step]);
    }
  }
  return points;
}

function projectPoint(lon, lat, where) {
  const projected = project(lon, lat);
  if (!projected || !Number.isFinite(projected[0]) || !Number.isFinite(projected[1]))
    throw new ConfigError(`${where}: projection failed`);
  return [projected[0], projected[1]];
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((request, response) => {
      let pathname;
      try {
        pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
      } catch {
        response.writeHead(400);
        response.end('bad request');
        return;
      }
      const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const file = path.resolve(rootDir, relative);
      if (file !== rootDir && !file.startsWith(`${rootDir}${path.sep}`)) {
        response.writeHead(403);
        response.end('forbidden');
        return;
      }
      fs.readFile(file, (error, body) => {
        if (error) {
          response.writeHead(404);
          response.end('not found');
          return;
        }
        response.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
        response.end(body);
      });
    });
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

async function resolveArtifact(config, reuse) {
  if (config.baseURL) {
    let url;
    try {
      url = new URL(config.baseURL);
    } catch {
      throw new ConfigError(`baseURL: not a valid URL: ${config.baseURL}`);
    }
    if (url.protocol === 'file:') {
      const file = fileURLToPath(url);
      if (!fs.existsSync(file)) throw new RuntimeError(`artifact not found: ${file}`);
      return { url: url.href, kind: 'file' };
    }
    if (url.protocol === 'http:' || url.protocol === 'https:')
      return { url: url.href, kind: reuse ? 'http-reuse' : 'http-external' };
    throw new ConfigError(`baseURL: unsupported protocol ${url.protocol}`);
  }

  if (!fs.existsSync(DIST_INDEX)) throw new RuntimeError(`missing dist artifact: ${DIST_INDEX}`);

  if (reuse) {
    const server = await startStaticServer(path.dirname(DIST_INDEX));
    const { port } = server.address();
    return { url: `http://127.0.0.1:${port}/index.html`, kind: 'http-internal', server, port };
  }
  return { url: pathToFileURL(DIST_INDEX).href, kind: 'file' };
}

function attachErrorCapture(page, errors, getPhase) {
  page.on('pageerror', (error) => {
    errors.push({ phase: getPhase(), type: 'pageerror', message: error.message, stack: error.stack || '' });
  });
  page.on('console', (message) => {
    if (message.type() === 'error')
      errors.push({ phase: getPhase(), type: 'console', message: message.text() });
  });
}

const doubleLine = () =>
  new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

async function restoreHidden(page) {
  await page.evaluate(() => {
    for (const element of document.querySelectorAll('[data-qa-prev-display]')) {
      element.style.display = element.dataset.qaPrevDisplay || '';
      delete element.dataset.qaPrevDisplay;
    }
  });
}

async function resetPage(page, config, artifact, phase, errors) {
  errors.phase = phase;
  errors.items.length = 0;
  await page.goto(artifact.url, { waitUntil: 'load', timeout: config.timeout });
  await page.waitForFunction(
    () => Boolean(window.AtlasDebug) && document.querySelectorAll('.country').length > 0,
    undefined,
    { timeout: config.timeout },
  );
  await page.evaluate(() => {
    try {
      localStorage.clear();
    } catch {
      // file:// localStorage can be unavailable; the init script covers it too.
    }
  });
  await restoreHidden(page);
  await page.evaluate(() => window.AtlasDebug?.setMode?.('political'));
  await page.evaluate(doubleLine);
}

async function inspectPage(page) {
  return page.evaluate(() => {
    const modeButtons = [...document.querySelectorAll('.mode-btn[data-mode]')].map(
      (button) => button.dataset.mode,
    );
    const tiles = [...document.querySelectorAll('#tiles > g.tile')];
    const refs = tiles
      .map((element) => {
        const transform = element.getAttribute('transform') || '';
        const translate = /translate\(\s*([-\d.]+)\s*[ ,]\s*([-\d.]+)\s*\)/.exec(transform);
        const rotate = /rotate\(\s*([-\d.]+)/.exec(transform);
        return {
          element,
          x: translate ? Number(translate[1]) : NaN,
          y: translate ? Number(translate[2]) : NaN,
          angle: rotate ? Number(rotate[1]) : 0,
        };
      })
      .filter((tile) => Math.abs(tile.angle % 360) < 1e-6);
    const ref = refs.find((tile) => Math.abs(tile.x) < 1e-6 && Math.abs(tile.y) < 1e-6) || refs[0] || null;
    const view = document.getElementById('map')?.viewBox?.baseVal;
    return {
      modeButtons,
      countryPaths: document.querySelectorAll('.country').length,
      countryPathsInRef: ref ? ref.element.querySelectorAll('.country').length : 0,
      nationPathsInRef: ref ? ref.element.querySelectorAll('.nation').length : 0,
      tileCount: tiles.length,
      referenceTile: ref ? ref.element.getAttribute('transform') : null,
      metrics: window.AtlasDebug?.getMetrics?.() || null,
      view: view ? { x: view.x, y: view.y, w: view.width, h: view.height } : null,
    };
  });
}

async function testPoints(page, points) {
  return page.evaluate((localPoints) => {
    const tiles = [...document.querySelectorAll('#tiles > g.tile')];
    const even = tiles
      .map((element) => {
        const transform = element.getAttribute('transform') || '';
        const rotate = /rotate\(\s*([-\d.]+)/.exec(transform);
        const translate = /translate\(\s*([-\d.]+)\s*[ ,]\s*([-\d.]+)\s*\)/.exec(transform);
        return {
          element,
          angle: rotate ? Number(rotate[1]) : 0,
          x: translate ? Number(translate[1]) : NaN,
          y: translate ? Number(translate[2]) : NaN,
        };
      })
      .filter((tile) => Math.abs(tile.angle % 360) < 1e-6);
    const ref = even.find((tile) => Math.abs(tile.x) < 1e-6 && Math.abs(tile.y) < 1e-6) || even[0] || null;
    if (!ref) return { error: 'no even-parity reference tile rendered' };
    const land = ref.element.querySelector('.land-base');
    const owners = [...ref.element.querySelectorAll('.country')];
    const overlays = [...ref.element.querySelectorAll('.nation')];
    const hits = localPoints.map(([x, y]) => {
      const point = { x, y };
      return {
        land: Boolean(land?.isPointInFill(point)),
        owners: owners
          .filter((element) => element.isPointInFill(point))
          .map((element) => element.dataset.name || ''),
        overlays: overlays
          .filter((element) => element.isPointInFill(point))
          .map((element) => element.dataset.name || ''),
      };
    });
    return {
      referenceTile: ref.element.getAttribute('transform'),
      tileCount: tiles.length,
      hasLand: Boolean(land),
      ownerCount: owners.length,
      overlayCount: overlays.length,
      hits,
    };
  }, points);
}

function sameOwners(left, right) {
  return left.length === right.length && left.every((name, index) => name === right[index]);
}

async function runCheck(page, config, artifact, name, errors) {
  const started = Date.now();
  await resetPage(page, config, artifact, `check:${name}`, errors);
  let pass = false;
  let detail;
  if (name === 'pageErrors') {
    pass = errors.items.length === 0;
    detail = `${errors.items.length} page/console errors`;
  } else if (name === 'modeCount') {
    const inspect = await inspectPage(page);
    const missing = config.modes.filter((mode) => !inspect.modeButtons.includes(mode));
    pass = inspect.modeButtons.length > 0 && missing.length === 0;
    detail = { available: inspect.modeButtons, required: config.modes, missing };
  } else if (name === 'countryCount') {
    const inspect = await inspectPage(page);
    const reported = inspect.metrics?.countryCount;
    pass = inspect.countryPaths > 0 && reported === inspect.countryPaths;
    detail = { rendered: inspect.countryPaths, reported, referenceTile: inspect.referenceTile };
  }
  return {
    name,
    pass,
    detail,
    durationMs: Date.now() - started,
    pageErrors: [...errors.items],
  };
}

async function runBox(page, config, artifact, box, errors) {
  const started = Date.now();
  await resetPage(page, config, artifact, `box:${box.name}`, errors);
  const samplePoints = sampleBBox(box);
  const localPoints = samplePoints.map(([lon, lat]) => projectPoint(lon, lat, `box ${box.name}`));
  const result = await testPoints(page, localPoints);
  if (result.error) throw new RuntimeError(`box ${box.name}: ${result.error}`);
  if (!result.hasLand || !result.ownerCount)
    throw new RuntimeError(`box ${box.name}: reference tile is missing land/owner geometry`);

  const unfilledPoints = [];
  const disallowedPoints = [];
  let landSamples = 0;
  let allowedDoubles = 0;
  result.hits.forEach((hit, index) => {
    if (!hit.land) return;
    landSamples += 1;
    const [lon, lat] = samplePoints[index];
    if (!hit.owners.length) {
      unfilledPoints.push({ lon: round(lon), lat: round(lat) });
      return;
    }
    if (hit.owners.length > 1) {
      const owners = [...new Set(hit.owners)].sort();
      if (box.allowDouble.some((allowed) => sameOwners(allowed, owners))) allowedDoubles += 1;
      else disallowedPoints.push({ lon: round(lon), lat: round(lat), owners });
    }
  });

  return {
    name: box.name,
    bbox: box.bbox,
    step: box.step,
    samples: samplePoints.length,
    landSamples,
    unfilled: unfilledPoints.length,
    disallowed: disallowedPoints.length,
    allowedDoubles,
    maxUnfilled: box.maxUnfilled,
    maxDouble: box.maxDouble,
    pass: unfilledPoints.length <= box.maxUnfilled && disallowedPoints.length <= box.maxDouble,
    unfilledPoints: unfilledPoints.slice(0, 25),
    disallowedPoints: disallowedPoints.slice(0, 25),
    referenceTile: result.referenceTile,
    ownerCount: result.ownerCount,
    overlayCount: result.overlayCount,
    durationMs: Date.now() - started,
    pageErrors: [...errors.items],
  };
}

async function runProbe(page, config, artifact, probe, errors) {
  const started = Date.now();
  await resetPage(page, config, artifact, `probe:${probe.name}`, errors);
  const local = projectPoint(probe.lon, probe.lat, `probe ${probe.name}`);
  const result = await testPoints(page, [local]);
  if (result.error) throw new RuntimeError(`probe ${probe.name}: ${result.error}`);
  if (!result.hasLand || !result.ownerCount)
    throw new RuntimeError(`probe ${probe.name}: reference tile is missing land/owner geometry`);
  const hit = result.hits[0];
  const owners = [...new Set(hit.owners)];
  const overlays = [...new Set(hit.overlays)];
  let pass = true;
  const reasons = [];
  if (probe.expect !== undefined) {
    if (!probe.expect.length) {
      if (owners.length) {
        pass = false;
        reasons.push(`expected no owner, got: ${owners.join(', ')}`);
      }
    } else if (!owners.length) {
      pass = false;
      reasons.push('no owner');
    } else {
      const unexpected = owners.filter((name) => !probe.expect.includes(name));
      if (unexpected.length) {
        pass = false;
        reasons.push(`unexpected owners: ${unexpected.join(', ')}`);
      }
    }
  }
  if (probe.not !== undefined) {
    const forbidden = owners.filter((name) => probe.not.includes(name));
    if (forbidden.length) {
      pass = false;
      reasons.push(`forbidden owners: ${forbidden.join(', ')}`);
    }
  }
  return {
    name: probe.name,
    lon: probe.lon,
    lat: probe.lat,
    local: [round(local[0]), round(local[1])],
    land: hit.land,
    owners,
    overlays,
    expect: probe.expect,
    not: probe.not,
    pass,
    reason: reasons.join('; ') || 'ok',
    referenceTile: result.referenceTile,
    durationMs: Date.now() - started,
    pageErrors: [...errors.items],
  };
}

async function applyView(page, shot) {
  let view;
  if (shot.region) {
    const [west, south, east, north] = shot.region;
    const corners = [project(west, south), project(west, north), project(east, south), project(east, north)];
    const xs = corners.map(([x]) => x);
    const ys = corners.map(([, y]) => y);
    let x0 = Math.min(...xs);
    let x1 = Math.max(...xs);
    let y0 = Math.min(...ys);
    let y1 = Math.max(...ys);
    if (shot.zoom) {
      const centerX = (x0 + x1) / 2;
      const centerY = (y0 + y1) / 2;
      const width = (x1 - x0) / shot.zoom;
      const height = (y1 - y0) / shot.zoom;
      x0 = centerX - width / 2;
      y0 = centerY - height / 2;
      x1 = centerX + width / 2;
      y1 = centerY + height / 2;
    }
    view = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  } else if (shot.zoom) {
    const current = await page.evaluate(() => {
      const box = document.getElementById('map').viewBox.baseVal;
      return { x: box.x, y: box.y, w: box.width, h: box.height };
    });
    const width = current.w / shot.zoom;
    const height = current.h / shot.zoom;
    view = {
      x: current.x + current.w / 2 - width / 2,
      y: current.y + current.h / 2 - height / 2,
      w: width,
      h: height,
    };
  }
  if (!view) return null;
  const applied = await page.evaluate((requested) => {
    if (!window.AtlasDebug?.setView) throw new Error('AtlasDebug.setView is missing (stale dist artifact?)');
    return window.AtlasDebug.setView(requested);
  }, view);
  await page.evaluate(doubleLine);
  return applied;
}

async function runScreenshot(page, config, artifact, shot, runDir, index, errors) {
  const started = Date.now();
  await resetPage(page, config, artifact, `screenshot:${shot.name}`, errors);
  if (shot.mode) {
    await page.evaluate((mode) => window.AtlasDebug.setMode(mode), shot.mode);
    const active = await page.evaluate(
      () => document.querySelector('.mode-btn.active')?.dataset.mode || null,
    );
    if (active !== shot.mode) throw new ConfigError(`screenshot ${shot.name}: unknown mode "${shot.mode}"`);
    await page.evaluate(doubleLine);
  }
  const view = await applyView(page, shot);
  let hidden = 0;
  if (shot.hide.length) {
    try {
      hidden = await page.evaluate((selectors) => {
        let count = 0;
        for (const selector of selectors) {
          for (const element of document.querySelectorAll(selector)) {
            element.dataset.qaPrevDisplay = element.style.display || '';
            element.style.display = 'none';
            count += 1;
          }
        }
        return count;
      }, shot.hide);
    } catch (error) {
      throw new ConfigError(`screenshot ${shot.name}: invalid hide selector (${error.message})`);
    }
    await page.evaluate(doubleLine);
  }
  const safe = shot.name.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^\.+/, '') || `shot-${index + 1}`;
  const file = path.join(runDir, `${String(index + 1).padStart(2, '0')}-${safe}.png`);
  await page.screenshot({ path: file });
  await restoreHidden(page);
  return {
    name: shot.name,
    mode: shot.mode || null,
    region: shot.region || null,
    zoom: shot.zoom ?? null,
    hide: shot.hide,
    hidden,
    view: view ? { x: round(view.x), y: round(view.y), w: round(view.w), h: round(view.h) } : null,
    file,
    durationMs: Date.now() - started,
    pageErrors: [...errors.items],
  };
}

function makeRunId() {
  return `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomBytes(3).toString('hex')}`;
}

async function closeServer(server) {
  if (!server) return false;
  await new Promise((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections?.();
  });
  return true;
}

async function main() {
  const { configPath, reuse, headed } = parseArgs(process.argv.slice(2));
  const runId = makeRunId();
  const runDir = path.join(OUT_ROOT, runId);
  const startedAt = new Date().toISOString();
  const started = Date.now();
  const timings = { totalMs: 0 };
  const cleanup = { browserClosed: false, serverClosed: false, serverOwned: false };

  let browser = null;
  let server = null;
  let config = null;
  let artifact = null;
  let exitCode = 2;
  let fatal = null;
  const errors = { items: [], phase: 'setup' };
  const result = {
    schema: 1,
    runId,
    startedAt,
    finishedAt: null,
    status: 'error',
    exitCode: 2,
    configPath,
    flags: { reuse, headed },
    viewport: null,
    artifact: null,
    fatal: null,
    checks: [],
    boxes: [],
    probes: [],
    screenshots: [],
    pageErrors: [],
    timings,
    cleanup,
    gates: [],
  };

  try {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    config = validateConfig(raw);
    result.viewport = config.viewport;
    timings.artifactMs = Date.now() - started;
    artifact = await resolveArtifact(config, reuse);
    server = artifact.server || null;
    cleanup.serverOwned = Boolean(server);
    result.artifact = {
      url: artifact.url,
      kind: artifact.kind,
      port: server ? server.address().port : null,
    };

    const launchStarted = Date.now();
    browser = await chromium.launch({ headless: !headed });
    const context = await browser.newContext({
      viewport: { width: config.viewport[0], height: config.viewport[1] },
    });
    const page = await context.newPage();
    page.setDefaultTimeout(config.timeout);
    await page.addInitScript(() => {
      try {
        localStorage.clear();
      } catch {
        // localStorage may be unavailable for file://; ignore.
      }
    });
    attachErrorCapture(page, errors.items, () => errors.phase);
    timings.launchMs = Date.now() - launchStarted;

    const checksStarted = Date.now();
    for (const name of config.checks) {
      const check = await runCheck(page, config, artifact, name, errors);
      result.checks.push(check);
      result.pageErrors.push(...check.pageErrors);
    }
    for (const box of config.boxes) {
      const item = await runBox(page, config, artifact, box, errors);
      result.boxes.push(item);
      result.pageErrors.push(...item.pageErrors);
    }
    for (const probe of config.probes) {
      const item = await runProbe(page, config, artifact, probe, errors);
      result.probes.push(item);
      result.pageErrors.push(...item.pageErrors);
    }
    timings.checksMs = Date.now() - checksStarted;

    const shotsStarted = Date.now();
    for (const [index, shot] of config.screenshots.entries()) {
      const item = await runScreenshot(page, config, artifact, shot, runDir, index, errors);
      result.screenshots.push(item);
      result.pageErrors.push(...item.pageErrors);
    }
    timings.screenshotsMs = Date.now() - shotsStarted;

    result.gates = [
      ...result.checks.map((check) => ({
        kind: 'check',
        name: check.name,
        pass: check.pass,
        detail: typeof check.detail === 'string' ? check.detail : JSON.stringify(check.detail),
      })),
      ...result.boxes.map((box) => ({
        kind: 'box',
        name: box.name,
        pass: box.pass,
        detail: `unfilled=${box.unfilled}/${box.maxUnfilled} disallowedDoubles=${box.disallowed}/${box.maxDouble} land=${box.landSamples}`,
      })),
      ...result.probes.map((probe) => ({
        kind: 'probe',
        name: probe.name,
        pass: probe.pass,
        detail: `owners=[${probe.owners.join(',')}] overlays=[${probe.overlays.join(',')}] ${probe.reason}`,
      })),
    ];
    const pageErrorGate = result.gates.find((gate) => gate.kind === 'check' && gate.name === 'pageErrors');
    if (result.pageErrors.length) {
      if (pageErrorGate) {
        pageErrorGate.pass = false;
        pageErrorGate.detail = `${result.pageErrors.length} page/console errors`;
      } else {
        result.gates.push({
          kind: 'runtime',
          name: 'pageErrors',
          pass: false,
          detail: `${result.pageErrors.length} page/console errors`,
        });
      }
    }
    const failed = result.gates.filter((gate) => !gate.pass);
    if (failed.length) {
      exitCode = 1;
      result.status = 'fail';
    } else {
      exitCode = 0;
      result.status = 'pass';
    }
  } catch (error) {
    fatal = error instanceof Error ? error.message : String(error);
    result.fatal = fatal;
    exitCode = 2;
    result.status = 'error';
    if (!(error instanceof ConfigError) && !(error instanceof RuntimeError))
      result.fatalStack = error instanceof Error ? error.stack : '';
  } finally {
    const cleanupStarted = Date.now();
    try {
      if (browser) {
        await browser.close();
        cleanup.browserClosed = true;
      }
    } catch (error) {
      cleanup.browserError = error instanceof Error ? error.message : String(error);
    }
    try {
      cleanup.serverClosed = await closeServer(server);
    } catch (error) {
      cleanup.serverError = error instanceof Error ? error.message : String(error);
    }
    timings.cleanupMs = Date.now() - cleanupStarted;
    timings.totalMs = Date.now() - started;
    result.finishedAt = new Date().toISOString();
    result.exitCode = exitCode;

    const paths = writeReports(runDir, result);
    result.report = paths;
    // Rewrite once the report paths are part of the payload.
    writeReports(runDir, result);

    const label = result.status.toUpperCase();
    process.stdout.write(
      `qa-run ${label}: ${result.gates.filter((gate) => gate.pass).length}/${result.gates.length} gates passed, ` +
        `${result.checks.length} checks, ${result.boxes.length} boxes, ${result.probes.length} probes, ` +
        `${result.screenshots.length} screenshots\n` +
        `report: ${paths.mdPath}\n`,
    );
    if (fatal) process.stderr.write(`qa-run: ${fatal}\n`);
    process.exitCode = exitCode;
  }
}

main().catch((error) => {
  process.stderr.write(`qa-run: ${error?.stack || error}\n`);
  process.exitCode = 2;
});
