// PNG decoding + shared QA maths for the spec 011 grid gates.
//
// The grid QA must not trust the build encoder: both palette PNGs (colour type
// 3 + tRNS) and Chromium screenshots (colour type 6) are decoded here with the
// PNG spec's filters 0-4 and zlib, with every chunk CRC verified.
//
// GRID_BROWSER_LIB is injected with addInitScript into the page.  It only wraps
// the pinned runtime hooks (AtlasDebug.gridReady / getGrid / ownerAt /
// decodeOwner / gridStats) plus DOM geometry (isPointInFill, canvas), so the
// Node side never reads colours out of the raster.

import zlib from 'node:zlib';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const GRID_WIDTH = 1500;
const GRID_HEIGHT = 760;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) crc = CRC_TABLE[(crc ^ buffer[i]) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Decode an 8-bit non-interlaced PNG.
 * Supports colour type 3 (palette + tRNS) and colour types 6/2 (screenshots).
 */
export function decodePng(input) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (buffer.length < 8 || !buffer.subarray(0, 8).equals(SIGNATURE)) throw new Error('png: bad signature');

  const chunks = [];
  const idat = [];
  let header = null;
  let palette = null;
  let trns = null;
  let offset = 8;

  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('latin1', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buffer.length) throw new Error(`png: truncated ${type} chunk`);
    const data = buffer.subarray(dataStart, dataEnd);
    const crc = buffer.readUInt32BE(dataEnd);
    const expected = crc32(buffer.subarray(offset + 4, dataEnd));
    if (crc !== expected) throw new Error(`png: bad CRC in ${type} chunk`);
    chunks.push(type);
    if (type === 'IHDR') {
      header = {
        width: data.readUInt32BE(0),
        height: data.readUInt32BE(4),
        bitDepth: data[8],
        colorType: data[9],
        compression: data[10],
        filter: data[11],
        interlace: data[12],
      };
    } else if (type === 'PLTE') {
      palette = [];
      for (let i = 0; i + 2 < data.length; i += 3) palette.push([data[i], data[i + 1], data[i + 2]]);
    } else if (type === 'tRNS') {
      trns = Uint8Array.from(data);
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      offset = dataEnd + 4;
      break;
    }
    offset = dataEnd + 4;
  }

  if (!header) throw new Error('png: missing IHDR');
  if (header.bitDepth !== 8) throw new Error(`png: unsupported bit depth ${header.bitDepth}`);
  if (header.compression !== 0 || header.filter !== 0)
    throw new Error('png: unsupported compression/filter method');
  if (header.interlace !== 0) throw new Error('png: interlaced PNG not supported');
  if (!idat.length) throw new Error('png: missing IDAT');

  const channels = { 2: 3, 3: 1, 6: 4 }[header.colorType];
  if (!channels) throw new Error(`png: unsupported colour type ${header.colorType}`);
  if (header.colorType === 3 && !palette) throw new Error('png: palette PNG without PLTE');
  if (header.colorType === 3 && !trns) throw new Error('png: palette PNG without tRNS');

  const stride = header.width * channels;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const expectedLength = header.height * (stride + 1);
  if (raw.length !== expectedLength)
    throw new Error(`png: inflated ${raw.length} bytes, expected ${expectedLength}`);

  const scanlines = new Uint8Array(header.height * stride);
  let pos = 0;
  for (let y = 0; y < header.height; y += 1) {
    const filter = raw[pos];
    pos += 1;
    const rowStart = y * stride;
    const prevStart = (y - 1) * stride;
    for (let x = 0; x < stride; x += 1) {
      const value = raw[pos + x];
      const left = x >= channels ? scanlines[rowStart + x - channels] : 0;
      const up = y > 0 ? scanlines[prevStart + x] : 0;
      const upLeft = y > 0 && x >= channels ? scanlines[prevStart + x - channels] : 0;
      let out;
      if (filter === 0) out = value;
      else if (filter === 1) out = value + left;
      else if (filter === 2) out = value + up;
      else if (filter === 3) out = value + ((left + up) >> 1);
      else if (filter === 4) out = value + paeth(left, up, upLeft);
      else throw new Error(`png: bad filter ${filter} on row ${y}`);
      scanlines[rowStart + x] = out & 255;
    }
    pos += stride;
  }

  const pixelCount = header.width * header.height;
  const rgba = new Uint8Array(pixelCount * 4);
  let indices = null;

  if (header.colorType === 3) {
    indices = new Uint8Array(pixelCount);
    for (let i = 0; i < pixelCount; i += 1) {
      const index = scanlines[i];
      if (index >= palette.length) throw new Error(`png: palette index ${index} out of range`);
      indices[i] = index;
      const [r, g, b] = palette[index];
      rgba[i * 4] = r;
      rgba[i * 4 + 1] = g;
      rgba[i * 4 + 2] = b;
      rgba[i * 4 + 3] = trns && index < trns.length ? trns[index] : 255;
    }
  } else {
    for (let i = 0; i < pixelCount; i += 1) {
      const source = i * channels;
      rgba[i * 4] = scanlines[source];
      rgba[i * 4 + 1] = scanlines[source + 1];
      rgba[i * 4 + 2] = scanlines[source + 2];
      rgba[i * 4 + 3] = header.colorType === 6 ? scanlines[source + 3] : 255;
    }
  }

  return {
    width: header.width,
    height: header.height,
    bitDepth: header.bitDepth,
    colorType: header.colorType,
    interlace: header.interlace,
    channels,
    palette,
    trns,
    indices,
    rgba,
    chunks,
    byteLength: buffer.length,
  };
}

export function decodePngDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') throw new Error('png: data URL must be a string');
  const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) throw new Error('png: not a base64 PNG data URL');
  return decodePng(Buffer.from(match[1], 'base64'));
}

export function pixelAt(image, x, y) {
  if (x < 0 || y < 0 || x >= image.width || y >= image.height)
    throw new Error(`png: pixel ${x},${y} outside ${image.width}x${image.height}`);
  const index = (y * image.width + x) * 4;
  return [image.rgba[index], image.rgba[index + 1], image.rgba[index + 2], image.rgba[index + 3]];
}

// ---------------------------------------------------------------------------
// Deterministic maths shared with src/main.js (spec 011 §4/§5).
// ---------------------------------------------------------------------------

export function mulberry32(seed) {
  let x = seed >>> 0;
  return () => {
    x += 0x6d2b79f5;
    let t = x;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(value) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) h = Math.imul(h ^ value.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function hexToRgb(hex) {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) throw new Error(`hex colour expected, got ${hex}`);
  const value = match[1];
  return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16));
}

export function rgbToHex(rgb) {
  return `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
}

export function mixColor(a, b, t) {
  const pa = hexToRgb(a);
  const pb = hexToRgb(b);
  return rgbToHex(pa.map((v, i) => Math.round(v + (pb[i] - v) * t)));
}

export function eff(fill, opacity) {
  return mixColor(fill, '#2d362d', 1 - opacity);
}

const DEPENDENT_KINDS = ['colony', 'company', 'client', 'vassal', 'tributary', 'partitioned', 'contested'];

// Exact copy of src/main.js politicalFill (country metadata + WORLD.groups only).
export function politicalFill(country, groups) {
  if (country.kind === 'unexplored') return '#666c63';
  const group = groups[country.group] || groups.local;
  if (DEPENDENT_KINDS.includes(country.kind)) return mixColor(group.color, '#d8cfae', 0.45);
  if (country.group !== 'local' && country.group !== 'nations') return group.color;
  return mixColor('#d6c9a3', '#97794b', (hashString(country.name) % 41) / 100);
}

const LAND_STOPS = [
  { offset: 0, color: '#343d32' },
  { offset: 0.55, color: '#2d362d' },
  { offset: 1, color: '#252f28' },
];

// SVG linearGradient #landGradient: x1=0,y1=0,x2=1,y2=1 in objectBoundingBox.
export function landGradientRgb(t) {
  const value = Math.max(0, Math.min(1, t));
  for (let i = 1; i < LAND_STOPS.length; i += 1) {
    const right = LAND_STOPS[i];
    if (value <= right.offset) {
      const left = LAND_STOPS[i - 1];
      const span = right.offset - left.offset;
      return hexToRgb(mixColor(left.color, right.color, span ? (value - left.offset) / span : 0));
    }
  }
  return hexToRgb(LAND_STOPS[LAND_STOPS.length - 1].color);
}

export function gradientParameter(bbox, x, y) {
  const nx = (x + 0.5 - bbox.x) / bbox.width;
  const ny = (y + 0.5 - bbox.y) / bbox.height;
  return (nx + ny) / 2;
}

// Chromium composites the alpha-230 ownership PNG over the real land gradient.
export function compositeOverGradient(fillHex, backgroundRgb) {
  const fill = hexToRgb(fillHex);
  return fill.map((value, i) => Math.round((230 * value + 25 * backgroundRgb[i]) / 255));
}

export function channelDelta(a, b) {
  return [Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])];
}

export function maxChannelDelta(a, b) {
  return Math.max(...channelDelta(a, b));
}

export function meanRgbDelta(a, b) {
  const deltas = channelDelta(a, b);
  return (deltas[0] + deltas[1] + deltas[2]) / 3;
}

export function parseCssColor(value) {
  const match = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(String(value || ''));
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

// ---------------------------------------------------------------------------
// Browser-side helpers injected with page.addInitScript(GRID_BROWSER_LIB).
// ---------------------------------------------------------------------------

export const GRID_BROWSER_LIB = `(() => {
  const W = ${GRID_WIDTH};
  const H = ${GRID_HEIGHT};
  const TILE = Math.round(760 * Math.sqrt(3) * 10) / 10;
  const qa = {
    W: W,
    H: H,
    tileWidth() { return TILE; },
    grid() { return window.AtlasDebug.getGrid(); },
    stats() { return Object.assign({}, window.AtlasDebug.gridStats); },
    state() { return window.AtlasDebug.getState(); },
    ownerAt(x, y) { return window.AtlasDebug.ownerAt(x, y); },
    ownerAtMany(points) { return points.map((p) => window.AtlasDebug.ownerAt(p[0], p[1])); },
    async decode() {
      if (this._decoded) return { ms: this._decoded.ms, cached: true };
      const data = await window.AtlasDebug.decodeOwner(this.grid().owners);
      this._decoded = data;
      return { ms: data.ms, cached: false };
    },
    idAt(x, y) { return this._decoded.ownerPix[y * W + x]; },
    landAt(x, y) { return this._decoded.landMask[y * W + x]; },
    isBorder(x, y) {
      const id = this.idAt(x, y);
      if (!id || x < 1 || y < 1 || x > W - 2 || y > H - 2) return false;
      const neighbours = [this.idAt(x - 1, y), this.idAt(x + 1, y), this.idAt(x, y - 1), this.idAt(x, y + 1)];
      return neighbours.some((value) => value !== 0 && value !== id);
    },
    identityTile() {
      let fallback = null;
      const tiles = document.querySelectorAll('#tiles > g.tile');
      for (const tile of tiles) {
        const transform = tile.getAttribute('transform') || '';
        const translate = /translate\\(\\s*([-\\d.]+)[ ,]\\s*([-\\d.]+)\\s*\\)/.exec(transform);
        const rotate = /rotate\\(\\s*([-\\d.]+)/.exec(transform);
        const x = translate ? Number(translate[1]) : NaN;
        const y = translate ? Number(translate[2]) : NaN;
        const angle = rotate ? Number(rotate[1]) : 0;
        if (Math.abs(x) < 1e-6 && Math.abs(y) < 1e-6 && Math.abs(Math.abs(angle) % 360) < 1e-6) return tile;
        if (!fallback) fallback = tile;
      }
      return fallback;
    },
    countryAt(x, y) {
      const tile = this.identityTile();
      if (!tile) return null;
      const point = new DOMPoint(x, y);
      const paths = tile.querySelectorAll('.country');
      for (let i = paths.length - 1; i >= 0; i -= 1) {
        const path = paths[i];
        try {
          if (path.isPointInFill(point)) return path.dataset.name || null;
        } catch (error) {
          /* empty geometry */
        }
      }
      return null;
    },
    nationAt(x, y) {
      const tile = this.identityTile();
      if (!tile) return false;
      const point = new DOMPoint(x, y);
      for (const path of tile.querySelectorAll('.nation')) {
        try {
          if (path.isPointInFill(point)) return true;
        } catch (error) {
          /* empty geometry */
        }
      }
      return false;
    },
    classifyMany(points) {
      return points.map((p) => ({ country: this.countryAt(p[0], p[1]), nation: this.nationAt(p[0], p[1]) }));
    },
    rootForBase(x, y) {
      if (x < TILE) return { x: x + 0.5, y: y + 0.5 };
      return { x: TILE + W - x - 0.5, y: H - y - 0.5 };
    },
    landBBox() {
      const tile = this.identityTile();
      const land = tile && tile.querySelector('.land-base');
      if (!land) throw new Error('land-base missing');
      const box = land.getBBox();
      return { x: box.x, y: box.y, width: box.width, height: box.height };
    },
    unownedTarget(scale) {
      if (!this._decoded) throw new Error('decode() must run before unownedTarget()');
      for (let y = 1; y < H - 1; y += 1) {
        for (let x = 1; x < W - 1; x += 1) {
          const index = y * W + x;
          if (!this._decoded.landMask[index] || this._decoded.ownerPix[index]) continue;
          const centre = this.rootForBase(x, y);
          if (centre.x < 0 || centre.y < 0 || centre.x >= W || centre.y >= H) continue;
          const clientX = scale * centre.x;
          const clientY = scale * centre.y;
          const element = document.elementFromPoint(clientX, clientY);
          if (!element || !element.closest) continue;
          if (element.closest('.nation') || element.closest('.capital')) continue;
          if (!element.closest('.ownership')) continue;
          return { x: x, y: y, clientX: clientX, clientY: clientY };
        }
      }
      return null;
    },
    seamView(mode, scale) {
      // setView wraps y modulo 2*760, so top parity (spec y=-1) renders as the
      // rotated n=1 tile at view y=1519; accept either lattice equivalent.
      const config = {
        'identity-top': { viewY: 0, tileYs: [0], angle: 0 },
        'parity-top': { viewY: -1, tileYs: [-760, 760], angle: 180 },
        'identity-bottom': { viewY: 0, tileYs: [0], angle: 0 },
        'parity-bottom': { viewY: 760, tileYs: [760], angle: 180 },
      }[mode];
      if (!config) throw new Error('unknown seam mode ' + mode);
      window.AtlasDebug.setView({ x: 0, y: config.viewY, w: W, h: H });
      let keep = null;
      const tiles = [...document.querySelectorAll('#tiles > g.tile')];
      for (const tile of tiles) {
        const transform = tile.getAttribute('transform') || '';
        const translate = /translate\\(\\s*([-\\d.]+)[ ,]\\s*([-\\d.]+)\\s*\\)/.exec(transform);
        const rotate = /rotate\\(\\s*([-\\d.]+)/.exec(transform);
        const x = translate ? Number(translate[1]) : NaN;
        const y = translate ? Number(translate[2]) : NaN;
        const angle = rotate ? Number(rotate[1]) : 0;
        const normalised = ((angle % 360) + 360) % 360;
        const matches =
          Math.abs(x) < 1e-6 &&
          config.tileYs.some((tileY) => Math.abs(y - tileY) < 1e-6) &&
          Math.abs(normalised - config.angle) < 1e-6;
        if (!keep && matches) {
          keep = tile;
          tile.style.display = '';
        } else {
          tile.style.display = 'none';
        }
      }
      if (!keep) throw new Error('seam tile not rendered for ' + mode);
      return { mode: mode, scale: scale, tiles: tiles.length };
    },
    setup(scale) {
      const width = W * scale;
      const height = H * scale;
      let style = document.getElementById('__gridQaStyle');
      if (!style) {
        style = document.createElement('style');
        style.id = '__gridQaStyle';
        document.head.appendChild(style);
      }
      style.textContent = [
        'html,body{margin:0!important;padding:0!important;background:#000!important;overflow:hidden!important}',
        '.masthead,.commandbar,.dossier,.chronicle,.workbench,.panel-resizer,.workbench-resizer,.map-legend,.map-toolbar,.map-tools,.scale-bar,.map-note,.compass,.paper-overlay,.atlas-debug-toggle,.atlas-debug-panel,.toast{display:none!important}',
        '#mapShell{overflow:visible!important}',
        '#map{position:fixed!important;left:0!important;top:0!important;width:' + width + 'px!important;height:' + height + 'px!important;max-width:none!important;max-height:none!important;z-index:9999!important;background:#000!important}',
        '#tooltip{z-index:10001!important}',
      ].join('');
      window.AtlasDebug.setMode('political');
      window.AtlasDebug.setView({ x: 0, y: 0, w: W, h: H });
      const rect = document.getElementById('map').getBoundingClientRect();
      return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    },
    overlays(hide) {
      let style = document.getElementById('__gridQaOverlays');
      if (hide) {
        if (!style) {
          style = document.createElement('style');
          style.id = '__gridQaOverlays';
          document.head.appendChild(style);
        }
        style.textContent =
          '.status-overlay,.nation,.relief,.crest,.coast,.ice,.graticule,.capital,.trade-route,.ocean-label,.continent-label,.country,#hoverOutline{display:none!important}';
      } else if (style) {
        style.remove();
      }
    },
    legendChips() {
      const chips = [];
      document.querySelectorAll('#legendBody .swatch').forEach((swatch) => {
        const match = /rgba?\\(\\s*([\\d.]+)[,\\s]+([\\d.]+)[,\\s]+([\\d.]+)/.exec(
          getComputedStyle(swatch).backgroundColor || '',
        );
        if (!match) return;
        const item = swatch.closest('.legend-item');
        chips.push({
          label: item ? item.textContent.trim() : '',
          rgb: [Number(match[1]), Number(match[2]), Number(match[3])],
        });
      });
      return chips;
    },
    entityCoverage() {
      const tile = this.identityTile();
      if (!tile) return { error: 'no tile rendered' };
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const entries = [];
      const paths = [
        ...tile.querySelectorAll('.country'),
        ...tile.querySelectorAll('.nation'),
      ];
      for (const path of paths) {
        const name = path.dataset.name || '';
        const kind = path.classList.contains('country') ? 'country' : 'nation';
        let box;
        try {
          box = path.getBBox();
        } catch (error) {
          entries.push({ name: name, kind: kind, pixels: 0, error: 'bbox' });
          continue;
        }
        const x0 = Math.max(0, Math.floor(box.x) - 1);
        const y0 = Math.max(0, Math.floor(box.y) - 1);
        const x1 = Math.min(W - 1, Math.ceil(box.x + box.width) + 1);
        const y1 = Math.min(H - 1, Math.ceil(box.y + box.height) + 1);
        const width = x1 - x0 + 1;
        const height = y1 - y0 + 1;
        ctx.clearRect(x0, y0, width, height);
        ctx.fillStyle = '#000';
        try {
          ctx.fill(new Path2D(path.getAttribute('d')), 'nonzero');
        } catch (error) {
          entries.push({ name: name, kind: kind, pixels: 0, error: 'path' });
          continue;
        }
        const data = ctx.getImageData(x0, y0, width, height).data;
        let pixels = 0;
        for (let i = 3; i < data.length; i += 4) if (data[i] >= 128) pixels += 1;
        entries.push({ name: name, kind: kind, pixels: pixels });
      }
      return { entries: entries };
    },
    rawLandIoU() {
      const grid = this.grid();
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#000';
      ctx.fill(new Path2D(grid.land), 'nonzero');
      const data = ctx.getImageData(0, 0, W, H).data;
      let raw = 0;
      let closed = 0;
      let intersection = 0;
      let union = 0;
      for (let i = 0; i < W * H; i += 1) {
        const isRaw = data[i * 4 + 3] >= 128 ? 1 : 0;
        const isClosed = this._decoded.landMask[i];
        raw += isRaw;
        closed += isClosed;
        if (isRaw && isClosed) intersection += 1;
        if (isRaw || isClosed) union += 1;
      }
      return { rawLand: raw, closedLand: closed, iou: union ? intersection / union : 0 };
    },
    async decodeRuns(runs) {
      const before = this.stats();
      const durations = [];
      for (let i = 0; i < runs; i += 1) {
        const decoded = await window.AtlasDebug.decodeOwner(this.grid().owners);
        durations.push(decoded.ms);
      }
      return { durations: durations, before: before, after: this.stats() };
    },
    ownerAtDuration(points) {
      const started = performance.now();
      for (const point of points) window.AtlasDebug.ownerAt(point[0], point[1]);
      return performance.now() - started;
    },
    async raf2() {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return true;
    },
  };
  window.__gridQa = qa;
})();`;
