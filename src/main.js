import { installDebugTools } from './debug.js';
import { clamp, hashString } from './engine/util.js';
import { DEPENDENT_KINDS, profileAt } from './engine/profiles.js';
import { WORLD } from './world-data.js';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const CLASS_COLORS = {
  landowners: '#a05a2c',
  peasants: '#86b03c',
  artisans: '#d9a441',
  workers: '#d4553b',
  merchants: '#3e8ec4',
  bureaucrats: '#7b68c9',
  coerced: '#b04a8f',
  pastoral: '#cf8f3f',
};
const CLASS_LABELS = {
  landowners: 'Landowners',
  peasants: 'Peasants',
  artisans: 'Artisans',
  workers: 'Wage workers',
  merchants: 'Merchants',
  bureaucrats: 'Bureaucrats',
  coerced: 'Coerced labor',
  pastoral: 'Pastoralists',
};
const FORMATIONS = {
  industrial: { label: 'Industrial wage labor', color: '#2e8b8b' },
  agrarian: { label: 'Peasant agriculture', color: '#7a9e3b' },
  plantation: { label: 'Plantation / coerced labor', color: '#c25b33' },
  mercantile: { label: 'Commercial / mercantile', color: '#3f6fb5' },
  pastoral: { label: 'Pastoral / communal', color: '#c9a227' },
};
const KIND_LABELS = {
  sovereign: 'Sovereign state',
  colony: 'Colony',
  company: 'Company rule',
  client: 'Client state',
  vassal: 'Vassal',
  tributary: 'Tributary',
  partitioned: 'Partitioned territory',
  contested: 'Contested territory',
  'de-facto': 'De facto nation / people',
  customary: 'Customary / communal',
  unexplored: 'Unexplored',
};
const KIND_PATTERNS = {
  sovereign: null,
  colony: 'hatch-colonial',
  company: 'hatch-company',
  client: 'hatch-settler',
  vassal: 'hatch-company',
  tributary: 'hatch-frontier',
  partitioned: 'hatch-contested',
  contested: 'hatch-contested',
  unexplored: 'hatch-unknown',
};
const MODE_LABELS = {
  political: 'Political',
  formations: 'Formations',
  production: 'Production',
  classes: 'Classes',
  institutions: 'Institutions',
  contradictions: 'Contradictions',
  empire: 'Imperial economy',
  infrastructure: 'Infrastructure',
};
const MODE_ORDER = [
  'political',
  'formations',
  'production',
  'classes',
  'institutions',
  'contradictions',
  'empire',
  'infrastructure',
];

const SCREENS = {
  atlas: {
    title: 'Atlas',
    sections: [
      'Political formations',
      'Relations of production',
      'Class formation',
      'Institutions',
      'Contradiction pressure',
      'Imperial economy',
      'Productive forces',
    ],
  },
  state: {
    title: 'State & Sovereignty',
    sections: ['Fiscal base', 'Administration', 'Coercive capacity', 'Recognition & sovereignty'],
  },
  production: {
    title: 'Productive Forces & Relations',
    sections: ['Production methods', 'Ownership', 'Infrastructure', 'Technology', 'Interventions'],
  },
  classes: {
    title: 'Classes & Social Reproduction',
    sections: ['Class structure', 'Income & wealth', 'Organization', 'Social reproduction', 'Mobility'],
  },
  institutions: {
    title: 'Institutions, Law & Hegemony',
    sections: ['Property & labor', 'Law & representation', 'Hegemony', 'Institutional fit'],
  },
  contradictions: {
    title: 'Contradictions & Crisis',
    sections: ['Contradiction register', 'Principal contradiction', 'Resolution paths', 'Crisis history'],
  },
  world: {
    title: 'World Economy',
    sections: ['World market', 'Unequal exchange', 'Capital flows', 'Hegemonic position', 'Nation directory'],
  },
  foreign: {
    title: 'Foreign Policy',
    sections: ['Relations', 'Alliances', 'Imperial position', 'National question', 'Nation directory'],
  },
  military: {
    title: 'Coercion, Logistics & War',
    sections: ['Army & navy', 'Mobilization', 'Logistics', 'Occupation', 'War aims'],
  },
};

const state = {
  year: 1804,
  month: 2,
  player: 'United Kingdom',
  selected: 'United Kingdom',
  mode: 'political',
  screen: 'atlas',
  workbenchSection: 'Political formations',
  split: true,
  tab: 'overview',
  busy: false,
  panel: 'standard',
  events: [],
  view: { x: 0, y: 0, w: 1500, h: 760 },
  rngCounter: 0,
  lastTickMs: 0,
  visibleModules: { ledger: true, classes: true, contradiction: true, world: true },
  pendingMethod: 'Mechanized factory',
  pendingResolution: 'Factory legislation',
  legendCollapsed: false,
};

const $ = (id) => document.getElementById(id);
const els = {
  map: $('map'),
  tiles: $('tiles'),
  tooltip: $('tooltip'),
  dossier: $('dossier'),
  dossierBody: $('dossierBody'),
  chronicleList: $('chronicleList'),
  workbenchIndex: $('workbenchIndex'),
  workbenchContent: $('workbenchContent'),
  workspace: $('workspace'),
  menuPanel: $('workbench'),
};

function debugEvent(type, detail = {}) {
  window.dispatchEvent(new CustomEvent('atlas:debug', { detail: { type, ...detail } }));
}

function seededRandom(seed) {
  let x = seed >>> 0;
  return () => {
    x += 0x6d2b79f5;
    let t = x;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pct = (v) => `${Math.round(v)}%`;
function formatPop(v) {
  if (v >= 100) return `${Math.round(v)}m`;
  if (v >= 10) return `${v.toFixed(1)}m`;
  if (v >= 1) return `${v.toFixed(1)}m`;
  return `${Math.round(v * 1000)}k`;
}
function dateLabel(year = state.year, month = state.month) {
  return `${MONTHS[month]} ${year}`;
}

function getProfile(name) {
  const country = WORLD.countries.find((c) => c.name === name);
  const nation = country ? null : WORLD.nations.find((n) => n.name === name);
  const entry = country || nation;
  const group = entry ? entry.group : 'local';
  const kind = entry ? entry.kind : 'customary';
  const years = state.year - 1804;
  const progress = years / 200;
  const base = profileAt(name, entry, state.year);
  const anchor = profileAt(name, entry, 1804);
  const ownerSurplus =
    base.archetype === 'industrial'
      ? 38 + progress * 7
      : base.archetype === 'plantation'
        ? 46
        : base.archetype === 'agrarian'
          ? 29
          : 34;
  const unrest = clamp(100 - anchor.legitimacy + (100 - anchor.dev) * 0.18);
  const fit = clamp(anchor.capacity * 0.6 + anchor.legitimacy * 0.4);
  const worldPosition =
    anchor.dev > 65
      ? 'Core industrial power'
      : anchor.dev > 43
        ? 'Semi-peripheral'
        : 'Peripheral / dependent';
  return {
    ...base,
    group,
    kind,
    status: kind,
    pop: kind === 'unexplored' ? 0 : base.pop,
    ownerSurplus,
    unrest,
    fit,
    worldPosition,
    formation: FORMATIONS[base.archetype],
    principalContradiction: principalContradiction(name, base.archetype),
    recognition:
      kind === 'sovereign'
        ? 'Recognized'
        : kind === 'partitioned' || kind === 'contested'
          ? 'Contested'
          : kind === 'unexplored'
            ? 'Unknown'
            : 'Limited / mediated',
  };
}
function principalContradiction(name, archetype) {
  if (name === 'United Kingdom')
    return [
      'Productive forces',
      'Wage relations & concentrated ownership',
      'Industrial output rises while labor’s share and organization remain contested.',
    ];
  if (name === 'Bengal Presidency (East India Company)')
    return [
      'Colonial extraction',
      'Agrarian reproduction & artisan employment',
      'Commercial integration strengthens external markets while weakening local productive autonomy.',
    ];
  if (name === 'Qing Empire')
    return [
      'Population pressure',
      'Land tenure & fiscal extraction',
      'Dense agrarian population confronts unequal land access and limited productive transformation.',
    ];
  if (name === 'United States')
    return [
      'Territorial expansion',
      'Slave labor & free-soil interests',
      'Economic expansion reproduces incompatible property and citizenship regimes.',
    ];
  if (name === 'Haiti')
    return [
      'Revolutionary sovereignty',
      'Plantation isolation & external pressure',
      'Political independence confronts economic dependence and coercive foreign pressure.',
    ];
  if (archetype === 'industrial')
    return [
      'Concentrated production',
      'Organized labor & institutional adaptation',
      'Ownership and legal form lag behind the scale of production.',
    ];
  if (archetype === 'plantation')
    return [
      'Plantation surplus',
      'Coerced labor & social reproduction',
      'Export profitability depends on relations that undermine human development and legitimacy.',
    ];
  if (archetype === 'pastoral')
    return [
      'Mobile subsistence',
      'State enclosure & market integration',
      'Customary mobility conflicts with fixed borders and land markets.',
    ];
  return [
    'Agrarian surplus',
    'Land tenure & rural organization',
    'Control of land shapes accumulation, taxation, and political authority.',
  ];
}
function dominantClass(classes) {
  return Object.entries(classes).sort((a, b) => b[1] - a[1])[0][0];
}
function classPattern(key) {
  if (key === 'workers') return 'url(#class-workers)';
  if (key === 'coerced') return 'url(#class-coerced)';
  return CLASS_COLORS[key];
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

function mix3(a, b, c, t) {
  return t < 0.5 ? mixColor(a, b, t * 2) : mixColor(b, c, (t - 0.5) * 2);
}

function eff(fill, opacity) {
  return mixColor(fill, '#2d362d', 1 - opacity);
}
function fillOpacityFor(mode) {
  return mode === 'political' ? 0.9 : 0.8;
}
function politicalFill(country, p) {
  if (country.kind === 'unexplored') return '#666c63';
  const group = WORLD.groups[p.group] || WORLD.groups.local;
  if (DEPENDENT_KINDS.includes(p.kind)) return mixColor(group.color, '#d8cfae', 0.45);
  if (p.group !== 'local' && p.group !== 'nations') return group.color;
  return mixColor('#d6c9a3', '#97794b', (hashString(country.name) % 41) / 100);
}

function modeColor(country) {
  const p = getProfile(country.name);
  if (country.kind === 'unexplored') return '#666c63';
  if (state.mode === 'political') return politicalFill(country, p);
  if (state.mode === 'formations') return p.formation.color;
  if (state.mode === 'production') return mix3('#5a4632', '#c98f2d', '#2e8b8b', p.dev / 100);
  if (state.mode === 'classes') return classPattern(dominantClass(p.classes));
  if (state.mode === 'institutions') return mix3('#7a4b45', '#d9a441', '#5e9c76', p.fit / 100);
  if (state.mode === 'contradictions') return mix3('#4e7a5e', '#d9a441', '#b03a2e', p.unrest / 100);
  if (state.mode === 'empire')
    return ['colony', 'company', 'client', 'vassal', 'tributary', 'partitioned', 'contested'].includes(p.kind)
      ? '#c25b33'
      : mixColor('#3e6f8e', '#c98f2d', p.dev / 100);
  return mix3('#4a5568', '#7fb3a5', '#d9c27a', (p.dev * 0.72 + p.capacity * 0.28) / 100);
}

const GRID_WIDTH = 1500;
const GRID_HEIGHT = 760;
const SVG_NS = 'http://www.w3.org/2000/svg';
const gridStats = {
  ownerDecodes: 0,
  politicalDecodes: 0,
  recolours: 0,
  decodeMs: 0,
  firstPaintMs: 0,
};
let ownerPix = null;
let landMask = null;
let gridReady = false;
let resolveGridReady = null;
const gridReadyPromise = new Promise((resolve) => {
  resolveGridReady = resolve;
});
let hoverOutline = null;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image load failed'));
    img.src = src;
  }).then(async (img) => {
    if (typeof img.decode === 'function') await img.decode();
    return img;
  });
}

let decodeCanvas = null;
let decodeContext = null;

function decodeScratchContext() {
  if (!decodeContext) {
    decodeCanvas = document.createElement('canvas');
    decodeCanvas.width = GRID_WIDTH;
    decodeCanvas.height = GRID_HEIGHT;
    decodeContext = decodeCanvas.getContext('2d', { willReadFrequently: true });
    decodeContext.imageSmoothingEnabled = false;
  }
  return decodeContext;
}

async function decodeSource(dataUrl) {
  if (typeof createImageBitmap === 'function') {
    try {
      const response = await fetch(dataUrl);
      return { bitmap: await createImageBitmap(await response.blob()), close: true };
    } catch {
      // fall back to the <img> decode path below
    }
  }
  return { bitmap: await loadImage(dataUrl), close: false };
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_STRIDE = GRID_WIDTH + 1;
const PNG_INFLATED_LENGTH = GRID_HEIGHT * PNG_STRIDE;

function pngBytesFromDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string' || dataUrl.indexOf('data:') !== 0) throw new Error('not a data url');
  const comma = dataUrl.indexOf(',');
  if (comma < 8) throw new Error('malformed data url');
  const binary = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function pngUint32(bytes, offset) {
  return (
    ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0
  );
}

function parsePalettePng(bytes) {
  if (bytes.length < 8) throw new Error('png too short');
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) throw new Error('png signature');
  }
  let offset = 8;
  let header = null;
  let palette = null;
  let transparency = null;
  let ended = false;
  const idat = [];
  while (offset + 12 <= bytes.length) {
    const length = pngUint32(bytes, offset);
    const type = String.fromCharCode(
      bytes[offset + 4],
      bytes[offset + 5],
      bytes[offset + 6],
      bytes[offset + 7],
    );
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) throw new Error('chunk bounds');
    const data = bytes.subarray(dataStart, dataEnd);
    offset = dataEnd + 4;
    if (type === 'IHDR') {
      if (header || length !== 13) throw new Error('ihdr');
      header = {
        width: pngUint32(data, 0),
        height: pngUint32(data, 4),
        bitDepth: data[8],
        colorType: data[9],
        compression: data[10],
        filter: data[11],
        interlace: data[12],
      };
    } else if (type === 'PLTE') {
      if (!header || palette || length === 0 || length % 3 !== 0 || length > 768) throw new Error('plte');
      palette = data;
    } else if (type === 'tRNS') {
      if (!palette || transparency) throw new Error('trns');
      transparency = data;
    } else if (type === 'IDAT') {
      if (!palette || !transparency) throw new Error('idat order');
      idat.push(data);
    } else if (type === 'IEND') {
      if (length !== 0) throw new Error('iend');
      ended = true;
      break;
    } else {
      throw new Error('unexpected chunk');
    }
  }
  if (!header || !palette || !transparency || !idat.length || !ended) throw new Error('png chunks');
  const { width, height, bitDepth, colorType, compression, filter, interlace } = header;
  if (
    width !== GRID_WIDTH ||
    height !== GRID_HEIGHT ||
    bitDepth !== 8 ||
    colorType !== 3 ||
    compression !== 0 ||
    filter !== 0 ||
    interlace !== 0
  )
    throw new Error('ihdr values');
  const entries = palette.length / 3;
  if (transparency.length !== entries) throw new Error('trns length');
  const compressed = new Uint8Array(idat.reduce((total, chunk) => total + chunk.length, 0));
  let cursor = 0;
  for (const chunk of idat) {
    compressed.set(chunk, cursor);
    cursor += chunk.length;
  }
  return { palette, transparency, entries, compressed };
}

async function decodePaletteOwner(dataUrl) {
  const { palette, transparency, entries, compressed } = parsePalettePng(pngBytesFromDataUrl(dataUrl));
  const inflated = new Uint8Array(
    await new Response(
      new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate')),
    ).arrayBuffer(),
  );
  if (inflated.length !== PNG_INFLATED_LENGTH) throw new Error('inflated length');
  const ownerPix = new Uint16Array(GRID_WIDTH * GRID_HEIGHT);
  const landMask = new Uint8Array(GRID_WIDTH * GRID_HEIGHT);
  for (let y = 0; y < GRID_HEIGHT; y++) {
    const row = y * PNG_STRIDE;
    if (inflated[row] !== 0) throw new Error('png filter');
    for (let x = 0; x < GRID_WIDTH; x++) {
      const paletteIndex = inflated[row + 1 + x];
      if (paletteIndex >= entries) throw new Error('palette index');
      const index = y * GRID_WIDTH + x;
      const alpha = paletteIndex < transparency.length ? transparency[paletteIndex] : 255;
      landMask[index] = alpha > 0 ? 1 : 0;
      const r = palette[paletteIndex * 3];
      const g = palette[paletteIndex * 3 + 1];
      const b = palette[paletteIndex * 3 + 2];
      ownerPix[index] = paletteIndex <= 1 || (r === 0 && g === 0 && b === 0) ? 0 : (r << 8) | g;
    }
  }
  return { ownerPix, landMask };
}

// Pure owner-PNG decode: never mutates the live arrays or counters.
async function decodeOwner(dataUrl) {
  const started = performance.now();
  try {
    if (
      typeof DecompressionStream === 'function' &&
      typeof Blob === 'function' &&
      typeof Response === 'function'
    ) {
      const direct = await decodePaletteOwner(dataUrl);
      return { ownerPix: direct.ownerPix, landMask: direct.landMask, ms: performance.now() - started };
    }
  } catch {
    // fall through to the bitmap/canvas decode below
  }
  const source = await decodeSource(dataUrl);
  const ctx = decodeScratchContext();
  ctx.clearRect(0, 0, GRID_WIDTH, GRID_HEIGHT);
  ctx.drawImage(source.bitmap, 0, 0, GRID_WIDTH, GRID_HEIGHT);
  if (source.close) source.bitmap.close();
  const { data } = ctx.getImageData(0, 0, GRID_WIDTH, GRID_HEIGHT, { colorSpace: 'srgb' });
  const pixels = new Uint16Array(GRID_WIDTH * GRID_HEIGHT);
  const mask = new Uint8Array(GRID_WIDTH * GRID_HEIGHT);
  for (let i = 0; i < pixels.length; i++) {
    if (data[i * 4 + 3] > 0) {
      mask[i] = 1;
      pixels[i] = (data[i * 4] << 8) | data[i * 4 + 1];
    }
  }
  return { ownerPix: pixels, landMask: mask, ms: performance.now() - started };
}

function gridAvailable() {
  return Boolean(WORLD.grid && WORLD.grid.political);
}

function sampleRaster(x, y) {
  if (!ownerPix || !landMask) return null;
  const gx = Math.floor(x);
  const gy = Math.floor(y);
  if (!Number.isFinite(gx) || !Number.isFinite(gy)) return null;
  if (gx < 0 || gy < 0 || gx >= GRID_WIDTH || gy >= GRID_HEIGHT) return null;
  const index = gy * GRID_WIDTH + gx;
  if (!landMask[index]) return null;
  const id = ownerPix[index];
  if (!id) return { id: 0, name: 'Unowned', land: true };
  const country = WORLD.countries[id - 1];
  return { id, name: country ? country.name : 'Unowned', land: true };
}

function ownerAt(x, y) {
  return sampleRaster(x, y);
}

function getGrid() {
  if (!WORLD.grid) return null;
  return {
    ...WORLD.grid,
    groups: WORLD.groups,
    countries: WORLD.countries.map((c) => ({ name: c.name, kind: c.kind, group: c.group })),
    land: WORLD.land,
    nations: WORLD.nations.map((n) => ({ name: n.name, d: n.d })),
  };
}

function ensureGridPattern() {
  if (!gridAvailable()) return false;
  const defs = els.map.querySelector('defs');
  if (!defs) return false;
  if (defs.querySelector('#ownershipGrid')) return true;
  const pattern = document.createElementNS(SVG_NS, 'pattern');
  pattern.setAttribute('id', 'ownershipGrid');
  pattern.setAttribute('patternUnits', 'userSpaceOnUse');
  pattern.setAttribute('width', String(GRID_WIDTH));
  pattern.setAttribute('height', String(GRID_HEIGHT));
  const image = document.createElementNS(SVG_NS, 'image');
  image.setAttribute('class', 'ownership-image');
  image.setAttribute('href', WORLD.grid.political);
  image.setAttribute('x', '0');
  image.setAttribute('y', '0');
  image.setAttribute('width', String(GRID_WIDTH));
  image.setAttribute('height', String(GRID_HEIGHT));
  image.setAttribute('preserveAspectRatio', 'none');
  image.setAttribute('image-rendering', 'pixelated');
  image.setAttribute('style', 'image-rendering:pixelated');
  pattern.appendChild(image);
  defs.appendChild(pattern);
  return true;
}

function rasterPointFromEvent(e) {
  const tile = e.target?.closest?.('.tile');
  if (tile && typeof tile.getScreenCTM === 'function') {
    const ctm = tile.getScreenCTM();
    if (ctm) {
      const point = els.map.createSVGPoint();
      point.x = e.clientX;
      point.y = e.clientY;
      const local = point.matrixTransform(ctm.inverse());
      return { x: local.x, y: local.y };
    }
  }
  const root = clientToViewBox(e.clientX, e.clientY);
  const tileW = WORLD.tileWidth;
  const m = Math.floor(root.x / tileW);
  const n = Math.floor(root.y / GRID_HEIGHT);
  let x = root.x - m * tileW;
  let y = root.y - n * GRID_HEIGHT;
  if ((m + n) % 2) {
    x = GRID_WIDTH - x;
    y = GRID_HEIGHT - y;
  }
  return { x, y };
}

function sampleAtEvent(e) {
  const point = rasterPointFromEvent(e);
  return sampleRaster(point.x, point.y);
}

function clearHoverOutline() {
  hoverOutline?.remove();
}

function setHoverOutline(tile, d) {
  if (!tile || !d) {
    clearHoverOutline();
    return;
  }
  if (!hoverOutline) {
    hoverOutline = document.createElementNS(SVG_NS, 'path');
    hoverOutline.setAttribute('id', 'hoverOutline');
    hoverOutline.setAttribute('class', 'hover-outline hoverOutline');
    hoverOutline.setAttribute('fill', 'none');
    hoverOutline.setAttribute('stroke', 'var(--brass)');
    hoverOutline.setAttribute('stroke-width', '1.3');
    hoverOutline.setAttribute('pointer-events', 'none');
  }
  hoverOutline.setAttribute('d', d);
  if (hoverOutline.parentNode !== tile) tile.appendChild(hoverOutline);
}

async function initGrid() {
  const grid = WORLD.grid;
  if (!grid) return;
  try {
    const decoded = await decodeOwner(grid.owners);
    gridStats.ownerDecodes += 1;
    gridStats.decodeMs = decoded.ms;
    ownerPix = decoded.ownerPix;
    landMask = decoded.landMask;
  } catch (error) {
    debugEvent('grid:error', { phase: 'owners', message: String(error?.message || error) });
  }
  if (!grid.political) return;
  try {
    await loadImage(grid.political);
    gridStats.politicalDecodes += 1;
  } catch (error) {
    debugEvent('grid:error', { phase: 'political', message: String(error?.message || error) });
  }
}

function buildMap() {
  document.getElementById('landClipPath')?.setAttribute('d', WORLD.land);
  ensureGridPattern();
  const oceans = WORLD.oceans
    .map(
      (o) =>
        `<text class="ocean-label" x="${o.x}" y="${o.y}" font-size="11" transform="rotate(${o.angle} ${o.x} ${o.y})">${o.name}</text>`,
    )
    .join('');
  const continents = WORLD.continents
    .map((c) => `<text class="continent-label" x="${c.x}" y="${c.y}">${c.name}</text>`)
    .join('');
  const capitals = WORLD.capitals
    .map(
      (c) =>
        `<g class="capital" data-capital="${c.country}" data-name="${c.name}"><circle class="capital-dot" cx="${c.x}" cy="${c.y}" r="${c.major ? 3.2 : 2.3}"/><text class="capital-label" x="${c.x + 6}" y="${c.y + 3}">${c.name}</text></g>`,
    )
    .join('');
  const routes = WORLD.routes
    .map((r, i) => {
      const mx = (r.a.x + r.b.x) / 2,
        my = Math.min(r.a.y, r.b.y) - Math.min(130, Math.abs(r.b.x - r.a.x) * 0.18) - 22;
      return `<path class="trade-route" data-route="${i}" d="M${r.a.x},${r.a.y} Q${mx},${my} ${r.b.x},${r.b.y}" stroke="${r.kind === 'atlantic' ? '#b08068' : r.kind === 'asian' ? '#789b94' : '#c2a76a'}"/>`;
    })
    .join('');
  const markup = `
    <path class="graticule" d="${WORLD.graticule}"/>
    <path class="land-base" d="${WORLD.land}"/>
    ${gridAvailable() ? `<path class="ownership" d="${WORLD.land}" fill="url(#ownershipGrid)"/>` : ''}
    <g class="country-layer" clip-path="url(#landClip)">
      ${WORLD.countries.map((c) => `<path class="country" data-name="${c.name}" d="${c.d}"/>`).join('')}
      ${WORLD.countries.map((c) => `<path class="status-overlay" data-name="${c.name}" d="${c.d}"/>`).join('')}
    </g>
    <g class="nation-layer" clip-path="url(#landClip)">
      ${WORLD.nations.map((n) => `<path class="nation" data-name="${n.name}" d="${n.d}"/>`).join('')}
    </g>
    <g class="relief-overlay" filter="url(#reliefSoft)">
      ${WORLD.relief.map((r, i) => `<path class="relief" data-shade="${i}" d="${r.d}"/>`).join('')}
      <path class="crest" d="${WORLD.crest}"/>
    </g>
    <path class="coast" d="${WORLD.coast}"/>
    <path class="ice" d="${WORLD.ice}"/>
    <g class="capitals">${capitals}</g>
    ${routes}
    ${oceans}
    ${continents}
  `;
  tileMarkup = markup;
  renderTiles(true);
}
let tileMarkup = '';
let tileKey = '';
const countryIndex = new Map(WORLD.countries.map((c) => [c.name, c]));
function computeTileWindow() {
  const W = WORLD.tileWidth;
  const H = 760;
  const marginX = state.view.w * 0.1;
  const marginY = state.view.h * 0.1;
  const x0 = state.view.x - marginX;
  const x1 = state.view.x + state.view.w + marginX;
  const y0 = state.view.y - marginY;
  const y1 = state.view.y + state.view.h + marginY;
  return {
    m0: Math.floor(x0 / W),
    m1: Math.ceil(x1 / W),
    n0: Math.floor(y0 / H),
    n1: Math.ceil(y1 / H),
  };
}
function renderTiles(force = false) {
  if (!tileMarkup) return;
  const { m0, m1, n0, n1 } = computeTileWindow();
  const key = `${m0}:${m1}:${n0}:${n1}`;
  if (!force && key === tileKey) return;
  tileKey = key;
  const W = WORLD.tileWidth;
  const H = 760;
  const cells = [];
  for (let n = n0; n <= n1; n++) for (let m = m0; m <= m1; m++) cells.push([m, n]);
  cells.sort((a, b) => a[0] * a[0] + a[1] * a[1] - (b[0] * b[0] + b[1] * b[1]) || a[1] - b[1] || a[0] - b[0]);
  const parts = cells.map(([m, n]) => {
    const angle = (m + n) % 2 ? 180 : 0;
    return `<g class="tile" transform="translate(${(m * W).toFixed(3)},${(n * H).toFixed(3)}) rotate(${angle},750,380)">${tileMarkup}</g>`;
  });
  els.tiles.innerHTML = parts.join('');
  updateMap();
}
function updateMap() {
  els.map.classList.toggle('mode-political', state.mode === 'political' && gridAvailable());
  document.querySelectorAll('.country').forEach((path) => {
    const c = countryIndex.get(path.dataset.name);
    if (!c) return;
    path.setAttribute('fill', modeColor(c));
    const selected = c.name === state.selected;
    path.style.fillOpacity = selected ? 0.92 : fillOpacityFor(state.mode);
    path.classList.toggle('selected', selected);
  });
  document.querySelectorAll('.nation').forEach((path) => {
    path.classList.toggle('selected', path.dataset.name === state.selected);
  });
  document.querySelectorAll('.status-overlay').forEach((path) => {
    const c = countryIndex.get(path.dataset.name);
    if (!c) return;
    const pattern = KIND_PATTERNS[c.kind];
    path.setAttribute('fill', pattern ? `url(#${pattern})` : 'transparent');
    if (c.kind === 'unexplored') {
      path.style.opacity = '1';
      path.style.fillOpacity = '0.65';
    } else {
      path.style.opacity =
        state.mode === 'political' || state.mode === 'formations' || state.mode === 'empire' ? '.34' : '0';
      path.style.fillOpacity = '';
    }
  });
  document.querySelectorAll('.capital-ring').forEach((ring) => ring.remove());
  const cap = WORLD.capitals.find((c) => c.country === state.selected);
  if (cap) {
    document.querySelectorAll('.capital').forEach((group) => {
      if (group.dataset.capital !== state.selected) return;
      const ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      ring.setAttribute('cx', cap.x);
      ring.setAttribute('cy', cap.y);
      ring.setAttribute('r', 8);
      ring.setAttribute('class', 'capital-ring');
      group.appendChild(ring);
    });
  }
  document
    .querySelectorAll('.trade-route')
    .forEach((r) => r.classList.toggle('active', state.mode === 'empire' || state.mode === 'infrastructure'));
  renderLegend();
  const plate = $('legendPlate');
  if (plate) plate.textContent = `${MODE_LABELS[state.mode]} · ${state.year}`;
}

const KIND_SWATCH_BASE = '#cfc5ad';
const KIND_SWATCH_INK = '#d1b578';
function kindSwatchStyle(kind, opacity) {
  const base = eff(KIND_SWATCH_BASE, opacity);
  const ink = mixColor(KIND_SWATCH_INK, base, 0.34);
  const dots = (size, radius) =>
    `background-color:${base};background-image:radial-gradient(circle, ${ink} ${radius}px, transparent ${radius + 0.4}px);background-size:${size}px ${size}px`;
  if (kind === 'sovereign') return `background:${base}`;
  if (kind === 'colony')
    return `background-color:${base};background-image:repeating-linear-gradient(32deg, transparent 0 3px, ${ink} 3px 5px)`;
  if (kind === 'company') return dots(5, 1);
  if (kind === 'client')
    return `background-color:${base};background-image:repeating-linear-gradient(0deg, transparent 0 3px, ${ink} 3px 4px)`;
  if (kind === 'vassal') return dots(6, 1);
  if (kind === 'tributary')
    return `background-color:${base};background-image:repeating-linear-gradient(0deg, transparent 0 2px, ${ink} 2px 4px)`;
  if (kind === 'partitioned' || kind === 'contested')
    return `background-color:${base};background-image:repeating-linear-gradient(45deg, transparent 0 2px, ${ink} 2px 3px)`;
  if (kind === 'unexplored')
    return `background-color:${base};background-image:repeating-linear-gradient(135deg, transparent 0 4px, ${ink} 4px 5px)`;
  return dots(5, 1);
}
const CLASS_PATTERN_COLORS = {
  workers: { base: '#bd7959', line: '#93573f', angle: 35 },
  coerced: { base: '#80627c', line: '#5f465c', angle: -35 },
};
function classSwatchStyle(key, opacity) {
  const pattern = CLASS_PATTERN_COLORS[key];
  if (!pattern) return `background:${eff(CLASS_COLORS[key], opacity)}`;
  const base = eff(pattern.base, opacity);
  const line = eff(pattern.line, opacity);
  return `background:repeating-linear-gradient(${pattern.angle}deg, ${line} 0 2px, ${base} 2px 7px)`;
}
function renderedDominantClasses() {
  const rendered = new Set();
  for (const c of WORLD.countries) {
    if (c.kind === 'unexplored') continue;
    rendered.add(dominantClass(getProfile(c.name).classes));
  }
  return Object.keys(CLASS_LABELS).filter((k) => rendered.has(k));
}
const GRADIENT_STOPS = {
  production: ['#5a4632', '#c98f2d', '#2e8b8b'],
  institutions: ['#7a4b45', '#d9a441', '#5e9c76'],
  contradictions: ['#4e7a5e', '#d9a441', '#b03a2e'],
  empire: ['#3e6f8e', mixColor('#3e6f8e', '#c98f2d', 0.5), '#c98f2d'],
  infrastructure: ['#4a5568', '#7fb3a5', '#d9c27a'],
};

function renderLegend() {
  const el = $('legendBody');
  let body = '';
  if (state.mode === 'political') {
    const groupRows = Object.entries(WORLD.groups)
      .filter(([key]) => key !== 'local' && key !== 'nations')
      .map(
        ([, group]) =>
          `<div class="legend-item"><span class="swatch" style="background:${eff(group.color, 0.9)}"></span>${group.label}</div>`,
      )
      .join('');
    const localChips = [0, 0.1, 0.2, 0.3, 0.4]
      .map(
        (t) =>
          `<span class="swatch" style="background:${eff(mixColor('#d6c9a3', '#97794b', t), 0.9)}"></span>`,
      )
      .join('');
    const brazilTint = eff(mixColor(WORLD.groups.portuguese.color, '#d8cfae', 0.45), 0.9);
    const brazilStyle = `background-color:${brazilTint};background-image:repeating-linear-gradient(32deg, transparent 0 3px, ${mixColor('#d1b578', brazilTint, 0.34)} 3px 5px)`;
    body = `<div class="legend-title">Political control, March 1804</div>
      <div class="legend-sub">Empire groups</div><div class="legend-items">${groupRows}</div>
      <div class="legend-sub">Sovereign &amp; independent states</div>
      <div class="legend-chip-row">${localChips}</div>
      <div class="legend-note">Warm tones · 41 deterministic steps</div>
      <div class="legend-sub">Status grammar</div>
      <div class="legend-note">Lighter tint + hatch = dependency of the colored power.</div>
      <div class="legend-item" style="margin-top:4px"><span class="swatch" style="${brazilStyle}"></span>e.g. Brazil — Portuguese dependency (tint + hatch)</div>
      <div class="legend-sub">De facto nations &amp; peoples</div>
      <div class="legend-items">
        <div class="legend-item"><span class="swatch dotted"></span>Dotted fill · dashed border</div>
        <div class="legend-item"><span class="line-key dashed"></span>Nominal / customary authority</div>
      </div>
      <div class="legend-sub">Unexplored</div>
      <div class="legend-items"><div class="legend-item"><span class="swatch" style="${kindSwatchStyle('unexplored', 0.9)}"></span>Unexplored territory</div></div>`;
  } else if (state.mode === 'formations') {
    body = `<div class="legend-title">Social formation</div><div class="legend-items">${Object.values(
      FORMATIONS,
    )
      .map(
        (f) =>
          `<div class="legend-item"><span class="swatch" style="background:${eff(f.color, 0.8)}"></span>${f.label}</div>`,
      )
      .join('')}</div>
      <div class="legend-sub">Political status</div><div class="legend-items">
        <div class="legend-item"><span class="swatch" style="${kindSwatchStyle('sovereign', 0.8)}"></span>Sovereign state</div>
        <div class="legend-item"><span class="swatch" style="${kindSwatchStyle('colony', 0.8)}"></span>Colony</div>
        <div class="legend-item"><span class="swatch" style="${kindSwatchStyle('company', 0.8)}"></span>Company rule</div>
        <div class="legend-item"><span class="swatch" style="${kindSwatchStyle('client', 0.8)}"></span>Client state</div>
        <div class="legend-item"><span class="swatch" style="${kindSwatchStyle('vassal', 0.8)}"></span>Vassal</div>
        <div class="legend-item"><span class="swatch" style="${kindSwatchStyle('tributary', 0.8)}"></span>Tributary</div>
        <div class="legend-item"><span class="swatch" style="${kindSwatchStyle('contested', 0.8)}"></span>Partitioned / contested</div>
        <div class="legend-item"><span class="swatch" style="${kindSwatchStyle('unexplored', 0.8)}"></span>Unexplored</div>
      </div>
      <div class="legend-sub">De facto nations &amp; peoples</div><div class="legend-items">
        <div class="legend-item"><span class="swatch dotted"></span>Dotted fill · dashed border</div>
        <div class="legend-item"><span class="line-key dashed"></span>Nominal / customary authority</div>
      </div>`;
  } else if (state.mode === 'classes') {
    body = `<div class="legend-title">Dominant class position</div><div class="legend-items">${renderedDominantClasses()
      .map(
        (k) =>
          `<div class="legend-item"><span class="swatch" style="${classSwatchStyle(k, 0.8)}"></span>${CLASS_LABELS[k]}</div>`,
      )
      .join('')}</div>`;
  } else {
    const labels = {
      production: 'Productive development',
      institutions: 'Institutional fit',
      contradictions: 'Contradiction pressure',
      empire: 'Imperial incorporation',
      infrastructure: 'Infrastructure & capacity',
    };
    const ends = {
      production: ['Subsistence', 'Industrial'],
      institutions: ['Closed / coercive', 'Open / integrated'],
      contradictions: ['Low pressure', 'Crisis'],
      empire: ['Core', 'Extractive periphery'],
      infrastructure: ['Weak', 'Dense'],
    };
    const [low, high] = ends[state.mode] || ['Low', 'High'];
    const [a, b, c] = GRADIENT_STOPS[state.mode];
    const chips = [0, 0.25, 0.5, 0.75, 1]
      .map((t) => `<span class="swatch" style="background:${eff(mix3(a, b, c, t), 0.8)}"></span>`)
      .join('');
    const extra =
      state.mode === 'empire'
        ? `<div class="legend-items" style="margin-top:6px"><div class="legend-item"><span class="swatch" style="background:${eff('#c25b33', 0.8)}"></span>Colonial / dependent incorporation</div></div>`
        : '';
    body = `<div class="legend-title">${labels[state.mode]}</div><div class="legend-chip-row">${chips}</div><div class="legend-scale"><span>${low}</span><span>${high}</span></div>${extra}<div class="legend-sub">Reading the plate</div><div class="legend-items"><div class="legend-item"><span class="line-key"></span>Political control</div><div class="legend-item"><span class="line-key dashed"></span>Imperial / frontier reach</div><div class="legend-item"><span class="swatch dotted"></span>De facto nations</div></div>`;
  }
  el.innerHTML = body;
}

function setLegendCollapsed(collapsed) {
  const el = $('mapLegend');
  const toggle = $('legendToggle');
  const next = Boolean(collapsed);
  state.legendCollapsed = next;
  el.classList.toggle('collapsed', next);
  toggle.setAttribute('aria-expanded', String(!next));
  toggle.title = next ? 'Expand key' : 'Collapse key';
  toggle.textContent = next ? '▸' : '▾';
}

function stackBar(classes) {
  return `<div class="stack-bar">${Object.entries(classes)
    .map(
      ([k, v]) =>
        `<span class="stack-seg" title="${CLASS_LABELS[k]} ${pct(v)}" style="width:${v}%;background:${CLASS_COLORS[k]}"></span>`,
    )
    .join('')}</div>`;
}
function classLegend(classes) {
  return `<div class="class-legend">${Object.entries(classes)
    .sort((a, b) => b[1] - a[1])
    .map(
      ([k, v]) =>
        `<div class="class-row"><span class="dot" style="background:${CLASS_COLORS[k]}"></span>${CLASS_LABELS[k]}<span class="value">${pct(v)}</span></div>`,
    )
    .join('')}</div>`;
}
function meter(label, value) {
  return `<div class="meter-row"><span>${label}</span><div class="meter"><div class="meter-fill" style="width:${clamp(value)}%"></div></div><span class="num">${Math.round(value)}</span></div>`;
}
function statTable(rows) {
  return `<table class="data-table"><thead><tr><th>Item</th><th class="right">Value</th></tr></thead><tbody>${rows.map(([a, b]) => `<tr><td>${a}</td><td class="right">${b}</td></tr>`).join('')}</tbody></table>`;
}
function metricStrip(items) {
  return `<div class="metric-strip">${items.map(([label, value, delta]) => `<div class="metric-cell"><div class="label">${label}</div><div class="value">${value}</div><div class="delta">${delta}</div></div>`).join('')}</div>`;
}

function ledgerTable(p) {
  const revenue = p.gdp * (0.07 + p.capacity * 0.0011),
    debt = p.gdp * (0.22 + (100 - p.dev) * 0.007),
    balance = p.gdp * (p.dev - 52) * 0.0014,
    army = Math.round(p.pop * p.capacity * 0.075);
  return statTable([
    ['Treasury revenue', revenue.toFixed(2)],
    ['Debt / GDP', `${Math.round((debt / p.gdp) * 100)}%`],
    ['Budget balance', `${balance >= 0 ? '+' : ''}${balance.toFixed(2)}`],
    ['Tariff average', `${Math.round(8 + (100 - p.dev) * 0.16)}%`],
    ['Army strength', `${army}k`],
    ['Unrest index', Math.round(p.unrest)],
  ]);
}
function fiscalTable(p) {
  const revenue = 7 + p.capacity * 0.11,
    spending = revenue + (p.dev - 52) * 0.025;
  return statTable([
    ['Tax burden', pct(revenue)],
    ['Expenditure', pct(spending)],
    ['Operating balance', `${revenue - spending >= 0 ? '+' : ''}${(revenue - spending).toFixed(1)}%`],
    ['Debt service', pct(2.1 + (100 - p.dev) * 0.06)],
    ['Trade balance', `${((p.dev - 50) * 0.18).toFixed(1)}%`],
    ['Urban market', pct(p.urban)],
  ]);
}
function incomeTable(classes) {
  const mult = {
    landowners: 3.2,
    merchants: 2.9,
    bureaucrats: 1.9,
    artisans: 1.15,
    workers: 0.82,
    peasants: 0.54,
    coerced: 0.12,
    pastoral: 0.45,
  };
  const weighted = Object.entries(classes).map(([k, v]) => [k, v * mult[k]]),
    total = weighted.reduce((s, x) => s + x[1], 0);
  return `<table class="data-table"><thead><tr><th>Class</th><th>Population</th><th class="right">Income</th></tr></thead><tbody>${weighted
    .sort((a, b) => b[1] - a[1])
    .map(
      ([k, v]) =>
        `<tr><td>${CLASS_LABELS[k]}</td><td>${pct(classes[k])}</td><td class="right">${pct((v / total) * 100)}</td></tr>`,
    )
    .join('')}</tbody></table>`;
}
function institutionTable(p) {
  const high = p.dev > 58,
    mid = p.dev > 38;
  return statTable([
    ['Suffrage', high ? 'Property-based' : mid ? 'Restricted' : 'Closed'],
    ['Property regime', high ? 'Commercial' : mid ? 'Mixed' : 'Customary'],
    ['Labor law', high ? 'Contract' : mid ? 'Regulated' : 'Coercive'],
    ['Press', high ? 'Licensed' : 'Restricted'],
    ['Local administration', p.capacity > 60 ? 'Salaried' : 'Indirect'],
    ['Established religion', p.legitimacy > 55 ? 'Yes' : 'Contested'],
    ['Recognition', p.recognition],
    ['Institutional fit', Math.round(p.fit)],
  ]);
}
function organizationRows(name, p) {
  const orgs =
    p.archetype === 'industrial'
      ? [
          ['Industrial employers', p.capacity * 0.8, '#927052'],
          ['Wage-labor associations', p.dev * 0.62, '#bd7959'],
          ['Commercial intermediaries', p.urban * 1.3, '#5d8386'],
          ['Administrative elite', p.capacity * 0.7, '#78839a'],
        ]
      : [
          ['Landed elites', p.capacity * 0.85, '#927052'],
          ['Peasant communities', 65 - p.urban, '#929d69'],
          ['Merchant networks', p.dev * 0.9, '#5d8386'],
          ['Colonial / state officials', p.capacity * 0.75, '#78839a'],
        ];
  return orgs
    .map(
      ([label, value, color]) =>
        `<div class="coalition-row"><span class="coalition-name">${label}</span><div class="coalition-bar"><span style="width:${clamp(value)}%;background:${color}"></span></div><span class="num">${Math.round(clamp(value))}</span></div>`,
    )
    .join('');
}
function sectorRows(name) {
  const p = getProfile(name),
    industrial = p.dev > 58,
    agrarian = p.urban < 18;
  const sectors = industrial
    ? [
        ['Textiles', 30 + p.dev * 0.15],
        ['Machinery', 18 + p.dev * 0.12],
        ['Food processing', 17],
        ['Commerce & services', 22],
        ['Agriculture', 18],
      ]
    : agrarian
      ? [
          ['Subsistence agriculture', 45],
          ['Commercial crops', 20],
          ['Handicrafts', 14],
          ['Commerce', 11],
          ['Extraction', 10],
        ]
      : [
          ['Agriculture', 32],
          ['Handicrafts', 18],
          ['Food processing', 15],
          ['Commerce & services', 22],
          ['Extraction', 13],
        ];
  return `<table class="data-table"><thead><tr><th>Sector</th><th>Output share</th><th class="right">Structure</th></tr></thead><tbody>${sectors.map(([label, value]) => `<tr><td>${label}</td><td class="bar-cell"><div class="sector-bar"><span style="width:${Math.min(100, value)}%"></span></div></td><td class="right">${Math.round(value)}%</td></tr>`).join('')}</tbody></table>`;
}
function productionMethods(p) {
  const rows =
    p.archetype === 'industrial'
      ? [
          ['Artisan workshop', 'Low', 'High', 'Independent', 'High autonomy'],
          ['Factory system', 'Medium', 'High', 'Capitalist', 'Concentrated labor'],
          ['Mechanized factory', 'High', 'Medium', 'Capitalist', 'Deskilling / organization'],
          ['Cooperative mill', 'Medium', 'Medium', 'Collective', 'High morale'],
        ]
      : p.archetype === 'plantation'
        ? [
            ['Peasant smallholding', 'Low', 'High', 'Household', 'Autonomous'],
            ['Plantation estate', 'High', 'Low', 'Planter', 'Coerced labor'],
            ['Sharecropping', 'Medium', 'Medium', 'Landlord', 'Debt dependence'],
            ['State plantation', 'High', 'Low', 'State', 'Bureaucratic control'],
          ]
        : [
            ['Subsistence cultivation', 'Low', 'High', 'Household', 'Customary'],
            ['Commercial estate', 'Medium', 'Medium', 'Landowner', 'Rent extraction'],
            ['Mechanized agriculture', 'High', 'Low', 'Capitalist', 'Labor displacement'],
            ['Cooperative farm', 'Medium', 'Medium', 'Collective', 'Shared surplus'],
          ];
  return `<table class="data-table"><thead><tr><th>Method</th><th>Output</th><th>Labor</th><th>Ownership</th><th>Social relation</th></tr></thead><tbody>${rows.map((r) => `<tr class="method-row" data-method="${r[0]}">${r.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
function contradictionCard(p, full = false) {
  const [thesis, antithesis, note] = p.principalContradiction;
  return `<div class="contradiction-card"><div class="contradiction-top"><div class="contradiction-name">${thesis} ↔ ${antithesis}</div><div class="severity">${p.unrest > 65 ? 'Antagonistic' : p.unrest > 42 ? 'Intensifying' : 'Contained'}</div></div><div class="contradiction-meta">${note}</div>${full ? `<div class="resolution-list"><button class="resolution" data-resolution="Reform">Reform · institutional adaptation</button><button class="resolution" data-resolution="Co-optation">Co-optation · absorb leadership</button><button class="resolution" data-resolution="Repression">Repression · coercive capacity</button><button class="resolution" data-resolution="Rupture">Rupture · revolutionary crisis</button></div>` : ''}</div>`;
}
function worldPositionTable(p) {
  return statTable([
    ['World-economic position', p.worldPosition],
    ['Imperial / legal status', KIND_LABELS[p.kind] || p.kind],
    ['Recognition', p.recognition],
    ['Primary export', exportFor(p)],
    ['Foreign capital share', `${Math.round((100 - p.dev) * 0.42)}%`],
    ['Terms of trade', p.dev > 58 ? 'Stable / improving' : 'Exposed'],
  ]);
}
function exportFor(p) {
  return p.archetype === 'industrial'
    ? 'Manufactures'
    : p.archetype === 'plantation'
      ? 'Cash crops'
      : p.archetype === 'pastoral'
        ? 'Livestock / hides'
        : 'Agricultural staples';
}
function orderPreview() {
  const method = state.pendingMethod,
    resolution = state.pendingResolution;
  return `<div class="order-preview"><div class="eyebrow">Pending intervention</div><h3>${method}</h3>${effectGrid(
    [
      ['Output', method === 'Mechanized factory' ? '+24%' : '+8%'],
      ['Capital', '£1.2m'],
      ['Artisan employment', '−8%'],
      ['Wage employment', '+11%'],
      ['Ownership concentration', '+0.14'],
      ['Worker organization', '+6'],
      ['Contradiction pressure', '+0.08'],
      ['Legitimacy', '−2'],
    ],
  )}<div class="section-head" style="margin-top:15px"><div class="section-title">Resolution path</div></div><select class="nation-select" id="resolutionSelect">${['Factory legislation', 'Land reform', 'Co-optation', 'Repression', 'Revolutionary rupture'].map((x) => `<option ${x === resolution ? 'selected' : ''}>${x}</option>`).join('')}</select></div>`;
}
function effectGrid(items) {
  return `<div class="effect-grid">${items.map(([a, b]) => `<div class="effect"><span>${a}</span><strong>${b}</strong></div>`).join('')}</div>`;
}

function renderDossier() {
  const p = getProfile(state.selected),
    group = WORLD.groups[p.group];
  $('dossierTitle').textContent = state.selected;
  $('dossierGroup').textContent = group.label;
  $('dossierSwatch').style.background = group.color;
  $('dossierKicker').textContent = state.selected === state.player ? 'Player nation' : 'Foreign dossier';
  $('dossierYear').textContent = state.year;
  els.dossier.classList.toggle('foreign', state.selected !== state.player);
  $('statOutput').textContent = p.gdp.toFixed(2);
  $('statSurplus').textContent = pct(p.ownerSurplus);
  $('statCapacity').textContent = Math.round(p.capacity);
  $('statPressure').textContent = Math.round(p.unrest);
  $('nationSelect').value = state.selected;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === state.tab));
  els.dossierBody.classList.toggle(
    'two-column',
    (state.panel === 'wide' || state.panel === 'full') && state.tab === 'overview',
  );
  let content = '';
  if (state.tab === 'overview') {
    content = `${state.visibleModules.ledger ? `<div class="section"><div class="section-head"><div class="section-title">State ledger</div><div class="section-note">${dateLabel()}</div></div>${ledgerTable(p)}</div>` : ''}
      ${state.visibleModules.classes ? `<div class="section"><div class="section-head"><div class="section-title">Class composition</div><div class="section-note">share of population</div></div>${stackBar(p.classes)}${classLegend(p.classes)}</div>` : ''}
      ${state.visibleModules.contradiction ? `<div class="section"><div class="section-head"><div class="section-title">Principal contradiction</div><div class="section-note">pressure ${Math.round(p.unrest)}</div></div>${contradictionCard(p)}</div>` : ''}
      ${state.visibleModules.world ? `<div class="section"><div class="section-head"><div class="section-title">World position</div></div>${worldPositionTable(p)}</div>` : ''}
      ${state.panel === 'wide' || state.panel === 'full' ? `<div class="section"><div class="section-head"><div class="section-title">Surplus & ownership</div></div>${meter('Owner surplus', p.ownerSurplus)}${meter('Labor share', 100 - p.ownerSurplus)}${meter('State extraction', 7 + p.capacity * 0.11)}</div><div class="section"><div class="section-head"><div class="section-title">Organized interests</div></div>${organizationRows(state.selected, p)}</div><div class="section"><div class="section-head"><div class="section-title">Institutional condition</div></div>${meter('State capacity', p.capacity)}${meter('Legitimacy', p.legitimacy)}${meter('Institutional fit', p.fit)}</div>` : ''}`;
  } else if (state.tab === 'base') {
    content = `<div class="section"><div class="section-head"><div class="section-title">Class composition</div><div class="section-note">${formatPop(p.pop)} people</div></div>${stackBar(p.classes)}${classLegend(p.classes)}</div>
      <div class="section"><div class="section-head"><div class="section-title">Income distribution</div><div class="section-note">share of national income</div></div>${incomeTable(p.classes)}</div>
      <div class="section"><div class="section-head"><div class="section-title">Production methods</div></div>${productionMethods(p)}</div>
      <div class="section"><div class="section-head"><div class="section-title">Ownership & surplus</div></div>${meter('Owner surplus', p.ownerSurplus)}${meter('Worker income share', 100 - p.ownerSurplus)}${meter('State extraction', 7 + p.capacity * 0.11)}</div>`;
  } else if (state.tab === 'superstructure') {
    content = `<div class="section"><div class="section-head"><div class="section-title">Institutional order</div></div>${institutionTable(p)}</div>
      <div class="section"><div class="section-head"><div class="section-title">Organized interests</div><div class="section-note">influence index</div></div>${organizationRows(state.selected, p)}</div>
      <div class="section"><div class="section-head"><div class="section-title">State & society</div></div>${meter('State capacity', p.capacity)}${meter('Legitimacy', p.legitimacy)}${meter('Institutional fit', p.fit)}</div>`;
  } else if (state.tab === 'contradictions') {
    content = `<div class="section"><div class="section-head"><div class="section-title">Contradiction register</div><div class="section-note">principal / secondary</div></div>${contradictionCard(p, true)}
      <div class="contradiction-card"><div class="contradiction-top"><div class="contradiction-name">Formal rights ↔ material dependence</div><div class="severity">Secondary</div></div><div class="contradiction-meta">Legal standing remains uneven across class, gender, caste, race, and colonial status.</div></div>
      <div class="contradiction-card"><div class="contradiction-top"><div class="contradiction-name">Accumulation ↔ social reproduction</div><div class="severity">Secondary</div></div><div class="contradiction-meta">Wages, housing, food, and care must reproduce labor power while claims on surplus increase.</div></div></div>`;
  } else if (state.tab === 'world') {
    content = `<div class="section"><div class="section-head"><div class="section-title">World-economic position</div></div>${worldPositionTable(p)}</div>
      <div class="section"><div class="section-head"><div class="section-title">External accounts</div></div>${statTable(
        [
          ['Manufactures share', `${Math.round(p.dev * 0.65)}%`],
          ['Primary goods share', `${Math.round(100 - p.dev * 0.65)}%`],
          ['Capital export', p.dev > 60 ? 'Expanding' : 'Limited'],
          ['Profit repatriation', ['colony', 'company'].includes(p.kind) ? 'High' : 'Moderate'],
          ['Market access', p.dev > 60 ? 'Broad' : 'Constrained'],
        ],
      )}</div>`;
  }
  els.dossierBody.innerHTML = content;
}

const TAG_SCREENS = {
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
function queueEvents(screen) {
  return state.events
    .filter((e) => TAG_SCREENS[e.tag] === screen)
    .slice()
    .reverse()
    .slice(0, 6);
}
function queueMarkup(screen) {
  const events = queueEvents(screen);
  if (!events.length) return '<aside class="desk-queue empty">No pending decisions in this domain</aside>';
  return `<aside class="desk-queue">${events
    .map(
      (e) =>
        `<div class="desk-chip"><span class="desk-chip-date">${e.date}</span><span class="desk-chip-title">${e.title}</span><span class="desk-chip-tag">${e.tag}</span></div>`,
    )
    .join('')}</aside>`;
}

function renderWorkbench() {
  const config = SCREENS[state.screen];
  if (!config) return;
  if (!config.sections.includes(state.workbenchSection)) state.workbenchSection = config.sections[0];
  els.workbenchIndex.innerHTML = `<div class="index-kicker">${config.title}</div>${config.sections.map((s, i) => `<button class="index-item ${s === state.workbenchSection ? 'active' : ''}" data-section="${s}"><span>${s}</span><span class="num">${String(i + 1).padStart(2, '0')}</span></button>`).join('')}`;
  els.workbenchContent.innerHTML = `<div class="workbench-head"><div><div class="eyebrow">${config.title}</div><h2>${state.workbenchSection}</h2></div><div class="workbench-head-tools"><div class="aside">United Kingdom<br>${dateLabel()}</div><button class="icon-btn" id="splitToggle" type="button" aria-pressed="${state.split}" title="Toggle split view">◫</button><button class="icon-btn" id="closeWorkbench" type="button" aria-label="Close workbench">✕</button></div></div>${queueMarkup(state.screen)}${workbenchBody(state.workbenchSection)}`;
  applyLayout();
}
function workbenchBody(section) {
  const p = getProfile(state.player);
  if (section === 'Political formations')
    return `${metricStrip([
      ['Sovereign states', '42', 'stylized'],
      ['Colonial territories', '31', 'company / crown'],
      ['Contested zones', '7', 'frontier / partition'],
    ])}<div class="section-head"><div class="section-title">Cartographic grammar</div></div><div class="data-table"><tbody><tr><td>Fill tint</td><td>Dominant social formation</td></tr><tr><td>Border ink</td><td>Political control and administrative reach</td></tr><tr><td>Interior pattern</td><td>Political status: colony, company, client, vassal, tributary, partitioned or contested, unexplored</td></tr><tr><td>Dotted / dashed layer</td><td>De facto nations and peoples</td></tr><tr><td>Place names</td><td>Hover-only; oceans and continents alone are labelled</td></tr></tbody></div>`;
  if (section === 'Relations of production')
    return `${metricStrip([
      ['Owner surplus', pct(p.ownerSurplus), 'distribution'],
      ['Wage share', pct(100 - p.ownerSurplus), 'labor'],
      ['State extraction', pct(7 + p.capacity * 0.11), 'fiscal'],
    ])}<div class="section-head"><div class="section-title">Production methods</div></div>${productionMethods(p)}`;
  if (section === 'Class formation')
    return `<div class="section-head"><div class="section-title">Class composition</div><div class="section-note">United Kingdom</div></div>${stackBar(p.classes)}${classLegend(p.classes)}<div class="section-head" style="margin-top:20px"><div class="section-title">Income distribution</div></div>${incomeTable(p.classes)}`;
  if (section === 'Institutions')
    return `<div class="section-head"><div class="section-title">Institutional order</div></div>${institutionTable(p)}<div class="section-head" style="margin-top:20px"><div class="section-title">Capacity & fit</div></div>${meter('State capacity', p.capacity)}${meter('Legitimacy', p.legitimacy)}${meter('Institutional fit', p.fit)}`;
  if (section === 'Contradiction pressure')
    return `${metricStrip([
      ['Principal pressure', Math.round(p.unrest), 'rising'],
      ['Antagonistic', p.unrest > 65 ? 'Yes' : 'No', 'class relations'],
      ['Institutional fit', Math.round(p.fit), 'material–legal'],
    ])}<div class="section-head"><div class="section-title">Principal contradiction</div></div>${contradictionCard(p, true)}`;
  if (section === 'Imperial economy')
    return `${metricStrip([
      ['Colonial trade', 'Active', 'imperial circuits'],
      ['Capital export', '£42m', 'illustrative'],
      ['Terms of trade', '+3.1%', 'manufactures'],
    ])}<div class="section-head"><div class="section-title">Imperial circuits</div></div>${statTable([
      ['Bengal Presidency (East India Company)', 'Textiles / revenue', 'Company rule'],
      ['Jamaica & Trinidad and Tobago', 'Sugar / enslaved labor', 'Colonial'],
      ['Upper Canada & Lower Canada', 'Furs / timber', 'Colonial'],
      ['New South Wales', 'Convicts / pastoral', 'Colonial'],
      ['Ceylon', 'Cinnamon / ports', 'Crown colony'],
    ])}`;
  if (section === 'Productive forces')
    return `${metricStrip([
      ['Development', Math.round(p.dev), 'productive capacity'],
      ['Infrastructure', Math.round(p.dev * 0.72 + p.capacity * 0.28), 'network'],
      ['Urban market', pct(p.urban), 'concentration'],
    ])}<div class="section-head"><div class="section-title">Output by sector</div></div>${sectorRows(state.player)}`;
  if (section === 'Fiscal base')
    return `${metricStrip([
      ['Revenue', (p.gdp * (0.07 + p.capacity * 0.0011)).toFixed(2), 'treasury'],
      ['Debt / GDP', `${Math.round((0.22 + (100 - p.dev) * 0.007) * 100)}%`, 'claims'],
      ['Budget balance', `${((p.dev - 52) * 0.14).toFixed(1)}%`, 'annual'],
    ])}<div class="section-head"><div class="section-title">Public accounts</div></div>${fiscalTable(p)}`;
  if (section === 'Administration')
    return `${metricStrip([
      ['State capacity', Math.round(p.capacity), 'reach'],
      ['Salaried officials', `${Math.round(p.pop * p.capacity * 0.012)}k`, 'bureaucracy'],
      ['Tax collection', pct(58 + p.capacity * 0.35), 'effective'],
    ])}<div class="section-head"><div class="section-title">Administrative structure</div></div>${statTable([
      ['Central ministry', 'Strong', 'Fiscal extraction'],
      ['Local government', 'Indirect', 'Landowner mediation'],
      ['Colonial administration', 'Company / crown', 'Extractive'],
      ['Legal codification', 'Partial', 'Customary pluralism'],
    ])}`;
  if (section === 'Coercive capacity')
    return `${metricStrip([
      ['Army', `${Math.round(p.pop * p.capacity * 0.075)}k`, 'regulars'],
      ['Navy', '112', 'vessels'],
      ['Internal security', pct(p.capacity * 0.8), 'reach'],
    ])}<div class="section-head"><div class="section-title">Coercive instruments</div></div>${statTable([
      ['Standing army', 'Regular / volunteer', 'Class composition'],
      ['Militia', 'Local', 'Landholding bias'],
      ['Colonial troops', 'Recruited', 'Imperial extraction'],
      ['Police', 'Municipal', 'Urban order'],
    ])}`;
  if (section === 'Recognition & sovereignty')
    return `<div class="section-head"><div class="section-title">Sovereign status</div></div>${statTable([
      ['Legal status', KIND_LABELS[p.kind] || p.kind],
      ['Recognition', p.recognition],
      ['Sovereign claims', 'Britain, Ireland & the colonial empire'],
      ['International legal order', 'Balance of power'],
      ['Dynastic legitimacy', 'Mixed'],
    ])}`;
  if (section === 'Production methods')
    return `<div class="section-head"><div class="section-title">Available methods</div><div class="section-note">select to preview</div></div>${productionMethods(p)}<div class="section-head" style="margin-top:20px"><div class="section-title">Class effects</div></div>${organizationRows(state.player, p)}<div class="section-head" style="margin-top:20px"><div class="section-title">Intervention preview</div></div>${orderPreview()}`;
  if (section === 'Ownership')
    return `${metricStrip([
      ['Owner surplus', pct(p.ownerSurplus), 'distribution'],
      ['Land concentration', '62', 'index'],
      ['Corporate ownership', '38', 'index'],
    ])}<div class="section-head"><div class="section-title">Ownership structure</div></div>${statTable([
      ['Industrial capital', 'Private / joint-stock', 'Concentrated'],
      ['Agricultural land', 'Landowner / tenant', 'Uneven'],
      ['Commercial infrastructure', 'Private / municipal', 'Mixed'],
      ['Colonial assets', 'Company / crown', 'Extractive'],
    ])}`;
  if (section === 'Infrastructure')
    return `<div class="section-head"><div class="section-title">Network capacity</div></div>${statTable([
      ['Roads', 'Moderate', 'Rural access'],
      ['Canals', 'Dense', 'Industrial districts'],
      ['Railways', 'Early', 'Regional'],
      ['Ports', 'Extensive', 'Imperial trade'],
      ['Telegraph', 'Absent', 'Pre-electric'],
    ])}`;
  if (section === 'Technology')
    return `<div class="section-head"><div class="section-title">Productive knowledge</div></div>${statTable([
      ['Steam power', 'Diffusing', 'Factories / mines'],
      ['Machine tools', 'Emerging', 'Mechanization'],
      ['Agricultural chemistry', 'Early', 'Soil productivity'],
      ['Medicine', 'Limited', 'Public health'],
    ])}`;
  if (section === 'Interventions')
    return `${orderPreview()}<div class="section-head" style="margin-top:20px"><div class="section-title">Constraints</div></div>${statTable(
      [
        ['Capital available', '£1.4m', 'Treasury / credit'],
        ['Construction capacity', 'Moderate', 'Industrial districts'],
        ['Labor availability', 'High', 'Rural migration'],
        ['Political support', 'Contested', 'Class coalition'],
      ],
    )}`;
  if (section === 'Class structure')
    return `${stackBar(p.classes)}${classLegend(p.classes)}<div class="section-head" style="margin-top:20px"><div class="section-title">Objective position / organization</div></div>${statTable(
      [
        ['Wage workers', pct(p.classes.workers), 'Organization ' + Math.round(p.dev * 0.62)],
        ['Peasants', pct(p.classes.peasants), 'Community networks'],
        ['Artisans', pct(p.classes.artisans), 'Guild / trade ties'],
        ['Landowners', pct(p.classes.landowners), 'High organization'],
      ],
    )}`;
  if (section === 'Income & wealth')
    return `${incomeTable(p.classes)}<div class="section-head" style="margin-top:20px"><div class="section-title">Wealth distribution</div></div>${meter('Top 5%', 58 + p.dev * 0.12)}${meter('Middle strata', 25 + p.urban * 0.2)}${meter('Laboring population', 100 - (58 + p.dev * 0.12) - (25 + p.urban * 0.2))}`;
  if (section === 'Organization')
    return `${organizationRows(state.player, p)}<div class="section-head" style="margin-top:20px"><div class="section-title">Organizational form</div></div>${statTable(
      [
        ['Unions', 'Early / local', 'Workplace embedded'],
        ['Mutual aid', 'Growing', 'Social reproduction'],
        ['Political societies', 'Restricted', 'Repression exposure'],
        ['Employer associations', 'Strong', 'Capital coordination'],
      ],
    )}`;
  if (section === 'Social reproduction')
    return `${metricStrip([
      ['Literacy', pct(p.literacy), 'adult'],
      ['Urbanization', pct(p.urban), 'share'],
      ['Food burden', pct(32 + p.urban * 0.15), 'worker budget'],
    ])}<div class="section-head"><div class="section-title">Reproduction conditions</div></div>${statTable([
      ['Housing', 'Overcrowded', 'Industrial towns'],
      ['Sanitation', 'Limited', 'Public health'],
      ['Education', 'Uneven', 'Class / gender'],
      ['Unpaid care', 'High', 'Household labor'],
    ])}`;
  if (section === 'Mobility')
    return `<div class="section-head"><div class="section-title">Class transitions</div></div>${statTable([
      ['Peasant → wage labor', pct(p.urban * 0.35), 'rural migration'],
      ['Artisan → worker', pct(p.dev * 0.22), 'mechanization'],
      ['Worker → salaried', pct(p.literacy * 0.18), 'education'],
      ['Merchant → industrial', pct(p.dev * 0.16), 'accumulation'],
    ])}`;
  if (section === 'Property & labor')
    return `<div class="section-head"><div class="section-title">Current legal order</div></div>${institutionTable(p)}<div class="section-head" style="margin-top:20px"><div class="section-title">Proposed legislation</div></div>${statTable(
      [
        ['Factory legislation', 'Restrict hours', 'Cost / legitimacy'],
        ['Land reform', 'Transfer tenure', 'Elite resistance'],
        ['Collective bargaining', 'Recognize unions', 'Class power'],
        ['Nationalization', 'State ownership', 'Capacity requirement'],
      ],
    )}`;
  if (section === 'Law & representation')
    return `<div class="section-head"><div class="section-title">Representation</div></div>${statTable([
      ['Suffrage', institutionValue(p, 'Suffrage'), 'property / gender'],
      ['Parliament', 'Land / capital weighted', 'elite mediation'],
      ['Local office', 'Indirect', 'landed influence'],
      ['Colonial representation', 'Absent', 'imperial subjects'],
    ])}`;
  if (section === 'Hegemony')
    return `${meter('Legitimacy', p.legitimacy)}${meter('Education reach', p.literacy)}${meter('Press development', p.dev * 0.55)}<div class="section-head" style="margin-top:20px"><div class="section-title">Institutions of common sense</div></div>${statTable(
      [
        ['Church', 'Strong', 'moral order'],
        ['Schools', 'Uneven', 'class reproduction'],
        ['Press', 'Licensed', 'political framing'],
        ['Civil associations', 'Growing', 'organization'],
      ],
    )}`;
  if (section === 'Institutional fit')
    return `${metricStrip([
      ['Institutional fit', Math.round(p.fit), 'material–legal'],
      ['Legitimacy', Math.round(p.legitimacy), 'acceptance'],
      ['Administrative reach', Math.round(p.capacity), 'state'],
    ])}<div class="section-head"><div class="section-title">Mismatch register</div></div>${statTable([
      ['Property law', 'Commercial / customary', 'Mixed'],
      ['Labor law', 'Contract / coercion', 'Uneven'],
      ['Suffrage', 'Property-based', 'Material inequality'],
      ['Empire', 'Company / crown', 'Recognition gap'],
    ])}`;
  if (section === 'Contradiction register')
    return `${contradictionCard(p, true)}<div class="contradiction-card"><div class="contradiction-top"><div class="contradiction-name">Recognition ↔ exclusion</div><div class="severity">Secondary</div></div><div class="contradiction-meta">Legal standing and political voice remain uneven.</div></div><div class="section-head" style="margin-top:20px"><div class="section-title">Resolution effects</div></div>${statTable(
      [
        ['Reform', 'Institutional adaptation', 'Labor + / owners −'],
        ['Co-optation', 'Absorb movement leadership', 'Organization − / stability +'],
        ['Repression', 'Coercive capacity', 'Pressure − / legitimacy −'],
        ['Rupture', 'Revolutionary crisis', 'Property regime changes'],
      ],
    )}<div class="section-head" style="margin-top:20px"><div class="section-title">Class alignment</div></div>${organizationRows(state.player, p)}`;
  if (section === 'Principal contradiction')
    return `${contradictionCard(p, true)}<div class="section-head" style="margin-top:18px"><div class="section-title">Principal / secondary</div></div>${statTable(
      [
        ['Principal', p.principalContradiction[0] + ' ↔ ' + p.principalContradiction[1], 'shapes coalition'],
        ['Secondary', 'Formal rights / material dependence', 'institutional'],
        ['Secondary', 'Accumulation / reproduction', 'economic'],
      ],
    )}`;
  if (section === 'Resolution paths')
    return `${contradictionCard(p, true)}<div class="section-head" style="margin-top:18px"><div class="section-title">Selected path</div></div>${orderPreview()}`;
  if (section === 'Crisis history')
    return `<div class="section-head"><div class="section-title">Chronicle extract</div></div>${state.events
      .slice(-8)
      .reverse()
      .map(
        (e) =>
          `<div class="coalition-row"><span class="coalition-name">${e.title}</span><span>${e.date}</span><span class="num">${e.tag}</span></div>`,
      )
      .join('')}`;
  if (section === 'World market')
    return `${metricStrip([
      ['World output', '18.4', 'index'],
      ['Colonial share', '31%', 'trade'],
      ['Financial liquidity', 'Tight', 'credit'],
    ])}<div class="section-head"><div class="section-title">Major economies</div></div>${worldRanking()}`;
  if (section === 'Unequal exchange')
    return `<div class="section-head"><div class="section-title">Composition of exchange</div></div>${statTable(
      [
        ['Industrial core', 'Manufactures / credit', 'High value-added'],
        ['Semi-periphery', 'Mixed goods / assembly', 'Dependent'],
        ['Colonial periphery', 'Primary goods / labor', 'Low value-added'],
        ['Terms of trade', 'Structural pressure', 'Prebisch–Singer'],
      ],
    )}`;
  if (section === 'Capital flows')
    return `<div class="section-head"><div class="section-title">Capital circuits</div></div>${statTable([
      ['Britain → colonies', 'Infrastructure / extraction', 'High'],
      ['Britain → Americas', 'Trade / loans', 'Growing'],
      ['France → client states', 'Political / economic', 'Moderate'],
      ['Colonial profits → metropole', 'Repatriation', 'High'],
    ])}`;
  if (section === 'Hegemonic position')
    return `${metricStrip([
      ['British finance', 'Dominant', 'London'],
      ['Industrial capacity', '76', 'index'],
      ['Naval power', '112', 'vessels'],
    ])}<div class="section-head"><div class="section-title">Hegemonic instruments</div></div>${statTable([
      ['Finance', 'London credit', 'Capital export'],
      ['Industry', 'Manufactures', 'Productivity'],
      ['Navy', 'Global reach', 'Trade protection'],
      ['Ideology', 'Liberal order', 'Institutional influence'],
    ])}`;
  if (section === 'Nation directory') return nationDirectory();
  if (section === 'Relations') return nationDirectory();
  if (section === 'Alliances')
    return `<div class="section-head"><div class="section-title">Alignment</div></div>${statTable([
      ['France', 'Rival', 'Continental / imperial'],
      ['Russian Empire', 'Ambivalent', 'Balance of power'],
      ['Habsburg Monarchy', 'Partner', 'Dynastic / strategic'],
      ['United States', 'Commercial', 'Atlantic trade'],
      ['Qing Empire', 'Limited', 'Canton system'],
    ])}`;
  if (section === 'Imperial position')
    return `${worldPositionTable(p)}<div class="section-head" style="margin-top:18px"><div class="section-title">Imperial instruments</div></div>${statTable(
      [
        ['Company rule', 'Bengal Presidency (East India Company)', 'Revenue / trade'],
        ['Settler colonies', 'Canada / Australia', 'Land / displacement'],
        ['Naval bases', 'Global', 'Strategic reach'],
        ['Unequal treaties', 'Asia / Africa', 'Market access'],
      ],
    )}`;
  if (section === 'National question')
    return `<div class="section-head"><div class="section-title">Nations and recognition</div></div>${statTable(
      [
        ['Ireland', 'Integrated / contested', 'Recognition gap'],
        ['Scottish identity', 'Composite', 'Institutional union'],
        ['Colonial subjects', 'Denied voice', 'Imperial relation'],
        ['National movements', 'Emerging', 'Organization / print'],
      ],
    )}`;
  if (section === 'Army & navy')
    return `${metricStrip([
      ['Army', `${Math.round(p.pop * p.capacity * 0.075)}k`, 'regulars'],
      ['Navy', '112', 'vessels'],
      ['Def expenditure', pct(p.capacity * 0.18), 'GDP'],
    ])}<div class="section-head"><div class="section-title">Force structure</div></div>${statTable([
      ['Line infantry', 'Professional / volunteer', 'Napoleonic warfare'],
      ['Cavalry', 'Mobile', 'Recon / shock'],
      ['Royal navy', 'Global', 'Trade / empire'],
      ['Colonial forces', 'Recruited', 'Occupation'],
    ])}`;
  if (section === 'Mobilization')
    return `<div class="section-head"><div class="section-title">Mobilization constraints</div></div>${statTable(
      [
        ['Conscription', 'Limited', 'Volunteer / press gang'],
        ['Reserves', 'Weak', 'No mass reserve'],
        ['Industrial capacity', 'Growing', 'Munitions'],
        ['Political consent', 'Contested', 'War finance'],
      ],
    )}`;
  if (section === 'Logistics')
    return `<div class="section-head"><div class="section-title">Supply network</div></div>${statTable([
      ['Roads', 'Moderate', 'Rural movement'],
      ['Ports', 'Strong', 'Naval logistics'],
      ['Railways', 'Early', 'Strategic mobility'],
      ['Magazines', 'Regional', 'Forward supply'],
    ])}`;
  if (section === 'Occupation')
    return `<div class="section-head"><div class="section-title">Occupation administration</div></div>${statTable(
      [
        ['Military government', 'Direct', 'Coercion'],
        ['Civil administration', 'Indirect', 'Local elites'],
        ['Extraction', 'Tax / requisition', 'Surplus transfer'],
        ['Resistance', 'Low / episodic', 'Organization'],
      ],
    )}`;
  if (section === 'War aims')
    return `<div class="section-head"><div class="section-title">War aims</div></div>${statTable([
      ['Territorial settlement', 'Limited', 'Balance of power'],
      ['Colonial concessions', 'Possible', 'Markets / bases'],
      ['Indemnities', 'Fiscal', 'War finance'],
      ['Regime change', 'Unlikely', 'Legitimacy risk'],
    ])}`;
  return '';
}
function institutionValue(p, label) {
  return institutionTable(p).includes(`<td>${label}</td><td class="right">`) ? 'Restricted' : 'Mixed';
}
function worldRanking() {
  const names = [
    'United Kingdom',
    'France',
    'Russian Empire',
    'Qing Empire',
    'Bengal Presidency (East India Company)',
    'Habsburg Monarchy',
    'Spain',
    'United States',
    'Prussia',
    'Ottoman Empire',
  ];
  return `<table class="data-table"><thead><tr><th>Nation</th><th>Development</th><th>Class structure</th><th class="right">Pressure</th></tr></thead><tbody>${names
    .map((n) => {
      const p = getProfile(n);
      return `<tr><td>${n}</td><td>${Math.round(p.dev)}</td><td>${CLASS_LABELS[dominantClass(p.classes)]}</td><td class="right">${Math.round(p.unrest)}</td></tr>`;
    })
    .join('')}</tbody></table>`;
}
function nationDirectory() {
  const names = [...WORLD.countries, ...WORLD.nations].map((entry) => entry.name).sort();
  return `<div class="section-head"><div class="section-title">Nation directory</div><div class="section-note">${names.length} polities &amp; peoples</div></div><input class="nation-select" id="nationSearch" placeholder="Find a nation or territory" style="width:100%;margin-bottom:10px"><div id="directoryList">${names
    .map((n) => {
      const p = getProfile(n);
      return `<div class="coalition-row directory-row" data-name="${n}"><span class="coalition-name">${n}</span><span>${KIND_LABELS[p.kind] || p.kind}</span><span class="num">${Math.round(p.dev)}</span></div>`;
    })
    .join('')}</div>`;
}

function splitAvailable() {
  return window.innerWidth >= 1280;
}
function applyLayout() {
  const open = state.screen !== 'atlas';
  const full = state.panel === 'full';
  const split = open && !full && state.split && splitAvailable();
  const focus = open && !full && !split;
  els.workspace.classList.toggle('workbench-open', open);
  els.workspace.classList.toggle('split', split);
  els.workspace.classList.toggle('focus', focus);
  els.menuPanel.setAttribute('aria-hidden', open ? 'false' : 'true');
  const toggle = $('splitToggle');
  if (toggle) {
    toggle.hidden = !splitAvailable();
    toggle.disabled = full;
    toggle.setAttribute('aria-pressed', String(state.split));
  }
  applyWorkbenchWidth(true);
}
function closeWorkbench() {
  state.screen = 'atlas';
  debugEvent('screen', { screen: 'atlas' });
  document.querySelectorAll('.menu-tab').forEach((b) => b.classList.remove('active'));
  applyLayout();
}
function openScreen(screen) {
  if (screen === 'atlas') {
    closeWorkbench();
    return;
  }
  const config = SCREENS[screen];
  if (!config) return;
  state.screen = screen;
  debugEvent('screen', { screen });
  document
    .querySelectorAll('.menu-tab')
    .forEach((b) => b.classList.toggle('active', b.dataset.screen === screen));
  state.workbenchSection = config.sections[0];
  renderWorkbench();
  applyLayout();
}
function selectCountry(name, fromMap = false) {
  const known = WORLD.countries.some((c) => c.name === name) || WORLD.nations.some((n) => n.name === name);
  if (!known) return;
  state.selected = name;
  debugEvent('selection', { nation: name, fromMap });
  if (fromMap) state.tab = 'overview';
  updateMap();
  renderDossier();
}

function renderChronicle() {
  $('chronicleCount').textContent = `${state.events.length} dispatches`;
  $('alertCount').textContent = Math.min(9, state.events.length);
  els.chronicleList.innerHTML = state.events
    .slice()
    .reverse()
    .map((e) => {
      const deskScreen = TAG_SCREENS[e.tag];
      return `<article class="event-card" data-country="${e.country}" tabindex="0"><div class="event-date">${e.date}</div><div class="event-title">${e.title}</div><div class="event-text">${e.text}</div><span class="event-tag">${e.tag}</span>${deskScreen ? `<button class="event-desk" type="button" data-desk-screen="${deskScreen}">Open desk</button>` : ''}</article>`;
    })
    .join('');
}

const EVENT_TEMPLATES = [
  {
    title: 'Industrial investment expands',
    text: 'New capacity is assembled around established commercial centers.',
    tag: 'Production',
    type: 'info',
  },
  {
    title: 'Workers petition for shorter hours',
    text: 'Organized labor presses employers and local authorities for protections.',
    tag: 'Class politics',
    type: 'decision',
  },
  {
    title: 'Harvest expectations weaken',
    text: 'Food prices rise in urban markets, increasing pressure on reproduction costs.',
    tag: 'Markets',
    type: 'info',
  },
  {
    title: 'Merchants request tariff review',
    text: 'Domestic producers claim imported goods undermine local industry.',
    tag: 'Trade',
    type: 'decision',
  },
  {
    title: 'Colonial trade routes remain strained',
    text: 'Shipping delays and freight costs affect commodity flows.',
    tag: 'Empire',
    type: 'info',
  },
  {
    title: 'Tax receipts revised upward',
    text: 'Commercial activity improves the treasury’s near-term position.',
    tag: 'Fiscal base',
    type: 'info',
  },
  {
    title: 'Rural unrest reported',
    text: 'Disputes over land, rents, and taxation draw wider participation.',
    tag: 'Contradiction',
    type: 'decision',
  },
  {
    title: 'Port infrastructure proposal',
    text: 'Commercial groups call for expanded docks and warehousing.',
    tag: 'Infrastructure',
    type: 'decision',
  },
  {
    title: 'New association formed',
    text: 'Salaried employees create a cooperative organization.',
    tag: 'Organization',
    type: 'info',
  },
  {
    title: 'Credit conditions tighten',
    text: 'Lenders become cautious, slowing construction and trade ventures.',
    tag: 'Finance',
    type: 'info',
  },
];
const EVENT_COUNTRIES = [
  'United Kingdom',
  'France',
  'Prussia',
  'Habsburg Monarchy',
  'Russian Empire',
  'United States',
  'Spain',
  'Portugal',
  'Bengal Presidency (East India Company)',
  'Qing Empire',
  'Brazil',
  'Haiti',
  'Ottoman Empire',
  'Ottoman Egypt',
  'Tokugawa Japan',
];
function addEvent(forced = false) {
  const seed = hashString(`${state.year}:${state.month}:${state.selected}:${state.rngCounter++}`),
    random = seededRandom(seed);
  if (!forced && random() > 0.055) return false;
  const template = EVENT_TEMPLATES[Math.floor(random() * EVENT_TEMPLATES.length)];
  const country =
    random() > 0.45 ? state.selected : EVENT_COUNTRIES[Math.floor(random() * EVENT_COUNTRIES.length)];
  state.events.push({ date: dateLabel(), country, ...template });
  if (state.events.length > 30) state.events.shift();
  return true;
}
function updateDate() {
  $('dateMain').textContent = dateLabel();
  $('phaseText').textContent = state.busy ? 'Resolving the world…' : 'Awaiting orders';
  $('phaseDot').classList.toggle('busy', state.busy);
  document
    .querySelectorAll('#advanceOne,#advanceThree,#runDecision')
    .forEach((b) => (b.disabled = state.busy));
  const kmPerUnit = 40075 / WORLD.tileWidth;
  $('scaleDistance').textContent =
    `${Math.round((100 * kmPerUnit * state.view.w) / 1500).toLocaleString()} km`;
}
function advanceMonths(count, callback) {
  if (state.busy) return;
  state.busy = true;
  updateDate();
  debugEvent('tick:start', { months: count, date: dateLabel() });
  setTimeout(() => {
    const started = performance.now();
    for (let i = 0; i < count; i++) {
      state.month++;
      if (state.month > 11) {
        state.month = 0;
        state.year++;
      }
      addEvent(false);
    }
    state.lastTickMs = performance.now() - started;
    state.busy = false;
    updateDate();
    updateMap();
    renderDossier();
    renderChronicle();
    if (state.screen !== 'atlas') renderWorkbench();
    if (callback) callback();
    debugEvent('tick:end', {
      months: count,
      date: dateLabel(),
      computeMs: Number(state.lastTickMs.toFixed(2)),
    });
  }, 240);
}
function runUntilDecision() {
  if (state.busy) return;
  state.busy = true;
  $('phaseText').textContent = 'Scanning ahead…';
  $('phaseDot').classList.add('busy');
  document.querySelectorAll('#advanceOne,#advanceThree,#runDecision').forEach((b) => (b.disabled = true));
  debugEvent('scan:start', { date: dateLabel() });
  let elapsed = 0;
  const started = performance.now();
  const step = () => {
    state.month++;
    if (state.month > 11) {
      state.month = 0;
      state.year++;
    }
    elapsed++;
    const fired = addEvent(false);
    if (fired || elapsed >= 36) {
      state.lastTickMs = performance.now() - started;
      state.busy = false;
      updateDate();
      updateMap();
      renderDossier();
      renderChronicle();
      if (state.screen !== 'atlas') renderWorkbench();
      if (fired) showToast('Decision point reached');
      debugEvent('scan:end', {
        months: elapsed,
        date: dateLabel(),
        computeMs: Number(state.lastTickMs.toFixed(2)),
      });
    } else setTimeout(step, 65);
  };
  setTimeout(step, 140);
}
function showToast(message) {
  const t = $('toast');
  t.textContent = message;
  t.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => t.classList.remove('show'), 1900);
}

function setPanel(mode) {
  state.panel = mode;
  debugEvent('panel', { mode });
  if (mode !== 'custom') els.workspace.style.removeProperty('--panel-width');
  els.workspace.classList.toggle('panel-compact', mode === 'compact');
  els.workspace.classList.toggle('panel-wide', mode === 'wide');
  els.workspace.classList.toggle('panel-full', mode === 'full');
  $('panelCompact').classList.toggle('active', mode === 'compact');
  $('panelWide').classList.toggle('active', mode === 'wide');
  $('panelFull').classList.toggle('active', mode === 'full');
  renderDossier();
  applyLayout();
  applyWorkbenchWidth(true);
}
function applyViewBox() {
  const tw = 2 * WORLD.tileWidth;
  const th = 2 * 760;
  state.view.x = ((state.view.x % tw) + tw) % tw;
  state.view.y = ((state.view.y % th) + th) % th;
  els.map.setAttribute('viewBox', `${state.view.x} ${state.view.y} ${state.view.w} ${state.view.h}`);
  renderTiles();
}
function clientToViewBox(clientX, clientY, ctm = els.map.getScreenCTM()) {
  const point = els.map.createSVGPoint();
  point.x = clientX;
  point.y = clientY;
  return point.matrixTransform(ctm.inverse());
}
function zoom(factor, cx = 750, cy = 380) {
  const tw = 2 * WORLD.tileWidth;
  const th = 2 * 760;
  cx -= Math.floor((cx - state.view.x) / tw) * tw;
  cy -= Math.floor((cy - state.view.y) / th) * th;
  const nw = clamp(state.view.w * factor, 260, 1500),
    nh = (nw * 760) / 1500,
    r = nw / state.view.w;
  state.view.x = cx - (cx - state.view.x) * r;
  state.view.y = cy - (cy - state.view.y) * r;
  state.view.w = nw;
  state.view.h = nh;
  applyViewBox();
  updateDate();
}
// QA harness hook (spec 012): set the map window directly.  x/y wrap and the
// dimensions clamp through the same path the interactive zoom uses.
function setView(view = {}) {
  if (Number.isFinite(view.x)) state.view.x = view.x;
  if (Number.isFinite(view.y)) state.view.y = view.y;
  if (Number.isFinite(view.w) && view.w > 0) state.view.w = clamp(view.w, 260, 1500);
  if (Number.isFinite(view.h) && view.h > 0) state.view.h = clamp(view.h, 132, 760);
  applyViewBox();
  return { ...state.view };
}
function resetView() {
  state.view = { x: 0, y: 0, w: 1500, h: 760 };
  applyViewBox();
  updateDate();
}

let drag = null;
els.map.addEventListener('pointerdown', (e) => {
  const ctm = els.map.getScreenCTM();
  const start = clientToViewBox(e.clientX, e.clientY, ctm);
  drag = {
    x: e.clientX,
    y: e.clientY,
    ctm,
    px: start.x,
    py: start.y,
    vx: state.view.x,
    vy: state.view.y,
    moved: false,
    target: e.target.closest('.country, .nation, .capital'),
    raster: sampleAtEvent(e),
  };
  els.map.setPointerCapture(e.pointerId);
  els.map.classList.add('dragging');
});
els.map.addEventListener('pointermove', (e) => {
  const rect = els.map.getBoundingClientRect();
  if (drag) {
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    const p = clientToViewBox(e.clientX, e.clientY, drag.ctm);
    state.view.x = drag.vx - (p.x - drag.px);
    state.view.y = drag.vy - (p.y - drag.py);
    applyViewBox();
    els.tooltip.style.display = 'none';
    clearHoverOutline();
  } else {
    const target = e.target.closest('.country, .nation, .capital');
    const tile = e.target.closest('.tile');
    let html = '';
    let outline = '';
    if (target?.classList.contains('country')) {
      const c = WORLD.countries.find((x) => x.name === target.dataset.name);
      if (c) {
        const p = getProfile(c.name);
        html =
          c.kind === 'unexplored'
            ? `<strong>${c.name}</strong><span>Unexplored territory</span><span class="note">${c.note}</span>`
            : `<strong>${c.name}</strong><span>${KIND_LABELS[c.kind]}${c.controller && c.controller !== '—' ? ' · ' + c.controller : ''} · ${p.formation.label}</span><span class="note">${c.note}</span>`;
        outline = c.d;
      }
    } else if (target?.classList.contains('nation')) {
      const n = WORLD.nations.find((x) => x.name === target.dataset.name);
      if (n) {
        html = `<strong>${n.name}</strong><span>De facto nation / people${n.controller && n.controller !== '—' ? ' · ' + n.controller : ''}</span><span class="note">${n.note}</span>`;
        outline = n.d;
      }
    } else if (target?.dataset.capital) {
      html = `<strong>${target.dataset.name}</strong><span>Capital · ${target.dataset.capital}</span>`;
    } else if (state.mode === 'political' && gridReady) {
      const sample = sampleAtEvent(e);
      if (sample && sample.id > 0) {
        const c = WORLD.countries[sample.id - 1];
        if (c) {
          html = `<strong>${c.name}</strong><span>${KIND_LABELS[c.kind]}${c.controller && c.controller !== '—' ? ' · ' + c.controller : ''}</span><span class="note">${c.note}</span>`;
          outline = c.d;
        }
      } else if (sample) {
        html = '<strong>Unowned</strong><span>Unowned / no effective polity</span>';
      }
    }
    if (state.mode === 'political' && outline) setHoverOutline(tile, outline);
    else clearHoverOutline();
    if (html) {
      els.tooltip.innerHTML = html;
      els.tooltip.style.display = 'block';
      els.tooltip.style.left = `${e.clientX - rect.left + 14}px`;
      els.tooltip.style.top = `${e.clientY - rect.top + 14}px`;
    } else els.tooltip.style.display = 'none';
  }
});
els.map.addEventListener('pointerup', () => {
  if (drag && !drag.moved) {
    const target = drag.target;
    if (target?.dataset.capital) selectCountry(target.dataset.capital, true);
    else if (target?.classList.contains('nation')) selectCountry(target.dataset.name, true);
    else if (target?.classList.contains('country')) selectCountry(target.dataset.name, true);
    else if (drag.raster && drag.raster.id > 0 && els.map.classList.contains('mode-political'))
      selectCountry(drag.raster.name, true);
  }
  drag = null;
  els.map.classList.remove('dragging');
});
els.map.addEventListener('pointercancel', () => {
  drag = null;
  els.map.classList.remove('dragging');
});
els.map.addEventListener('pointerleave', () => {
  els.tooltip.style.display = 'none';
  clearHoverOutline();
});
els.map.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const point = clientToViewBox(e.clientX, e.clientY);
    zoom(e.deltaY > 0 ? 1.12 : 0.89, point.x, point.y);
  },
  { passive: false },
);

document.querySelectorAll('.mode-btn').forEach((b) =>
  b.addEventListener('click', () => {
    state.mode = b.dataset.mode;
    debugEvent('map-mode', { mode: state.mode });
    document.querySelectorAll('.mode-btn').forEach((x) => x.classList.toggle('active', x === b));
    updateMap();
  }),
);
document.querySelectorAll('.menu-tab').forEach((b) =>
  b.addEventListener('click', () => {
    if (state.screen === b.dataset.screen) closeWorkbench();
    else openScreen(b.dataset.screen);
  }),
);
document.querySelectorAll('.tab').forEach((b) =>
  b.addEventListener('click', () => {
    state.tab = b.dataset.tab;
    renderDossier();
  }),
);
$('advanceOne').addEventListener('click', () => advanceMonths(1));
$('advanceThree').addEventListener('click', () => advanceMonths(3));
$('runDecision').addEventListener('click', runUntilDecision);
$('zoomIn').addEventListener('click', () => zoom(0.82));
$('zoomOut').addEventListener('click', () => zoom(1.22));
$('resetView').addEventListener('click', resetView);
$('panelCompact').addEventListener('click', () =>
  setPanel(state.panel === 'compact' ? 'standard' : 'compact'),
);
$('panelWide').addEventListener('click', () => setPanel(state.panel === 'wide' ? 'standard' : 'wide'));
$('panelFull').addEventListener('click', () => setPanel(state.panel === 'full' ? 'standard' : 'full'));
$('layoutBtn').addEventListener('click', () => $('layoutPopover').classList.toggle('open'));
document.querySelectorAll('[data-module]').forEach((input) =>
  input.addEventListener('change', () => {
    state.visibleModules[input.dataset.module] = input.checked;
    renderDossier();
  }),
);
document.querySelectorAll('[data-width]').forEach((b) =>
  b.addEventListener('click', () => {
    setPanel(b.dataset.width);
    $('layoutPopover').classList.remove('open');
  }),
);
$('returnPlayer').addEventListener('click', () => selectCountry(state.player));
$('actTowardBtn').addEventListener('click', () => openScreen('foreign'));
$('nationSelect').addEventListener('change', (e) => selectCountry(e.target.value));
els.chronicleList.addEventListener('click', (e) => {
  const desk = e.target.closest('.event-desk');
  if (desk) {
    e.stopPropagation();
    openScreen(desk.dataset.deskScreen);
    return;
  }
  const card = e.target.closest('[data-country]');
  if (card) selectCountry(card.dataset.country, true);
});
els.chronicleList.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    if (e.target.closest('.event-desk')) return;
    const card = e.target.closest('[data-country]');
    if (card) selectCountry(card.dataset.country, true);
  }
});
els.workbenchIndex.addEventListener('click', (e) => {
  const item = e.target.closest('[data-section]');
  if (item) {
    state.workbenchSection = item.dataset.section;
    renderWorkbench();
  }
});
els.workbenchContent.addEventListener('click', (e) => {
  if (e.target.closest('#splitToggle')) {
    state.split = !state.split;
    debugEvent('split', { split: state.split });
    renderWorkbench();
    return;
  }
  if (e.target.closest('#closeWorkbench')) {
    closeWorkbench();
    return;
  }
  const row = e.target.closest('.directory-row');
  if (row) selectCountry(row.dataset.name, true);
  const resolution = e.target.closest('[data-resolution]');
  if (resolution) {
    state.pendingResolution = resolution.dataset.resolution;
    renderWorkbench();
    showToast(`${resolution.dataset.resolution} selected for review`);
  }
  const method = e.target.closest('.method-row');
  if (method) {
    state.pendingMethod = method.dataset.method;
    renderWorkbench();
    showToast(`${method.dataset.method} selected for review`);
  }
});
els.workbenchContent.addEventListener('change', (e) => {
  if (e.target.id === 'methodSelect') {
    state.pendingMethod = e.target.value;
    renderWorkbench();
  }
  if (e.target.id === 'resolutionSelect') {
    state.pendingResolution = e.target.value;
    renderWorkbench();
  }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'nationSearch') {
    const q = e.target.value.toLowerCase();
    document
      .querySelectorAll('.directory-row')
      .forEach((row) => (row.style.display = row.dataset.name.toLowerCase().includes(q) ? 'grid' : 'none'));
  }
});
$('legendToggle').addEventListener('click', () => {
  setLegendCollapsed(!state.legendCollapsed);
});
$('saveBtn').addEventListener('click', () => {
  localStorage.setItem(
    'world-atlas-v2',
    JSON.stringify({
      version: 2,
      year: state.year,
      month: state.month,
      selected: state.selected,
      mode: state.mode,
      events: state.events,
      panel: state.panel,
      split: state.split,
      legendCollapsed: state.legendCollapsed,
      visibleModules: state.visibleModules,
    }),
  );
  showToast('Game saved locally');
});
$('loadBtn').addEventListener('click', () => {
  try {
    const s = JSON.parse(localStorage.getItem('world-atlas-v2'));
    if (!s) return showToast('No local save found');
    state.year = s.year;
    state.month = s.month;
    state.selected = s.selected;
    state.mode = MODE_ORDER.includes(s.mode) ? s.mode : 'political';
    state.events = s.events || [];
    state.split = typeof s.split === 'boolean' ? s.split : true;
    state.legendCollapsed = typeof s.legendCollapsed === 'boolean' ? s.legendCollapsed : false;
    state.visibleModules = s.visibleModules || state.visibleModules;
    setLegendCollapsed(state.legendCollapsed);
    setPanel(s.panel || 'standard');
    document
      .querySelectorAll('.mode-btn')
      .forEach((b) => b.classList.toggle('active', b.dataset.mode === state.mode));
    document
      .querySelectorAll('[data-module]')
      .forEach((i) => (i.checked = state.visibleModules[i.dataset.module]));
    updateDate();
    updateMap();
    renderDossier();
    renderChronicle();
    if (state.screen !== 'atlas') renderWorkbench();
    showToast('Local save loaded');
  } catch {
    showToast('Save could not be loaded');
  }
});
$('alertsBtn').addEventListener('click', () => {
  openScreen('contradictions');
  state.workbenchSection = 'Contradiction register';
  renderWorkbench();
});
$('settingsBtn').addEventListener('click', () => {
  $('layoutPopover').classList.toggle('open');
  showToast('Ledger layout controls opened');
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    openScreen('atlas');
    $('layoutPopover').classList.remove('open');
  }
  if (
    e.code === 'Space' &&
    !['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(document.activeElement.tagName)
  ) {
    e.preventDefault();
    advanceMonths(1);
  }
});

let resizing = false;
$('panelResizer').addEventListener('pointerdown', (e) => {
  resizing = true;
  $('panelResizer').classList.add('active');
  $('panelResizer').setPointerCapture(e.pointerId);
});
$('panelResizer').addEventListener('pointermove', (e) => {
  if (!resizing) return;
  const width = clamp(window.innerWidth - e.clientX, 280, window.innerWidth * 0.78);
  els.workspace.style.setProperty('--panel-width', `${width}px`);
  els.workspace.classList.remove('panel-wide', 'panel-full');
  state.panel = 'custom';
});
$('panelResizer').addEventListener('pointerup', () => {
  resizing = false;
  $('panelResizer').classList.remove('active');
  renderDossier();
});

let workbenchResizing = false;
let workbenchPreferred = 520;
function workbenchBounds() {
  const panel = els.dossier.getBoundingClientRect().width || 390;
  const room = window.innerWidth - 320 - panel;
  const upper = Math.min(window.innerWidth * 0.5, room);
  if (!(upper > 0)) return { lower: 480, upper: window.innerWidth };
  return { lower: Math.max(0, Math.min(480, upper)), upper };
}
function applyWorkbenchWidth(instant = false) {
  if (!els.workspace.classList.contains('split')) return;
  if (instant) els.workspace.classList.add('no-col-transition');
  let effective = null;
  for (let i = 0; i < 3; i += 1) {
    const { lower, upper } = workbenchBounds();
    const next = Math.round(clamp(workbenchPreferred, lower, upper));
    if (next === effective) break;
    effective = next;
    els.workspace.style.setProperty('--workbench-width', `${effective}px`);
  }
  if (instant) {
    void els.workspace.offsetWidth;
    els.workspace.classList.remove('no-col-transition');
  }
}
$('workbenchResizer').addEventListener('pointerdown', (e) => {
  if (!els.workspace.classList.contains('split')) return;
  workbenchResizing = true;
  $('workbenchResizer').classList.add('active');
  $('workbenchResizer').setPointerCapture(e.pointerId);
});
$('workbenchResizer').addEventListener('pointermove', (e) => {
  if (!workbenchResizing) return;
  const { lower, upper } = workbenchBounds();
  workbenchPreferred = Math.round(
    clamp(e.clientX - els.workspace.getBoundingClientRect().left, lower, upper),
  );
  applyWorkbenchWidth();
});
$('workbenchResizer').addEventListener('pointerup', () => {
  workbenchResizing = false;
  $('workbenchResizer').classList.remove('active');
});
window.addEventListener('resize', () => {
  applyLayout();
  applyWorkbenchWidth(true);
});

const sortedNations = [...WORLD.countries, ...WORLD.nations].map((entry) => entry.name).sort();
$('nationSelect').innerHTML = sortedNations.map((n) => `<option value="${n}">${n}</option>`).join('');
state.events = [
  {
    date: 'March 1804',
    country: 'United Kingdom',
    title: 'Ministry assumes office',
    text: 'Revenue, industrial capacity, and imperial commitments enter review.',
    tag: 'Government',
    type: 'info',
  },
  {
    date: 'March 1804',
    country: 'France',
    title: 'Continental markets remain unsettled',
    text: 'War, credit, and changing trade routes reshape commercial expectations.',
    tag: 'Markets',
    type: 'info',
  },
  {
    date: 'March 1804',
    country: 'Bengal Presidency (East India Company)',
    title: 'Company networks expand',
    text: 'Port cities connect inland production to Atlantic and Asian circuits.',
    tag: 'Empire',
    type: 'info',
  },
];

function refreshAll() {
  updateDate();
  updateMap();
  renderDossier();
  renderChronicle();
  if (state.screen !== 'atlas') renderWorkbench();
}
function setMode(mode) {
  if (!MODE_ORDER.includes(mode)) return;
  state.mode = mode;
  document
    .querySelectorAll('.mode-btn')
    .forEach((button) => button.classList.toggle('active', button.dataset.mode === mode));
  updateMap();
  debugEvent('map-mode', { mode });
}
function setDate(year, month) {
  if (!Number.isFinite(year) || !Number.isInteger(month) || month < 0 || month > 11) return;
  state.year = clamp(Math.round(year), 1804, 2004);
  state.month = month;
  refreshAll();
  debugEvent('date-set', { date: dateLabel() });
}
function mapMetrics() {
  return {
    countryCount: document.querySelectorAll('.country').length,
    polityCount: WORLD.countries.length,
    nationCount: WORLD.nations.length,
    lastTickMs: state.lastTickMs,
    viewport: `${window.innerWidth}×${window.innerHeight}`,
  };
}

function exportSnapshot() {
  const payload = {
    version: 3,
    exportedAt: new Date().toISOString(),
    state: JSON.parse(JSON.stringify(state)),
    metrics: mapMetrics(),
    logs: window.AtlasDebug?.getLogs?.() || [],
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `atlas-${state.year}-${String(state.month + 1).padStart(2, '0')}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  debugEvent('snapshot', { date: dateLabel() });
}

installDebugTools({
  getState: () => state,
  getMetrics: () => mapMetrics(),
  selectNation: (name) => selectCountry(name, true),
  setMode,
  setView,
  openScreen,
  advanceMonths,
  setDate,
  refresh: refreshAll,
  exportSnapshot,
});

window.AtlasDebug.getGrid = getGrid;
window.AtlasDebug.decodeOwner = decodeOwner;
window.AtlasDebug.ownerAt = ownerAt;
Object.defineProperty(window.AtlasDebug, 'gridReady', {
  get: () => gridReadyPromise,
  configurable: true,
});
Object.defineProperty(window.AtlasDebug, 'gridStats', { get: () => gridStats, configurable: true });

window.AtlasDebug.seedEvent = ({
  tag,
  country = state.selected,
  date = dateLabel(),
  title = 'Seeded event',
  text = 'Seeded decision event.',
} = {}) => {
  state.events.push({ tag, country, date, title, text, type: 'info' });
  renderChronicle();
  if (state.screen !== 'atlas') renderWorkbench();
  return state.events.length;
};

async function boot() {
  await initGrid();
  buildMap();
  applyViewBox();
  updateDate();
  updateMap();
  setLegendCollapsed(state.legendCollapsed);
  renderDossier();
  renderChronicle();
  applyLayout();
  requestAnimationFrame(() => {
    gridStats.firstPaintMs = performance.now();
    gridReady = true;
    resolveGridReady(true);
  });
}
boot();
