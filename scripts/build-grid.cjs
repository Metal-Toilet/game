'use strict';

// Static ownership layer for the atlas: rasterise the projected polity paths
// with headless Chromium, close the land pinholes, and encode two palette PNGs
// (owner ids and political display colours) into base64 data URLs (spec 011).
//
// The raster is 1500x760 projected pixels, not a lon/lat grid: build-world
// passes the already-projected WORLD.countries paths, WORLD.land and
// WORLD.groups in, and the result is exported as WORLD.grid.

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const GRID_WIDTH = 1500;
const GRID_HEIGHT = 760;
const CACHE_SCHEMA = 2;
const ADJACENCY_MIN_PX = 8;
const DOMAIN_ALIASES = new Map([
  ['britain', 'United Kingdom'],
  ['great britain', 'United Kingdom'],
  ['england', 'United Kingdom'],
]);
const CACHE_PATH = path.join(__dirname, '..', 'node_modules', '.cache', 'world-grid.json');
const CACHE_INPUTS = [
  path.join(__dirname, 'build-grid.cjs'),
  path.join(__dirname, 'lib', 'geo.cjs'),
  path.join(__dirname, '..', 'src', 'main.js'),
  path.join(__dirname, '..', 'package-lock.json'),
];
const PNG_PREFIX = 'data:image/png;base64,';
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const PNG_CHUNKS = ['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND'];
const ALPHA_THRESHOLD = 128;
const BORDER_COLOR = '#8d743f';
const BORDER_ALPHA = 255;
const POLITICAL_ALPHA = 230;
const STAT_KEYS = [
  'landPixels',
  'ownedLandPixels',
  'unownedLandPixels',
  'entities',
  'ownerEntities',
  'politicalColors',
  'borderPixelsOwned',
];

// ---------------------------------------------------------------------------
// politicalFill duplicate: the palette authority is src/main.js, and the cache
// key hashes that file so formula drift invalidates the grid (G3 sync gate).
// ---------------------------------------------------------------------------

const DEPENDENT_KINDS = ['colony', 'company', 'client', 'vassal', 'tributary', 'partitioned', 'contested'];

function hashString(value) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619);
  return h >>> 0;
}

function mixColor(a, b, t) {
  const pa = a.match(/\w\w/g).map((x) => parseInt(x, 16)),
    pb = b.match(/\w\w/g).map((x) => parseInt(x, 16));
  return `#${pa
    .map((v, i) =>
      Math.round(v + (pb[i] - v) * t)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

function politicalFill(country, p, groups) {
  if (country.kind === 'unexplored') return '#666c63';
  const group = groups[p.group] || groups.local;
  if (DEPENDENT_KINDS.includes(p.kind)) return mixColor(group.color, '#d8cfae', 0.45);
  if (p.group !== 'local' && p.group !== 'nations') return group.color;
  return mixColor('#d6c9a3', '#97794b', (hashString(country.name) % 41) / 100);
}

const hexToRgb = (hex) => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

// ---------------------------------------------------------------------------
// PNG helpers: colour type 3, 8-bit, non-interlaced, filter 0, pinned chunks.
// ---------------------------------------------------------------------------

const crcTable = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) crc = crcTable[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

function encodePalettePng(width, height, indices, palette, alphas) {
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width + 1)] = 0;
    for (let x = 0; x < width; x++) raw[y * (width + 1) + 1 + x] = indices[y * width + x];
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 3; // palette
  ihdr[10] = 0; // deflate
  ihdr[11] = 0; // adaptive filtering
  ihdr[12] = 0; // no interlace
  const plte = Buffer.alloc(palette.length * 3);
  palette.forEach((color, i) => color.forEach((value, k) => (plte[i * 3 + k] = value)));
  const trns = Buffer.from(alphas);
  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk('IHDR', ihdr),
    pngChunk('PLTE', plte),
    pngChunk('tRNS', trns),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9, memLevel: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const paeth = (a, b, c) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
};

function decodePalettePng(buffer) {
  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error('bad PNG signature');
  let offset = 8;
  const chunks = [];
  let ihdr = null;
  let plte = null;
  let trns = null;
  const idat = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    const crc = buffer.readUInt32BE(offset + 8 + length);
    if (crc32(buffer.subarray(offset + 4, offset + 8 + length)) !== crc) {
      throw new Error(`PNG chunk CRC mismatch in ${type}`);
    }
    chunks.push(type);
    if (type === 'IHDR') ihdr = data;
    else if (type === 'PLTE') plte = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    offset += 12 + length;
    if (type === 'IEND') break;
  }
  if (!ihdr || !plte || !trns || !idat.length) throw new Error('PNG is missing a required chunk');
  const width = ihdr.readUInt32BE(0);
  const height = ihdr.readUInt32BE(4);
  const bitDepth = ihdr[8];
  const colourType = ihdr[9];
  const interlace = ihdr[12];
  if (bitDepth !== 8 || colourType !== 3 || interlace !== 0) {
    throw new Error(
      `unexpected PNG format (depth ${bitDepth}, colour ${colourType}, interlace ${interlace})`,
    );
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width + 1;
  if (raw.length !== stride * height) throw new Error('unexpected PNG IDAT length');
  const indices = new Uint8Array(width * height);
  let previous = new Uint8Array(width);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * stride];
    const line = raw.subarray(y * stride + 1, (y + 1) * stride);
    const current = new Uint8Array(width);
    for (let x = 0; x < width; x++) {
      const a = x > 0 ? current[x - 1] : 0;
      const b = previous[x];
      const c = x > 0 ? previous[x - 1] : 0;
      let value;
      if (filter === 0) value = line[x];
      else if (filter === 1) value = line[x] + a;
      else if (filter === 2) value = line[x] + b;
      else if (filter === 3) value = line[x] + ((a + b) >> 1);
      else if (filter === 4) value = line[x] + paeth(a, b, c);
      else throw new Error(`unsupported PNG filter ${filter}`);
      current[x] = value & 0xff;
    }
    indices.set(current, y * width);
    previous = current;
  }
  const palette = [];
  for (let i = 0; i < plte.length; i += 3) palette.push([plte[i], plte[i + 1], plte[i + 2]]);
  const alphas = Uint8Array.from(trns);
  return { width, height, palette, alphas, indices, chunks };
}

function pngHeader(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith(PNG_PREFIX)) return null;
  const buffer = Buffer.from(dataUrl.slice(PNG_PREFIX.length), 'base64');
  if (buffer.length < 33 || !buffer.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  if (buffer.readUInt32BE(8) !== 13 || buffer.toString('ascii', 12, 16) !== 'IHDR') return null;
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
    bitDepth: buffer[24],
    colourType: buffer[25],
  };
}

const dataUrl = (buffer) => `${PNG_PREFIX}${buffer.toString('base64')}`;

const isGridPng = (value) => {
  const header = pngHeader(value);
  return (
    Boolean(header) &&
    header.width === GRID_WIDTH &&
    header.height === GRID_HEIGHT &&
    header.bitDepth === 8 &&
    header.colourType === 3
  );
};

// ---------------------------------------------------------------------------
// Rasteriser: one 1500x760 Chromium canvas per path, alpha coverage >= 128/255.
// ---------------------------------------------------------------------------

function base64ToUint8(value, length) {
  const source = Buffer.from(value, 'base64');
  const buffer = new ArrayBuffer(length);
  new Uint8Array(buffer).set(source);
  return new Uint8Array(buffer);
}

function base64ToUint16(value, length) {
  const source = Buffer.from(value, 'base64');
  const buffer = new ArrayBuffer(length * 2);
  new Uint8Array(buffer).set(source);
  return new Uint16Array(buffer);
}

// Path bounds keep every Chromium read to the area a path can actually cover
// (the projected map is sparse); 4 px of padding absorbs antialiased edges.
function pathBoundingBox(d) {
  const numbers = d.match(/-?\d+(?:\.\d+)?/g);
  if (!numbers || numbers.length < 4) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i + 1 < numbers.length; i += 2) {
    const x = Number(numbers[i]);
    const y = Number(numbers[i + 1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (maxX < minX || maxY < minY) return null;
  const x0 = Math.max(0, Math.floor(minX) - 4);
  const y0 = Math.max(0, Math.floor(minY) - 4);
  const x1 = Math.min(GRID_WIDTH, Math.ceil(maxX) + 4);
  const y1 = Math.min(GRID_HEIGHT, Math.ceil(maxY) + 4);
  if (x1 <= x0 || y1 <= y0) return null;
  return [x0, y0, x1 - x0, y1 - y0];
}

async function rasterise(countries, land) {
  let playwright;
  try {
    playwright = require('playwright');
  } catch (error) {
    throw new Error(`grid: playwright is unavailable (${error.message})`);
  }
  let browser;
  try {
    browser = await playwright.chromium.launch();
  } catch (error) {
    throw new Error(
      `grid: Chromium is required to rasterise the ownership layer — run "npx playwright install chromium" (${error.message})`,
    );
  }
  try {
    const page = await browser.newPage();
    await page.setContent(`<canvas id="grid" width="${GRID_WIDTH}" height="${GRID_HEIGHT}"></canvas>`);
    const result = await page.evaluate(
      ({ paths, boxes, landBox, landPath, width, height }) => {
        const canvas = document.getElementById('grid');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const count = width * height;
        const toBase64 = (bytes) => {
          let binary = '';
          for (let i = 0; i < bytes.length; i += 0x8000) {
            binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
          }
          return btoa(binary);
        };
        const landMask = new Uint8Array(count);
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = '#fff';
        ctx.fill(new Path2D(landPath), 'nonzero');
        if (landBox) {
          const [bx, by, bw, bh] = landBox;
          const data = ctx.getImageData(bx, by, bw, bh).data;
          for (let row = 0; row < bh; row++) {
            const target = (by + row) * width + bx;
            let source = row * bw * 4;
            for (let col = 0; col < bw; col++, source += 4) {
              if (data[source + 3] >= 128) landMask[target + col] = 1;
            }
          }
        }

        const ids = new Uint16Array(count);
        for (let index = 0; index < paths.length; index++) {
          const box = boxes[index];
          if (!box) continue;
          ctx.clearRect(0, 0, width, height);
          ctx.fillStyle = '#fff';
          ctx.fill(new Path2D(paths[index]), 'nonzero');
          const [bx, by, bw, bh] = box;
          const data = ctx.getImageData(bx, by, bw, bh).data;
          const id = index + 1;
          for (let row = 0; row < bh; row++) {
            const target = (by + row) * width + bx;
            let source = row * bw * 4;
            for (let col = 0; col < bw; col++, source += 4) {
              if (data[source + 3] >= 128) ids[target + col] = id;
            }
          }
        }
        return { land: toBase64(landMask), ids: toBase64(new Uint8Array(ids.buffer)) };
      },
      {
        paths: countries.map((country) => country.d),
        boxes: countries.map((country) => (country.d ? pathBoundingBox(country.d) : null)),
        landBox: pathBoundingBox(land),
        landPath: land,
        width: GRID_WIDTH,
        height: GRID_HEIGHT,
      },
    );
    return {
      landMask: base64ToUint8(result.land, GRID_WIDTH * GRID_HEIGHT),
      ids: base64ToUint16(result.ids, GRID_WIDTH * GRID_HEIGHT),
    };
  } finally {
    await browser.close();
  }
}

// Two synchronous pinhole-close passes: a 0 pixel with all 8 neighbours in
// bounds and at least 7 of them set becomes 1; 1 pixels never change.
function closePinholes(rawMask, width, height) {
  const mask = new Uint8Array(rawMask);
  let added = 0;
  for (let pass = 0; pass < 2; pass++) {
    const next = new Uint8Array(mask);
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = y * width + x;
        if (mask[i]) continue;
        let neighbours = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const row = i + dy * width;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            neighbours += mask[row + dx];
          }
        }
        if (neighbours >= 7) next[i] = 1;
      }
    }
    for (let i = 0; i < mask.length; i++) if (!mask[i] && next[i]) added += 1;
    mask.set(next);
  }
  return { mask, added };
}

// ---------------------------------------------------------------------------
// Cache key and payload validation.
// ---------------------------------------------------------------------------

function gridCacheKey({ countries, land, groups }) {
  const hash = crypto.createHash('sha256');
  hash.update(`CACHE_SCHEMA=${CACHE_SCHEMA}`);
  for (const file of CACHE_INPUTS) hash.update(fs.readFileSync(file));
  hash.update(
    JSON.stringify(
      countries.map(({ name, kind, group, d }) => ({
        name,
        kind,
        group,
        d,
      })),
    ),
  );
  hash.update(JSON.stringify(land));
  hash.update(JSON.stringify(groups));
  return hash.digest('hex');
}

function isGridPayload(payload, key) {
  if (!payload || payload.schema !== CACHE_SCHEMA || payload.key !== key) return false;
  if (!isGridPng(payload.owners) || !isGridPng(payload.political)) return false;
  const { stats } = payload;
  if (!stats || typeof stats !== 'object') return false;
  if (!STAT_KEYS.every((field) => Number.isFinite(stats[field]))) return false;
  if (stats.landPixels !== stats.ownedLandPixels + stats.unownedLandPixels) return false;
  const meta = payload.meta;
  if (!meta || typeof meta !== 'object' || !meta.owners || !Array.isArray(meta.adjacency)) return false;
  if (Object.keys(meta.owners).length !== stats.ownerEntities) return false;
  return true;
}

const writeFileAtomic = (file, contents) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, contents);
  fs.renameSync(temp, file);
};

// ---------------------------------------------------------------------------
// Build assertion: decode both PNGs and compare every one of the 1,140,000
// pixels with the assigned id / palette entry / border mask.
// ---------------------------------------------------------------------------

function assertGrid({ owners, political, expected, stats, entities, ownerIds, politicalColors }) {
  const owner = decodePalettePng(Buffer.from(owners.slice(PNG_PREFIX.length), 'base64'));
  const politicalPng = decodePalettePng(Buffer.from(political.slice(PNG_PREFIX.length), 'base64'));
  for (const png of [owner, politicalPng]) {
    if (png.width !== GRID_WIDTH || png.height !== GRID_HEIGHT)
      throw new Error('grid assertion: wrong PNG size');
    if (png.chunks.join(',') !== PNG_CHUNKS.join(',')) {
      throw new Error(`grid assertion: unexpected chunks ${png.chunks.join(',')}`);
    }
    if (png.alphas.length !== png.palette.length) throw new Error('grid assertion: tRNS length mismatch');
    if (png.indices.length !== GRID_WIDTH * GRID_HEIGHT) throw new Error('grid assertion: wrong pixel count');
  }

  const expectedOwnerPalette = [[0, 0, 0], [0, 0, 0], ...ownerIds.map((id) => [id >> 8, id & 255, 0])];
  const expectedOwnerAlpha = [0, 255, ...ownerIds.map(() => 255)];
  if (JSON.stringify(owner.palette) !== JSON.stringify(expectedOwnerPalette)) {
    throw new Error('grid assertion: owner palette mismatch');
  }
  if (JSON.stringify([...owner.alphas]) !== JSON.stringify(expectedOwnerAlpha)) {
    throw new Error('grid assertion: owner tRNS mismatch');
  }

  const expectedPoliticalPalette = [[0, 0, 0], ...politicalColors, hexToRgb(BORDER_COLOR)];
  const expectedPoliticalAlpha = [0, ...politicalColors.map(() => POLITICAL_ALPHA), BORDER_ALPHA];
  if (JSON.stringify(politicalPng.palette) !== JSON.stringify(expectedPoliticalPalette)) {
    throw new Error('grid assertion: political palette mismatch');
  }
  if (JSON.stringify([...politicalPng.alphas]) !== JSON.stringify(expectedPoliticalAlpha)) {
    throw new Error('grid assertion: political tRNS mismatch');
  }

  const total = GRID_WIDTH * GRID_HEIGHT;
  const borderIndex = politicalColors.length + 1;
  let land = 0;
  let owned = 0;
  let borders = 0;
  let ownerMismatch = 0;
  let politicalMismatch = 0;
  for (let i = 0; i < total; i++) {
    const index = owner.indices[i];
    if (index !== expected.ownerIndex[i]) ownerMismatch += 1;
    if (index !== 0) land += 1;
    if (index >= 2) owned += 1;
    const politicalIndex = politicalPng.indices[i];
    if (politicalIndex !== expected.politicalIndex[i]) politicalMismatch += 1;
    if (politicalIndex === borderIndex) borders += 1;
  }
  if (ownerMismatch)
    throw new Error(`grid assertion: ${ownerMismatch} owner pixels do not match the assigned id`);
  if (politicalMismatch) {
    throw new Error(`grid assertion: ${politicalMismatch} political pixels do not match the palette mask`);
  }
  if (land !== stats.landPixels) throw new Error('grid assertion: landPixels mismatch');
  if (owned !== stats.ownedLandPixels) throw new Error('grid assertion: ownedLandPixels mismatch');
  if (land - owned !== stats.unownedLandPixels) throw new Error('grid assertion: unownedLandPixels mismatch');
  if (borders !== stats.borderPixelsOwned) throw new Error('grid assertion: borderPixelsOwned mismatch');
  if (stats.entities !== entities) throw new Error('grid assertion: entity count mismatch');
  if (stats.ownerEntities !== ownerIds.length) throw new Error('grid assertion: owner entity count mismatch');
  if (stats.politicalColors !== politicalColors.length) {
    throw new Error('grid assertion: political colour count mismatch');
  }
  return { pixels: total, land, owned, borders };
}

// ---------------------------------------------------------------------------
// GRID_META (spec 015 §2): owner centroid/area/coast/region/domain plus the
// sparse 4-neighbour ownership adjacency. The PNG bytes are not touched.
// ---------------------------------------------------------------------------

// Domain root: strip a trailing parenthetical, map the documented aliases,
// treat dash/empty/unknown as self, then follow the controller chain one hop at
// a time with a cycle guard. Only owner polities participate (204 ids); every
// emitted domain is therefore itself an owner polity.
function normaliseDomain(raw, nameSet, byLowerName) {
  const text = String(raw ?? '')
    .replace(/\s*\([^()]*\)\s*$/, '')
    .trim();
  if (text === '' || text === '—' || text === '-') return null;
  const alias = DOMAIN_ALIASES.get(text.toLowerCase());
  if (alias) return alias;
  return byLowerName.get(text.toLowerCase()) ?? null;
}

function buildDomains(countries) {
  const nameSet = new Set(countries.map((country) => country.name));
  const byLowerName = new Map(countries.map((country) => [country.name.toLowerCase(), country.name]));
  const raw = new Map(
    countries.map((country) => [
      country.name,
      normaliseDomain(country.controller, nameSet, byLowerName) ?? country.name,
    ]),
  );
  const domain = new Map();
  for (const country of countries) {
    let current = raw.get(country.name);
    const seen = new Set([country.name]);
    while (current !== country.name && nameSet.has(current) && !seen.has(current)) {
      seen.add(current);
      const next = raw.get(current);
      if (next === undefined || next === current) break;
      current = next;
    }
    domain.set(country.name, current === undefined ? country.name : current);
  }
  // Validation: every non-self domain is a polity and itself a root, so no
  // domain contains its own metropole and no chain survives.
  let roots = 0;
  for (const country of countries) {
    const d = domain.get(country.name);
    if (d === country.name) {
      roots += 1;
      continue;
    }
    if (!nameSet.has(d)) throw new Error(`grid meta: ${country.name} has unknown domain ${d}`);
    if (domain.get(d) !== d) {
      throw new Error(`grid meta: domain ${d} of ${country.name} is not a root`);
    }
  }
  return { domain, roots };
}

function buildGridMeta(countries, ids, mask) {
  const total = GRID_WIDTH * GRID_HEIGHT;
  const order = new Map(countries.map((country, index) => [index + 1, country]));
  const area = new Map();
  const sumX = new Map();
  const sumY = new Map();
  const coastal = new Map();
  const adjacency = new Map();
  const ownerAt = (index) => (mask[index] ? ids[index] : 0);
  for (let y = 0; y < GRID_HEIGHT; y++) {
    for (let x = 0; x < GRID_WIDTH; x++) {
      const index = y * GRID_WIDTH + x;
      const id = ownerAt(index);
      if (!id) continue;
      area.set(id, (area.get(id) || 0) + 1);
      sumX.set(id, (sumX.get(id) || 0) + x);
      sumY.set(id, (sumY.get(id) || 0) + y);
      let sea = false;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= GRID_WIDTH || ny >= GRID_HEIGHT) {
          sea = true;
          break;
        }
        if (ownerAt(ny * GRID_WIDTH + nx) === 0) {
          sea = true;
          break;
        }
      }
      if (sea) coastal.set(id, (coastal.get(id) || 0) + 1);
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
      ]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= GRID_WIDTH || ny >= GRID_HEIGHT) continue;
        const other = ownerAt(ny * GRID_WIDTH + nx);
        if (!other || other === id) continue;
        const low = Math.min(id, other);
        const high = Math.max(id, other);
        const key = low * 100000 + high;
        adjacency.set(key, (adjacency.get(key) || 0) + 1);
      }
    }
  }
  const { domain, roots } = buildDomains(countries);
  const owners = {};
  for (const [id, country] of order) {
    const count = area.get(id) || 0;
    owners[country.name] = {
      centroid:
        count === 0
          ? [0, 0]
          : [Math.round((sumX.get(id) / count) * 10) / 10, Math.round((sumY.get(id) / count) * 10) / 10],
      areaPx: count,
      coastalPx: coastal.get(id) || 0,
      region: country.region,
      domain: domain.get(country.name),
    };
  }
  const adjacencyList = [];
  for (const [key, shared] of adjacency) {
    if (shared < ADJACENCY_MIN_PX) continue;
    const a = order.get(Math.floor(key / 100000));
    const b = order.get(key % 100000);
    if (!a || !b || a.name === b.name) continue;
    adjacencyList.push(a.name < b.name ? [a.name, b.name, shared] : [b.name, a.name, shared]);
  }
  adjacencyList.sort((left, right) =>
    left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : left[1] < right[1] ? -1 : left[1] > right[1] ? 1 : 0,
  );
  const seen = new Set();
  for (const [a, b] of adjacencyList) {
    const key = `${a}\u0000${b}`;
    if (seen.has(key)) throw new Error(`grid meta: duplicate adjacency ${a}/${b}`);
    if (a === b) throw new Error(`grid meta: self adjacency ${a}`);
    seen.add(key);
  }
  return { meta: { owners, adjacency: adjacencyList }, roots };
}

// ---------------------------------------------------------------------------
// Public build entry.
// ---------------------------------------------------------------------------

async function buildGrid({ countries, land, groups }) {
  const force = process.argv.includes('--force');
  let key = null;
  let cached = null;
  let reason = 'cache disabled';
  try {
    key = gridCacheKey({ countries, land, groups });
    if (force) {
      reason = 'forced';
    } else {
      try {
        const payload = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8'));
        if (payload.key !== key) reason = 'cache key mismatch';
        else if (!isGridPayload(payload, key)) reason = 'invalid payload';
        else cached = payload;
      } catch (error) {
        reason = error instanceof SyntaxError ? 'truncated or unreadable' : 'not found or unreadable';
      }
    }
  } catch (error) {
    reason = `key unreadable (${error.message})`;
  }

  if (cached) {
    const { stats } = cached;
    console.log(
      `grid: cache hit — owners ${stats.ownerEntities}/${stats.entities}, political colours ${stats.politicalColors}, border px ${stats.borderPixelsOwned}`,
    );
    return {
      width: GRID_WIDTH,
      height: GRID_HEIGHT,
      owners: cached.owners,
      political: cached.political,
      stats,
      gridMeta: cached.meta,
    };
  }

  const started = Date.now();
  const raster = await rasterise(countries, land);
  const rasterMs = Date.now() - started;
  const { mask, added } = closePinholes(raster.landMask, GRID_WIDTH, GRID_HEIGHT);
  const maskMs = Date.now() - started - rasterMs;
  const rawLandPixels = raster.landMask.reduce((sum, value) => sum + value, 0);
  const total = GRID_WIDTH * GRID_HEIGHT;

  const ownerIds = [...new Set(Array.from(raster.ids).filter((id, i) => id && mask[i]))].sort(
    (a, b) => a - b,
  );
  const ownerPalette = [[0, 0, 0], [0, 0, 0], ...ownerIds.map((id) => [id >> 8, id & 255, 0])];
  const ownerAlphas = [0, 255, ...ownerIds.map(() => 255)];
  const ownerIndexById = new Map(ownerIds.map((id, i) => [id, i + 2]));
  const ownerIndex = new Uint8Array(total);
  let ownedLandPixels = 0;
  let unownedLandPixels = 0;
  for (let i = 0; i < total; i++) {
    if (!mask[i]) continue;
    const id = raster.ids[i];
    if (!id) {
      ownerIndex[i] = 1;
      unownedLandPixels += 1;
    } else {
      ownerIndex[i] = ownerIndexById.get(id);
      ownedLandPixels += 1;
    }
  }

  const colors = countries.map((country) =>
    politicalFill(country, { group: country.group, kind: country.kind }, groups),
  );
  const uniqueColors = new Map();
  for (const color of colors) {
    const rgb = hexToRgb(color);
    const key2 = rgb.join(',');
    if (!uniqueColors.has(key2)) uniqueColors.set(key2, rgb);
  }
  const colorList = [...uniqueColors.values()];
  const colorIndex = new Map([...uniqueColors.keys()].map((key2, i) => [key2, i + 1]));
  const colorById = new Map(colors.map((color, i) => [i + 1, colorIndex.get(hexToRgb(color).join(','))]));
  const borderIndex = colorList.length + 1;
  const politicalPalette = [[0, 0, 0], ...colorList, hexToRgb(BORDER_COLOR)];
  const politicalAlphas = [0, ...colorList.map(() => POLITICAL_ALPHA), BORDER_ALPHA];
  const politicalIndex = new Uint8Array(total);
  const ownerAt = (i) => (mask[i] ? raster.ids[i] : 0);
  for (let i = 0; i < total; i++) {
    const id = ownerAt(i);
    if (id) politicalIndex[i] = colorById.get(id);
  }
  let borderPixelsOwned = 0;
  for (let y = 1; y < GRID_HEIGHT - 1; y++) {
    for (let x = 1; x < GRID_WIDTH - 1; x++) {
      const i = y * GRID_WIDTH + x;
      const id = ownerAt(i);
      if (!id) continue;
      if (
        (ownerAt(i - 1) && ownerAt(i - 1) !== id) ||
        (ownerAt(i + 1) && ownerAt(i + 1) !== id) ||
        (ownerAt(i - GRID_WIDTH) && ownerAt(i - GRID_WIDTH) !== id) ||
        (ownerAt(i + GRID_WIDTH) && ownerAt(i + GRID_WIDTH) !== id)
      ) {
        politicalIndex[i] = borderIndex;
        borderPixelsOwned += 1;
      }
    }
  }

  const owners = dataUrl(encodePalettePng(GRID_WIDTH, GRID_HEIGHT, ownerIndex, ownerPalette, ownerAlphas));
  const political = dataUrl(
    encodePalettePng(GRID_WIDTH, GRID_HEIGHT, politicalIndex, politicalPalette, politicalAlphas),
  );
  let landPixels = 0;
  for (let i = 0; i < total; i++) landPixels += mask[i];
  const stats = {
    landPixels,
    ownedLandPixels,
    unownedLandPixels,
    entities: countries.length,
    ownerEntities: ownerIds.length,
    politicalColors: colorList.length,
    borderPixelsOwned,
  };
  if (stats.landPixels !== ownedLandPixels + unownedLandPixels) {
    throw new Error('grid: land pixel accounting failed');
  }

  const { meta: gridMeta, roots: domainRoots } = buildGridMeta(countries, raster.ids, mask);
  const metaBytes = Buffer.byteLength(JSON.stringify(gridMeta));
  if (metaBytes > 60 * 1024) {
    console.warn(`grid: GRID_META is ${metaBytes} B (target <= 60 KB)`);
  }

  const verified = assertGrid({
    owners,
    political,
    expected: { ownerIndex, politicalIndex },
    stats,
    entities: countries.length,
    ownerIds,
    politicalColors: colorList,
  });

  const ownerBytes = Buffer.byteLength(owners.slice(PNG_PREFIX.length), 'base64');
  const politicalBytes = Buffer.byteLength(political.slice(PNG_PREFIX.length), 'base64');
  console.warn(
    `grid: cache miss (${reason}) — raster ${rasterMs} ms, close ${maskMs} ms, total ${Date.now() - started} ms, land ${stats.landPixels} px (raw ${rawLandPixels}, +${added} closed), owned ${ownedLandPixels}, unowned ${unownedLandPixels}`,
  );
  console.log(
    `grid: owners ${ownerPalette.length} entries / ${ownerBytes} B, political ${politicalPalette.length} entries / ${politicalBytes} B, base64 ${Math.round(((ownerBytes + politicalBytes) * 4) / 3 / 1024)} KB`,
  );
  console.log(
    `grid: border ${borderPixelsOwned} px (${((borderPixelsOwned / ownedLandPixels) * 100).toFixed(2)}% of owned), verified ${verified.pixels} owner + ${verified.pixels} political pixels`,
  );
  console.log(
    `grid: GRID_META ${metaBytes} B — ${domainRoots} domain roots, ${gridMeta.adjacency.length} adjacency pairs`,
  );

  if (key) {
    try {
      writeFileAtomic(
        CACHE_PATH,
        `${JSON.stringify({ schema: CACHE_SCHEMA, key, owners, political, stats, meta: gridMeta })}\n`,
      );
    } catch (error) {
      console.warn(`grid: cache write failed (${error.message}); continuing`);
    }
  }

  return { width: GRID_WIDTH, height: GRID_HEIGHT, owners, political, stats, gridMeta };
}

module.exports = { buildGrid, politicalFill, mixColor, hashString, GRID_WIDTH, GRID_HEIGHT };
