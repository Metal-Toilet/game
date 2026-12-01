#!/usr/bin/env node
'use strict';

// Border reconciliation audit (spec 009, round 3a): compare our 1804 polities
// with two external reference datasets on a 0.25° lon/lat land grid.  Audit
// only - this script never writes product data and is not part of the build.
//
// Method: rasterise every geometry on a 0.25° grid of cell centres (a cell is
// "in" a geometry when its centre falls inside, even-odd rule, rings unwrapped
// across the antimeridian), keep only land cells (world-atlas 110m land),
// compute IoU = |A∩B| / |A∪B|, prefer a name-normalised candidate, otherwise
// the geometry maximum.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const topojson = require('topojson-client');
const d3 = require('d3-geo');

const ROOT = path.resolve(__dirname, '..');
const EVIDENCE_DIR = path.join(ROOT, 'wiki', 'evidence');
const REFERENCE_DIR = path.join(ROOT, 'scripts', 'reference');

const STEP = 0.25;
const NX = Math.round(360 / STEP);
const NY = Math.round(180 / STEP);
const CELLS = NX * NY;
const LON0 = -180;
const LAT0 = -90;
const EARTH_RADIUS_KM = 6371.0088;
const IOU_FLAG = 0.6;
const TOP_N = 15;

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

function readWorldData() {
  const text = fs.readFileSync(path.join(ROOT, 'src', 'world-data.js'), 'utf8');
  return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
}

// The polity table in scripts/build-world.cjs is the pre-projection source of
// the projected `d` paths in src/world-data.js.  It is evaluated from the file
// text so this audit never imports (and therefore never rewrites) the build.
function readPolityTable() {
  const text = fs.readFileSync(path.join(ROOT, 'scripts', 'build-world.cjs'), 'utf8');
  const start = text.indexOf('const POLITIES = [];');
  const end = text.indexOf('// Topography:');
  if (start < 0 || end < 0 || end <= start) throw new Error('cannot locate the polity table');
  const factory = new Function(`${text.slice(start, end)}; return { POLITIES, NATIONS };`);
  return factory();
}

function loadReference(file) {
  const full = path.join(REFERENCE_DIR, file);
  const raw = fs.readFileSync(full);
  const json = JSON.parse(raw.toString('utf8'));
  if (json.type !== 'FeatureCollection' || !Array.isArray(json.features)) {
    throw new Error(`${file}: not a GeoJSON FeatureCollection`);
  }
  const hash = crypto.createHash('sha256').update(raw).digest('hex');
  return { file, json, hash };
}

// ---------------------------------------------------------------------------
// Grid rasterisation (scanline, even-odd per polygon)
// ---------------------------------------------------------------------------

const toPolygons = (geometry) => {
  if (!geometry) return [];
  if (geometry.type === 'Polygon') return [geometry.coordinates];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates;
  return [];
};

const closeRing = (ring) => {
  if (ring.length < 3) return ring.slice();
  const out = ring.map(([lon, lat]) => [lon, lat]);
  const [fx, fy] = out[0];
  const [lx, ly] = out[out.length - 1];
  if (fx !== lx || fy !== ly) out.push([fx, fy]);
  return out;
};

// Unwrap a ring so consecutive longitudes differ by less than 180°.  The
// antimeridian then falls inside the ring's coordinate span and the scanline
// fill can wrap columns modulo NX without producing a false world-wide span.
const unwrapRing = (ring) => {
  const closed = closeRing(ring);
  const out = [];
  let prev = null;
  for (const [lon, lat] of closed) {
    let x = lon;
    if (prev !== null) {
      while (x - prev > 180) x -= 360;
      while (prev - x > 180) x += 360;
    }
    out.push([x, lat]);
    prev = x;
  }
  return out;
};

const meanLon = (ring) => ring.reduce((sum, point) => sum + point[0], 0) / ring.length;

// d3-geo treats a clockwise (negative planar winding) outer ring as the small
// interior; orient outers clockwise and holes anticlockwise before measuring
// spherical area so a mis-wound ring cannot report the sphere's complement.
function planarArea(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i += 1) {
    sum += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return sum / 2;
}

function orientPolygon(polygon) {
  const rings = polygon.map((ring) => closeRing(ring));
  if (!rings.length || rings[0].length < 4) return rings;
  if (planarArea(rings[0]) > 0) rings[0].reverse();
  for (let h = 1; h < rings.length; h += 1) {
    if (rings[h].length >= 4 && planarArea(rings[h]) < 0) rings[h].reverse();
  }
  return rings;
}

const sphericalAreaKm2 = (polygons) => {
  let total = 0;
  for (const polygon of polygons) {
    let area = Math.abs(d3.geoArea({ type: 'Polygon', coordinates: polygon }));
    if (area > 2 * Math.PI) area = 4 * Math.PI - area;
    total += area;
  }
  return total * EARTH_RADIUS_KM * EARTH_RADIUS_KM;
};

function scanCrossings(ring, y) {
  const xs = [];
  for (let i = 0; i < ring.length - 1; i += 1) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[i + 1];
    if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
      xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
    }
  }
  return xs;
}

function rasterisePolygon(polygon, id, marks, touched, land) {
  if (!polygon.length || polygon[0].length < 4) return;
  const outer = unwrapRing(polygon[0]);
  const base = meanLon(outer);
  const rings = [outer];
  for (let h = 1; h < polygon.length; h += 1) {
    const hole = unwrapRing(polygon[h]);
    const shift = Math.round((base - meanLon(hole)) / 360) * 360;
    rings.push(hole.map(([x, y]) => [x + shift, y]));
  }
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const ring of rings) {
    for (const [, lat] of ring) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  }
  const jStart = Math.max(0, Math.ceil((minLat - LAT0) / STEP - 0.5));
  const jEnd = Math.min(NY - 1, Math.floor((maxLat - LAT0) / STEP - 0.5));
  for (let j = jStart; j <= jEnd; j += 1) {
    const y = LAT0 + STEP * (j + 0.5);
    const xs = [];
    for (const ring of rings) {
      for (const x of scanCrossings(ring, y)) xs.push(x);
    }
    if (xs.length < 2) continue;
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const from = Math.ceil((xs[k] - LON0) / STEP - 0.5);
      const to = Math.floor((xs[k + 1] - LON0) / STEP - 0.5);
      if (!(to >= from)) continue;
      for (let i = from; i <= to; i += 1) {
        const col = ((i % NX) + NX) % NX;
        const cell = j * NX + col;
        if (land && land[cell] !== 1) continue;
        if (marks[cell] === id) continue;
        marks[cell] = id;
        touched.push(cell);
      }
    }
  }
}

function rasteriseGeometry(geometry, id, marks, touched, land) {
  for (const polygon of toPolygons(geometry)) {
    rasterisePolygon(polygon, id, marks, touched, land);
  }
}

// ---------------------------------------------------------------------------
// Name normalisation and curated cross-language aliases
// ---------------------------------------------------------------------------

const STRIP_TOKENS = new Set([
  'the',
  'of',
  'and',
  'kingdom',
  'republic',
  'sultanate',
  'empire',
  'principality',
  'electorate',
  'grand',
  'duchy',
  'dukedom',
  'emirate',
  'beylik',
  'khanate',
  'regency',
  'colony',
  'colonie',
  'capitania',
  'virreinato',
  'viceroyalty',
  'estado',
  'province',
  'provincia',
  'repubblica',
  'regno',
  'royaume',
  'konigreich',
  'dynasty',
  'dynastie',
  'shogunate',
  'mandala',
  'state',
  'states',
  'sultan',
  'king',
  'emperor',
  'county',
  'colonies',
]);

function normaliseName(name) {
  const folded = String(name)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/ø/g, 'o')
    .replace(/đ/g, 'd')
    .replace(/ð/g, 'd')
    .replace(/þ/g, 'th')
    .replace(/æ/g, 'ae')
    .replace(/œ/g, 'oe')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const tokens = folded.split(' ').filter(Boolean);
  while (tokens.length > 1 && STRIP_TOKENS.has(tokens[0])) tokens.shift();
  const key = tokens.join(' ');
  // Non-Latin names have no a-z tokens; keep the raw lowercase form so they
  // still match their aliases instead of collapsing to the empty string.
  return key || String(name).trim().toLowerCase();
}

// Curated aliases for polities whose reference names are translated, scripted
// or titled differently.  Anything not listed falls back to geometry max-IoU.
const ALIASES = {
  France: ['République (Empire) française', 'République française', 'French Consulate'],
  'United Kingdom': ['United Kingdom of Great Britain and Ireland', 'British Empire'],
  Spain: ['España'],
  Portugal: ['Reino de Portugal'],
  Prussia: ['Königreich Preußen'],
  'Russian Empire': ['Российская империя'],
  'Ottoman Empire': ['دولتْ علیّه عثمانیّه'],
  'Qing Empire': ['大淸 ᡩᠠᡳ᠌ᠴᡳᠩ ᡤᡠᡵᡠᠨ'],
  'Tokugawa Japan': ['江戸幕府'],
  'Joseon Korea': ['朝鮮 조선'],
  'Denmark–Norway': ['Danmark-Norge'],
  Sweden: ['Sverige'],
  'Batavian Republic': ['Bataafs Gemenebest', 'Napoleonic Batavia Republic'],
  'Swiss Confederation': ['Schweizerische Eidgenossenschaft'],
  'Italian Republic': ['Repubblica Italiana', 'Italian Republic (Napoleonic)'],
  'Kingdom of Naples': ['Regno di Napoli'],
  'Papal States': ['Status Ecclesiasticus'],
  'Kingdom of Sardinia': ['Regno di Sardegna'],
  'Ligurian Republic': ['Repubblica Ligure'],
  'Qajar Persia': ['Iran'],
  'United States': ['United States of America'],
  'Dutch East Indies — Java & Madura': ['Nederlands-Indië', 'Dutch East Indies'],
  'New Spain': ['Nueva España'],
  Peru: ['Virreinato del Perú'],
  'New Granada': ['Virreinato de la Nueva Granada'],
  'Río de la Plata': ['Virreinato del Río de la Plata'],
  Haiti: ["Empire d'Haïti"],
  Morocco: ['Sharifian Empire', 'السلطنة الشريفة'],
  Siam: ['Rattanakosin Kingdom', 'Rattanakosin Kingdom Mandala'],
  'Nguyễn Vietnam': ['Đại Việt', '大越'],
  'Konbaung Burma': ['Konbaung Dynasty'],
  'Omani Empire': ['Sultanate of Oman'],
  'Wadai Sultanate': ['Wadai Empire'],
  'Johor–Riau–Lingga Sultanate': ['Sultanate of Johor'],
  'Portuguese Angola': ['África Ocidental Portuguesa'],
  'Portuguese Mozambique': ['Capitania-Geral de Moçambique, Sofala e Rios de Sena'],
  'Russian America': ['Русская Америка'],
  Newfoundland: ['Newfoundland Colony'],
  'Bahama Islands': ['Colony of the Bahamas'],
  'Trinidad and Tobago': ['Colony of Trinidad', 'Colony of Tobago'],
  'Île de France (Mauritius)': ['Île de France'],
  'Île Bourbon (Réunion)': ['La Réunion'],
  'Kazakh Junior Horde': ['Kazakh Khanate'],
  'Kazakh Middle Horde': ['Kazakh Khanate'],
  'Khanate of Bukhara': ['Emirate of Bukhara', 'امارت بخارا'],
  'Khanate of Khiva': ['خیوه خانلیگی'],
  'Khanate of Kokand': ['خان‌نشین خوقند', 'Khanate of Kokand'],
  'Kingdom of Bhutan': ['འབྲུག་རྒྱལ་ཁབ།'],
  'Maratha Empire': ['मराठा साम्राज्य'],
  'Sultanate of Kelantan': ['Kelantan'],
  'Sultanate of Pontianak': ['Pontianak Kadriyah Sultanate'],
  'Sultanate of Sulu': ['Kasultanan sin Sūg'],
  'Sultanate of Brunei': ['كسلطانن بروني'],
  'Sunanate of Surakarta': ['Surakarta Sunanate'],
  'Sultanate of Yogyakarta': ['Sultan of Yogyakarta'],
  'Kingdom of Luang Prabang': ['Kingdom of Luang Phrabang'],
  'Regency of Algiers': ['دولة الجزائر'],
  'Regency of Tunis': ['Beylik of Tunis'],
  'Regency of Tripoli': ['Karamanli Dynasty'],
  'Bamana Empire of Ségou': ['Bamana Empire'],
  'Kongo Kingdom': ['Kingdom of Kongo'],
  'Merina Kingdom': ["Fanjakan'Imerina"],
  'Cape Colony': ['British Cape Colony'],
  Ceylon: ['British Ceylon'],
  'Dutch East Indies — West Sumatra coast': ['Nederlands-Indië'],
  'Dutch East Indies — Eastern isles': ['Nederlands-Indië'],
};

const aliasIndex = new Map();
for (const [own, refs] of Object.entries(ALIASES)) {
  const ownKey = normaliseName(own);
  const keys = new Set([ownKey, ...refs.map(normaliseName)]);
  for (const key of keys) {
    if (!aliasIndex.has(key)) aliasIndex.set(key, new Set());
    for (const other of keys) aliasIndex.get(key).add(other);
  }
}

function nameKeys(name) {
  return aliasIndex.get(normaliseName(name)) || new Set([normaliseName(name)]);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function main() {
  const world = readWorldData();
  const { POLITIES, NATIONS } = readPolityTable();
  console.log(`polity table parsed: ${POLITIES.length}/${NATIONS.length} (polities/nations)`);
  const tableByName = new Map(POLITIES.map((polity) => [polity.name, polity]));
  const roster = world.countries;

  const topology = JSON.parse(fs.readFileSync(require.resolve('world-atlas/countries-110m.json'), 'utf8'));
  const collection = topojson.feature(topology, topology.objects.countries);
  const featureByName = new Map(collection.features.map((f) => [f.properties.name, f]));

  const cliopatria = loadReference('cliopatria-1804.geojson');
  const ohm = loadReference('ohm-1804.geojson');
  const reference = [];
  for (const dataset of [
    { name: 'cliopatria', data: cliopatria },
    { name: 'ohm', data: ohm },
  ]) {
    dataset.data.json.features.forEach((feature, index) => {
      reference.push({
        dataset: dataset.name,
        name: feature.properties.name || `(unnamed ${dataset.name} #${index})`,
        geometry: feature.geometry,
      });
    });
  }

  // Land mask from world-atlas (the same 110m source the atlas uses).
  const land = new Uint8Array(CELLS);
  const landGeometry = topojson.merge(topology, topology.objects.land.geometries);
  const landMarks = new Int32Array(CELLS).fill(-1);
  rasteriseGeometry(landGeometry, 0, landMarks, [], null);
  for (let cell = 0; cell < CELLS; cell += 1) if (landMarks[cell] === 0) land[cell] = 1;

  // Our polities, from the same lon/lat source geometry that feeds the
  // projected `d` paths in src/world-data.js (countries union + authored polys).
  const polityCells = [];
  const polityGeometries = [];
  const marks = new Int32Array(CELLS).fill(-1);
  roster.forEach((entry, id) => {
    const source = tableByName.get(entry.name);
    if (!source) throw new Error(`polity not found in build table: ${entry.name}`);
    const polygons = [];
    for (const name of source.countries || []) {
      const feature = featureByName.get(name);
      if (feature) for (const polygon of toPolygons(feature.geometry)) polygons.push(orientPolygon(polygon));
    }
    for (const ring of source.polys || []) polygons.push(orientPolygon([ring]));
    const touched = [];
    if (polygons.length) {
      rasteriseGeometry({ type: 'MultiPolygon', coordinates: polygons }, id, marks, touched, land);
    }
    polityCells.push(touched);
    polityGeometries.push({ type: 'MultiPolygon', coordinates: polygons });
  });

  // Reference features.
  const referenceCells = [];
  const referenceMarks = new Int32Array(CELLS).fill(-1);
  reference.forEach((feature, id) => {
    const touched = [];
    rasteriseGeometry(feature.geometry, id, referenceMarks, touched, land);
    referenceCells.push(touched);
  });

  const cellToReferences = new Map();
  referenceCells.forEach((cells, rid) => {
    for (const cell of cells) {
      const list = cellToReferences.get(cell);
      if (list) list.push(rid);
      else cellToReferences.set(cell, [rid]);
    }
  });

  const referenceByName = new Map();
  reference.forEach((feature, rid) => {
    const key = normaliseName(feature.name);
    if (!referenceByName.has(key)) referenceByName.set(key, []);
    referenceByName.get(key).push(rid);
  });

  const referenceOverlap = new Uint8Array(reference.length);
  const results = roster.map((entry, id) => {
    const source = tableByName.get(entry.name);
    const cells = polityCells[id];
    const cellCount = cells.length;
    const areaKm2 = sphericalAreaKm2(polityGeometries[id].coordinates);

    const counts = new Map();
    for (const cell of cells) {
      const rids = cellToReferences.get(cell);
      if (!rids) continue;
      for (const rid of rids) {
        counts.set(rid, (counts.get(rid) || 0) + 1);
        referenceOverlap[rid] = 1;
      }
    }

    const metrics = (rid) => {
      const inter = counts.get(rid) || 0;
      const union = cellCount + referenceCells[rid].length - inter;
      return { iou: union ? inter / union : 0, coverage: cellCount ? inter / cellCount : 0 };
    };

    const nameMatches = new Set();
    for (const key of nameKeys(entry.name)) {
      for (const rid of referenceByName.get(key) || []) nameMatches.add(rid);
    }

    let chosen = null;
    let method = 'none';
    if (nameMatches.size) {
      method = 'name';
      for (const rid of nameMatches) {
        const scored = metrics(rid);
        if (!chosen || scored.iou > chosen.iou) {
          chosen = { rid, ...scored, name: reference[rid].name, dataset: reference[rid].dataset };
        }
      }
    } else if (counts.size) {
      method = 'geometry';
      for (const rid of counts.keys()) {
        const scored = metrics(rid);
        if (!chosen || scored.iou > chosen.iou) {
          chosen = { rid, ...scored, name: reference[rid].name, dataset: reference[rid].dataset };
        }
      }
    }

    const flags = [];
    if (!chosen) flags.push('no-match');
    else if (chosen.iou < IOU_FLAG) flags.push('iou<0.6');
    if (cellCount === 0) flags.push('below-grid');

    const sources = [];
    if (source.countries && source.countries.length) sources.push('countries');
    if (source.polys && source.polys.length) sources.push('polys');
    let geometrySource = 'none';
    if (sources.length === 2) geometrySource = 'countries union + authored polys';
    else if (sources[0] === 'countries') geometrySource = 'modern countries union';
    else if (sources[0] === 'polys') geometrySource = 'authored polys';

    return {
      name: entry.name,
      kind: entry.kind,
      group: entry.group,
      region: entry.region,
      geometrySource,
      areaKm2: Math.round(areaKm2),
      cells: cellCount,
      match: chosen
        ? {
            dataset: chosen.dataset,
            name: chosen.name,
            method,
            iou: Number(chosen.iou.toFixed(4)),
            coverage: Number(chosen.coverage.toFixed(4)),
          }
        : null,
      flags,
      score: Math.round(areaKm2 * (1 - (chosen ? chosen.iou : 0))),
    };
  });

  const offenders = results
    .filter((entry) => entry.flags.length)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const top = offenders.slice(0, TOP_N);
  const unmatchedOurs = results.filter((entry) => entry.flags.includes('no-match'));
  const unmatchedReference = reference.filter((feature, rid) => !referenceOverlap[rid]);

  const landCells = land.reduce((sum, value) => sum + value, 0);
  const byName = [...results].sort((a, b) => a.name.localeCompare(b.name));

  const summary = {
    polities: results.length,
    withMatches: results.filter((entry) => entry.match).length,
    nameMatched: results.filter((entry) => entry.match && entry.match.method === 'name').length,
    geometryMatched: results.filter((entry) => entry.match && entry.match.method === 'geometry').length,
    noMatch: unmatchedOurs.length,
    flaggedIoU: results.filter((entry) => entry.flags.includes('iou<0.6')).length,
    belowGrid: results.filter((entry) => entry.flags.includes('below-grid')).length,
    unmatchedReference: unmatchedReference.length,
    landCells,
  };

  const dataset = {
    method: {
      grid: `${STEP}° lon/lat cell centres (${NX}×${NY}); land cells only (world-atlas 110m land)`,
      iou: '|A∩B| / |A∪B| over land-cell sets',
      coverage: '|A∩B| / |A|',
      matching: 'name normalisation + curated aliases first, otherwise geometry max-IoU',
      flag: `iou < ${IOU_FLAG} or no match`,
      ranking: 'area_km² × (1 − IoU)',
      area: 'd3.geoArea of the pre-projection lon/lat source geometry',
      geometrySource: 'scripts/build-world.cjs polity table (countries union vs authored polys)',
    },
    inputs: {
      polities: 'src/world-data.js (roster) + scripts/build-world.cjs (source geometry)',
      cliopatria: {
        file: cliopatria.file,
        sha256: cliopatria.hash,
        features: cliopatria.json.features.length,
      },
      ohm: { file: ohm.file, sha256: ohm.hash, features: ohm.json.features.length },
    },
    summary,
    top15: top,
    polities: byName,
    unmatchedPolities: unmatchedOurs.map((entry) => entry.name),
    unmatchedReferenceFeatures: unmatchedReference.map((feature) => ({
      dataset: feature.dataset,
      name: feature.name,
    })),
  };

  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(EVIDENCE_DIR, '004-border-comparison.json'),
    `${JSON.stringify(dataset, null, 2)}\n`,
  );
  fs.writeFileSync(path.join(EVIDENCE_DIR, '004-border-comparison.md'), renderMarkdown(dataset));

  printTop(top);
  console.log(
    `\n${summary.withMatches}/${summary.polities} polities matched ` +
      `(${summary.nameMatched} by name, ${summary.geometryMatched} by geometry); ` +
      `${summary.noMatch} no-match, ${summary.flaggedIoU} flagged iou<${IOU_FLAG}, ` +
      `${summary.belowGrid} below grid, ${summary.unmatchedReference} reference features unmatched.`,
  );
  console.log('wrote wiki/evidence/004-border-comparison.{json,md}');
}

// ---------------------------------------------------------------------------
// Reporting
// ---------------------------------------------------------------------------

const pad = (value, width) => String(value).padEnd(width);
const num = (value) => Number(value).toLocaleString('en-GB');

function printTop(top) {
  console.log(
    `${pad('#', 3)}${pad('polity', 34)}${pad('source', 30)}${pad('match', 34)}` +
      `${pad('dataset', 12)}${pad('iou', 8)}${pad('cov', 8)}${pad('area km²', 12)}score`,
  );
  top.forEach((entry, index) => {
    const match = entry.match;
    console.log(
      `${pad(index + 1, 3)}${pad(entry.name, 34)}${pad(entry.geometrySource, 30)}` +
        `${pad(match ? match.name : '—', 34)}` +
        `${pad(match ? match.dataset : '—', 12)}` +
        `${pad(match ? match.iou.toFixed(3) : '—', 8)}` +
        `${pad(match ? match.coverage.toFixed(3) : '—', 8)}` +
        `${pad(num(entry.areaKm2), 12)}${num(entry.score)}`,
    );
  });
}

function renderMarkdown(dataset) {
  const { summary, top15, polities, unmatchedReferenceFeatures } = dataset;
  const lines = [];
  lines.push('# 004 — Border reconciliation audit (round 3a)');
  lines.push('');
  lines.push(
    'Audit-only comparison of our 204 polities against Cliopatria v0.2.2 and ' +
      'OpenHistoricalMap 1804. No geometry was changed in this pass.',
  );
  lines.push('');
  lines.push('## Summary');
  lines.push('');
  lines.push(`- Polities audited: **${summary.polities}**`);
  lines.push(
    `- Matched: **${summary.withMatches}** (${summary.nameMatched} by name, ` +
      `${summary.geometryMatched} by geometry max-IoU)`,
  );
  lines.push(
    `- No match: **${summary.noMatch}** · flagged IoU < ${IOU_FLAG}: **${summary.flaggedIoU}** · ` +
      `below grid (< 1 cell): **${summary.belowGrid}**`,
  );
  lines.push(`- Land cells on the grid: ${num(summary.landCells)}`);
  lines.push(`- Reference features unmatched: ${summary.unmatchedReference}`);
  lines.push('');
  lines.push('## Method');
  lines.push('');
  lines.push('- Grid: 0.25° lon/lat cell centres (1440×720); only land cells (world-atlas 110m land).');
  lines.push(
    '- Cells rasterised by scanline with the even-odd rule; rings unwrapped across the antimeridian.',
  );
  lines.push(
    '- Our polity cells come from the same lon/lat source geometry that generates the projected ' +
      '`d` paths in `src/world-data.js`: the `countries` union (world-atlas 110m) plus authored `polys`.',
  );
  lines.push('- IoU = |A∩B| / |A∪B| over land-cell sets; coverage = |A∩B| / |A|.');
  lines.push(
    '- Match selection: name normalisation (diacritics folded, title words stripped, curated ' +
      'cross-language aliases) first; otherwise the reference feature with maximum IoU.',
  );
  lines.push(`- Flags: \`iou<${IOU_FLAG}\` and \`no-match\`; ranking = area × (1 − IoU).`);
  lines.push(
    '- Deterministic: no randomness, no timestamps; dataset sha256 hashes are recorded in the JSON.',
  );
  lines.push('');
  lines.push('## Top 15 offenders (area × (1 − IoU))');
  lines.push('');
  lines.push(
    '| # | Polity | Geometry source | Matched feature | Dataset | Method | IoU | Coverage | Area km² | Score | Flags |',
  );
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  top15.forEach((entry) => {
    const match = entry.match;
    lines.push(
      `| ${top15.indexOf(entry) + 1} | ${entry.name} | ${entry.geometrySource} | ` +
        `${match ? match.name : '—'} | ${match ? match.dataset : '—'} | ` +
        `${match ? match.method : '—'} | ${match ? match.iou.toFixed(3) : '—'} | ` +
        `${match ? match.coverage.toFixed(3) : '—'} | ${num(entry.areaKm2)} | ` +
        `${num(entry.score)} | ${entry.flags.join(', ') || 'ok'} |`,
    );
  });
  lines.push('');
  lines.push('## Polities with no match');
  lines.push('');
  const noMatch = polities.filter((entry) => entry.flags.includes('no-match'));
  if (noMatch.length) {
    for (const entry of noMatch) {
      lines.push(
        `- ${entry.name} — ${entry.geometrySource}, ${num(entry.areaKm2)} km², ` +
          `${entry.cells} cells${entry.flags.includes('below-grid') ? ' (below grid)' : ''}`,
      );
    }
  } else {
    lines.push('- None.');
  }
  lines.push('');
  lines.push('## Reference features with no match');
  lines.push('');
  if (unmatchedReferenceFeatures.length) {
    for (const feature of unmatchedReferenceFeatures) {
      lines.push(`- ${feature.dataset}: ${feature.name}`);
    }
  } else {
    lines.push('- None.');
  }
  lines.push('');
  lines.push('## All flagged polities');
  lines.push('');
  lines.push('| Polity | Region | Geometry source | Matched feature | IoU | Coverage | Area km² | Flags |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
  polities
    .filter((entry) => entry.flags.length)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .forEach((entry) => {
      const match = entry.match;
      lines.push(
        `| ${entry.name} | ${entry.region} | ${entry.geometrySource} | ` +
          `${match ? match.name : '—'} | ${match ? match.iou.toFixed(3) : '—'} | ` +
          `${match ? match.coverage.toFixed(3) : '—'} | ${num(entry.areaKm2)} | ` +
          `${entry.flags.join(', ')} |`,
      );
    });
  lines.push('');
  lines.push('## Caveats');
  lines.push('');
  lines.push(
    '- **Cliopatria shapes are hand-drawn atlas polygons.** Coastlines and inland borders are ' +
      'generalised, so a shape may be systematically offset from the modern base geometry even ' +
      'where the historical claim agrees.',
  );
  lines.push(
    '- **OHM is crowd-traced and heterogeneous.** Precision, completeness and overlap vary by ' +
      'region and contributor; multilingual names and duplicate relations are normal.',
  );
  lines.push(
    '- **0.25° quantisation.** Each cell is ~27.8 km at the equator; small polities (Ragusa, ' +
      'Andorra, Liechtenstein, Pacific atolls) can fall below one cell and are reported as ' +
      '`no-match`/`below-grid` rather than scored.',
  );
  lines.push(
    '- **Africa is sparse in both references.** Large parts of the interior are unrepresented, ' +
      'so African no-match results reflect reference coverage at least as much as our borders.',
  );
  lines.push(
    '- **Ranking bias.** `area × (1 − IoU)` favours large polities; a large polity with a ' +
      'partially overlapping reference shape outranks a small polity with no reference at all.',
  );
  lines.push(
    '- **IoU is not a correctness verdict.** Both references are interpretations of 1804; a low ' +
      'IoU flags a review candidate, not necessarily an error in our map.',
  );
  lines.push(
    '- **Name-only matches with IoU 0** point at reference defects as often as ours: Cliopatria’s ' +
      '`British Cape Colony` polygon sits at 13°W, 8°N, and its `Île de France`/`La Réunion` ' +
      'equivalents fall below one grid cell.',
  );
  lines.push(
    '- **Antarctica has no reference counterpart** (Terra Australis was unexplored in 1804); it is ' +
      'scored as a no-match from its modern outline and dominates the ranking by area alone.',
  );
  lines.push('');
  return `${lines.join('\n')}\n`;
}

main();
