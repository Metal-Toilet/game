'use strict';

// Static relief layers (spec 012): land, coast, graticule, hillshade relief,
// ridge crests and ice.  Everything here depends only on the world-atlas
// topology, the shared projection and the topography data in data/ridges.js —
// never on the political tables — so the build can cache the result.

const topojson = require('topojson-client');
const d3 = require('d3-geo');
const { geoPath, project, roundPath } = require('./lib/geo.cjs');
const { TOPO } = require('./data/ridges.js');

function buildRelief(topology) {
  const countriesObject = topology.objects.countries;
  const geomByName = new Map(countriesObject.geometries.map((g) => [g.properties.name, g]));

  // -------------------------------------------------------------------------
  // Relief raster: 1.25 degree cells, NW hillshade, five light-to-dark buckets.
  // -------------------------------------------------------------------------

  const gridStep = 1.25;
  const nx = Math.round(360 / gridStep);
  const ny = Math.round(180 / gridStep);
  const KM_PER_DEG = 111.32;

  const inRing = (lon, lat, ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };

  const inArea = (lon, lat, pts) => {
    let parity = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) parity = !parity;
    }
    return parity;
  };

  const segmentDistanceKm = (lon, lat, a, b) => {
    const kx = KM_PER_DEG * Math.cos((lat * Math.PI) / 180);
    const ky = KM_PER_DEG;
    const px = (lon - a[0]) * kx;
    const py = (lat - a[1]) * ky;
    const qx = (lon - b[0]) * kx;
    const qy = (lat - b[1]) * ky;
    const dx = qx - px;
    const dy = qy - py;
    const lengthSq = dx * dx + dy * dy;
    let t = lengthSq ? -(px * dx + py * dy) / lengthSq : 0;
    t = Math.max(0, Math.min(1, t));
    const cx = px + t * dx;
    const cy = py + t * dy;
    return Math.hypot(cx, cy);
  };

  const elevationAt = (lon, lat) => {
    let h = 0;
    for (const feature of TOPO) {
      if (feature.t === 'ridge') {
        let best = Infinity;
        for (let i = 1; i < feature.pts.length; i += 1) {
          const d = segmentDistanceKm(lon, lat, feature.pts[i - 1], feature.pts[i]);
          if (d < best) best = d;
        }
        if (best < feature.w * 3.2) {
          const falloff = Math.exp(-((best / feature.w) ** 2));
          if (falloff > 0.002) h += feature.h * falloff;
        }
      } else if (inArea(lon, lat, feature.pts)) {
        const factor = feature.t === 'lowland' ? 0.35 : feature.t === 'ice' ? 0.9 : 1;
        h = Math.max(h, feature.h * factor);
      }
    }
    return Math.min(h, 9000);
  };

  const landFeature = topojson.merge(topology, countriesObject.geometries);
  const nodeH = new Float64Array((nx + 1) * (ny + 1));
  const nodeShade = new Float64Array((nx + 1) * (ny + 1));

  for (let j = 0; j <= ny; j += 1) {
    const lat = -90 + j * gridStep;
    for (let i = 0; i <= nx; i += 1) {
      nodeH[j * (nx + 1) + i] = elevationAt(-180 + i * gridStep, lat);
    }
  }

  const light = (() => {
    const v = [-0.62, 0.62, 0.7];
    const len = Math.hypot(...v);
    return v.map((n) => n / len);
  })();

  for (let j = 0; j <= ny; j += 1) {
    const lat = -90 + j * gridStep;
    const kx = KM_PER_DEG * Math.max(0.08, Math.cos((lat * Math.PI) / 180));
    const ky = KM_PER_DEG;
    for (let i = 0; i <= nx; i += 1) {
      const idx = j * (nx + 1) + i;
      const west = nodeH[j * (nx + 1) + Math.max(0, i - 1)];
      const east = nodeH[j * (nx + 1) + Math.min(nx, i + 1)];
      const south = nodeH[Math.max(0, j - 1) * (nx + 1) + i];
      const north = nodeH[Math.min(ny, j + 1) * (nx + 1) + i];
      const dx = 2 * kx * gridStep;
      const dy = 2 * ky * gridStep;
      const gx = (east - west) / dx;
      const gy = (north - south) / dy;
      const norm = Math.hypot(gx, gy, 1);
      const shade = (-gx * light[0] - gy * light[1] + light[2]) / norm;
      nodeShade[idx] = shade;
    }
  }

  const cells = [];
  for (let j = 0; j < ny; j += 1) {
    const lat = -90 + (j + 0.5) * gridStep;
    for (let i = 0; i < nx; i += 1) {
      const lon = -180 + (i + 0.5) * gridStep;
      if (!d3.geoContains(landFeature, [lon, lat])) continue;
      const s0 = nodeShade[j * (nx + 1) + i];
      const s1 = nodeShade[j * (nx + 1) + i + 1];
      const s2 = nodeShade[(j + 1) * (nx + 1) + i];
      const s3 = nodeShade[(j + 1) * (nx + 1) + i + 1];
      const shade = (s0 + s1 + s2 + s3) / 4;
      cells.push({ i, j, shade });
    }
  }

  // Rank-based buckets guarantee five populated hillshade bands even when many
  // cells share the same shade value. Bucket 0 is the lightest (NW-facing).
  const ranked = cells.map((_, index) => index);
  ranked.sort((a, b) => cells[a].shade - cells[b].shade);
  ranked.forEach((index, rank) => {
    cells[index].bucket = 4 - Math.min(4, Math.floor((rank / cells.length) * 5));
  });

  const cellByRow = new Map();
  for (const cell of cells) {
    if (!cellByRow.has(cell.j)) cellByRow.set(cell.j, new Map());
    cellByRow.get(cell.j).set(cell.i, cell.bucket);
  }

  const relief = [[], [], [], [], []];
  const rowPoints = (j, start, end, southern) => {
    const lat = -90 + (southern ? j : j + 1) * gridStep;
    const pts = [];
    for (let i = start; i <= end; i += 1) {
      const lon = -180 + i * gridStep;
      pts.push(project(lon, lat));
    }
    return pts;
  };

  for (const j of [...cellByRow.keys()].sort((a, b) => a - b)) {
    const row = cellByRow.get(j);
    const indices = [...row.keys()].sort((a, b) => a - b);
    let runStart = null;
    let runBucket = null;
    const flush = (endExclusive) => {
      if (runStart === null) return;
      const top = rowPoints(j, runStart, endExclusive, false);
      const bottom = rowPoints(j, runStart, endExclusive, true).reverse();
      const pts = [...top, ...bottom];
      let d = `M${Math.round(pts[0][0] * 10) / 10},${Math.round(pts[0][1] * 10) / 10}`;
      for (let k = 1; k < pts.length; k += 1) {
        d += `L${Math.round(pts[k][0] * 10) / 10},${Math.round(pts[k][1] * 10) / 10}`;
      }
      relief[runBucket].push(`${d}Z`);
      runStart = null;
      runBucket = null;
    };
    let previous = null;
    for (const i of indices) {
      const bucket = row.get(i);
      if (runStart !== null && (i !== previous + 1 || bucket !== runBucket)) flush(previous + 1);
      if (runStart === null) {
        runStart = i;
        runBucket = bucket;
      }
      previous = i;
    }
    flush(previous + 1);
  }

  const reliefPaths = relief.map((runs) => runs.join(''));

  const crestGeometry = {
    type: 'MultiLineString',
    coordinates: TOPO.filter((f) => f.t === 'ridge').map((f) => f.pts),
  };
  const crest = roundPath(geoPath(crestGeometry));

  const iceGeometries = ['Greenland', 'Antarctica'].map((name) => geomByName.get(name)).filter(Boolean);
  const ice = roundPath(geoPath(topojson.merge(topology, iceGeometries)));

  // -------------------------------------------------------------------------
  // Physical framing layers
  // -------------------------------------------------------------------------

  const land = roundPath(geoPath(landFeature));
  const coast = roundPath(geoPath(topojson.mesh(topology, countriesObject, (a, b) => a === b)));
  const graticule = roundPath(geoPath(d3.geoGraticule10()));

  return {
    land,
    coast,
    graticule,
    relief: reliefPaths,
    crest,
    ice,
    stats: { cells: cells.length, buckets: reliefPaths.filter(Boolean).length },
  };
}

module.exports = { buildRelief };
