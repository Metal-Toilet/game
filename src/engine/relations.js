import { WORLD } from '../world-data.js';
import { universeIds } from './state.js';
import { clamp, round6 } from './util.js';
import { ideologyFor, regimeFor } from './politics.js';

// Spec 015 §3: pairIndex = min(i,j)·333 + max(i,j) over sorted universeIds().
export const PAIR_STRIDE = 333;

export const FLAGS = {
  alliance: 1,
  nonAggression: 2,
  tradeAgreement: 4,
  claimA: 8,
  claimB: 16,
  client: 32,
  atWar: 64,
  tradeSanction: 128,
};

export const FLAG_MASK = 255;
export const STORAGE_STANCE = 10;

export const RIVALRIES = [
  ['United Kingdom', 'France'],
  ['Russian Empire', 'Ottoman Empire'],
  ['France', 'Habsburg Monarchy'],
  ['Spain', 'Portugal'],
];

export const IDEOLOGY_INDEX = {
  absolutism: 0,
  theocratic: 1,
  customary: 2,
  mercantilism: 3,
  constitutionalism: 4,
};

export const RECOGNITION = ['recognized', 'limited', 'contested', 'none'];
export const WAR_STATUS = ['peace', 'war', 'armistice'];

let orderCache = null;

export function pairOrder() {
  if (orderCache === null) {
    const ids = universeIds();
    const index = new Map();
    ids.forEach((id, i) => index.set(id, i));
    orderCache = { ids, index };
  }
  return orderCache;
}

export function pairIndex(i, j) {
  return i < j ? i * PAIR_STRIDE + j : j * PAIR_STRIDE + i;
}

export function decodePairIndex(value) {
  const i = Math.floor(value / PAIR_STRIDE);
  return [i, value - i * PAIR_STRIDE];
}

export function pairIndexFor(a, b) {
  const { index } = pairOrder();
  const i = index.get(a);
  const j = index.get(b);
  if (i === undefined || j === undefined) throw new Error(`unknown relation pair ${a}/${b}`);
  return pairIndex(i, j);
}

export function pairKey(a, b) {
  return a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
}

const rivalryKeys = new Set(RIVALRIES.map(([a, b]) => pairKey(a, b)));

export function isRivalry(a, b) {
  return rivalryKeys.has(pairKey(a, b));
}

export function trust0(stance) {
  return round6(clamp(35 + 0.4 * stance, 15, 70));
}

// ---------------------------------------------------------------------------
// Static geometry context from WORLD.gridMeta (spec 015 §2/§4.1).
// ---------------------------------------------------------------------------

let gridMetaCache = null;

export function gridMeta() {
  if (gridMetaCache === null) {
    const meta = WORLD.gridMeta;
    if (!meta || !meta.owners || !Array.isArray(meta.adjacency)) {
      throw new Error('WORLD.gridMeta is missing — run "npm run world"');
    }
    const adjacency = new Set();
    for (const [a, b] of meta.adjacency) adjacency.add(pairKey(a, b));
    gridMetaCache = { owners: meta.owners, adjacency, adjacencyList: meta.adjacency };
  }
  return gridMetaCache;
}

const contextCache = new WeakMap();

export function structuralContext(world) {
  let context = contextCache.get(world);
  if (context) return context;
  const meta = gridMeta();
  const domainArea = new Map();
  for (const [name, owner] of Object.entries(meta.owners)) {
    if (!owner.areaPx) continue;
    let byRegion = domainArea.get(owner.domain);
    if (!byRegion) {
      byRegion = new Map();
      domainArea.set(owner.domain, byRegion);
    }
    byRegion.set(owner.region, (byRegion.get(owner.region) || 0) + owner.areaPx);
  }
  const regionOf = (id) => {
    const nation = world.nations[id];
    if (nation && nation.region) return nation.region;
    const owner = meta.owners[id];
    return owner ? owner.region : null;
  };
  const domainOf = (id) => {
    const owner = meta.owners[id];
    return owner ? owner.domain : id;
  };
  context = { meta, domainArea, regionOf, domainOf };
  contextCache.set(world, context);
  return context;
}

function hasBorder(context, a, b) {
  return context.meta.adjacency.has(pairKey(a, b));
}

function colonialOverlap(context, a, b) {
  const domainA = context.domainOf(a);
  const domainB = context.domainOf(b);
  if (domainA === domainB) return 0;
  const homeA = context.regionOf(domainA);
  const homeB = context.regionOf(domainB);
  const areaA = context.domainArea.get(domainA) || new Map();
  const areaB = context.domainArea.get(domainB) || new Map();
  for (const [region, px] of areaA) {
    if (region === homeA || region === homeB) continue;
    if (px >= 200 && (areaB.get(region) || 0) >= 200) return 1;
  }
  return 0;
}

function ideologyIndex(nation) {
  const ideology = ideologyFor(nation.regime ?? regimeFor(nation));
  return IDEOLOGY_INDEX[ideology] ?? 2;
}

// Static parts of the stance formula (border, colonial overlap, ideology, rivalry,
// regional layout). Only dev/capacity drift, so those terms are recomputed each call.
const partsCache = new WeakMap();

function partsFor(world, a, b) {
  let byPair = partsCache.get(world);
  if (!byPair) {
    byPair = new Map();
    partsCache.set(world, byPair);
  }
  const key = pairIndexFor(a, b);
  let parts = byPair.get(key);
  if (parts) return parts;
  const context = structuralContext(world);
  const nationA = world.nations[a];
  const nationB = world.nations[b];
  if (!nationA || !nationB) throw new Error(`unknown structural pair ${a}/${b}`);
  const sameRegion = nationA.region === nationB.region;
  const border = hasBorder(context, a, b) ? 1 : 0;
  const overlap = colonialOverlap(context, a, b);
  const ideology = Math.abs(ideologyIndex(nationA) - ideologyIndex(nationB)) / 3;
  const rivalry = isRivalry(a, b) ? 1 : 0;
  parts = {
    base: -10 * border - 20 * overlap - 15 * ideology - 30 * rivalry + (sameRegion ? 5 : 0),
    // −10·|Δdev|/50, plus +15·|Δdev|/100 when regions differ.
    devCoefficient: sameRegion ? -0.2 : -0.05,
  };
  byPair.set(key, parts);
  return parts;
}

function greatPowerFlag(world, a, b) {
  const nationA = world.nations[a];
  const nationB = world.nations[b];
  return nationA.dev >= 45 && nationA.capacity >= 50 && nationB.dev >= 45 && nationB.capacity >= 50 ? 1 : 0;
}

function structuralFromParts(world, a, b, parts) {
  const nationA = world.nations[a];
  const nationB = world.nations[b];
  const raw =
    parts.base -
    15 * greatPowerFlag(world, a, b) +
    parts.devCoefficient * Math.abs(nationA.dev - nationB.dev);
  return round6(clamp(raw, -100, 100));
}

export function structural(world, a, b) {
  return structuralFromParts(world, a, b, partsFor(world, a, b));
}

// ---------------------------------------------------------------------------
// Sparse relation store (sorted array of [pairIndex, stance, trust, flags]).
// ---------------------------------------------------------------------------

function findIndex(relations, value) {
  let low = 0;
  let high = relations.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const current = relations[mid][0];
    if (current === value) return mid;
    if (current < value) low = mid + 1;
    else high = mid - 1;
  }
  return -(low + 1);
}

export function findRelation(world, a, b) {
  const value = pairIndexFor(a, b);
  const index = findIndex(world.relations, value);
  return index >= 0 ? world.relations[index] : null;
}

function ensureStored(world, a, b, stance, trust, flags) {
  const value = pairIndexFor(a, b);
  const index = findIndex(world.relations, value);
  const roundedStance = round6(clamp(stance, -100, 100));
  const roundedTrust = round6(clamp(trust, 0, 100));
  if (flags === 0 && Math.abs(roundedStance) < STORAGE_STANCE) {
    if (index >= 0) world.relations.splice(index, 1);
    return null;
  }
  if (index >= 0) {
    const entry = world.relations[index];
    entry[1] = roundedStance;
    entry[2] = roundedTrust;
    entry[3] = flags;
    return entry;
  }
  const entry = [value, roundedStance, roundedTrust, flags];
  world.relations.splice(-index - 1, 0, entry);
  return entry;
}

export function stanceOf(world, a, b) {
  const entry = findRelation(world, a, b);
  return entry ? entry[1] : 0;
}

export function trustOf(world, a, b) {
  const entry = findRelation(world, a, b);
  return entry ? entry[2] : 35;
}

export function flagsOf(world, a, b) {
  const entry = findRelation(world, a, b);
  return entry ? entry[3] : 0;
}

export function setFlags(world, a, b, bits) {
  const entry = findRelation(world, a, b);
  if (entry) {
    entry[3] = (entry[3] | bits) & FLAG_MASK;
    return entry;
  }
  return ensureStored(world, a, b, 0, 35, bits & FLAG_MASK);
}

export function clearFlags(world, a, b, bits) {
  const entry = findRelation(world, a, b);
  if (!entry) return null;
  entry[3] = entry[3] & ~bits & FLAG_MASK;
  if (entry[3] === 0 && Math.abs(entry[1]) < STORAGE_STANCE) {
    world.relations.splice(findIndex(world.relations, entry[0]), 1);
    return null;
  }
  return entry;
}

export function setStance(world, a, b, stance, trust = null) {
  const entry = findRelation(world, a, b);
  const nextTrust = trust === null ? (entry ? entry[2] : 35) : trust;
  return ensureStored(world, a, b, stance, nextTrust, entry ? entry[3] : 0);
}

// §9.2: sorted, unique non-aggression expiry table keyed by pairIndex.
export function setNonAggression(world, pair, expiry) {
  if (!Array.isArray(world.nonAggression)) world.nonAggression = [];
  const list = world.nonAggression;
  let low = 0;
  let high = list.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const current = list[mid][0];
    if (current === pair) {
      list[mid][1] = { year: expiry.year, month: expiry.month };
      return list[mid];
    }
    if (current < pair) low = mid + 1;
    else high = mid - 1;
  }
  const entry = [pair, { year: expiry.year, month: expiry.month }];
  list.splice(low, 0, entry);
  return entry;
}

// §9.2: treat a pair as non-aggressive while now <= expiry (inclusive); on the first
// tick past it, remove the entry and clear the flag. Declaration blocking is diplomacy's job.
export function expireNonAggression(world) {
  const list = world.nonAggression;
  if (!Array.isArray(list) || list.length === 0) return list;
  const now = world.clock.year * 12 + world.clock.month;
  const { ids } = pairOrder();
  for (let index = list.length - 1; index >= 0; index--) {
    const [pair, expiry] = list[index];
    if (now <= expiry.year * 12 + expiry.month) continue;
    list.splice(index, 1);
    const [i, j] = decodePairIndex(pair);
    clearFlags(world, ids[i], ids[j], FLAGS.nonAggression);
  }
  return list;
}

// ---------------------------------------------------------------------------
// Initial state: structural stances, claims (§4.4), seeded 1804 pair state.
// ---------------------------------------------------------------------------

function seedClaims(world, entries) {
  const meta = gridMeta();
  const { index } = pairOrder();
  const countries = WORLD.countries;
  const gridId = new Map(countries.map((country, i) => [country.name, i + 1]));
  for (const country of countries) {
    if (country.kind !== 'contested' && country.kind !== 'partitioned') continue;
    let best = null;
    for (const [a, b, shared] of meta.adjacencyList) {
      let other = null;
      if (a === country.name) other = b;
      else if (b === country.name) other = a;
      if (!other) continue;
      if (
        best === null ||
        shared > best.shared ||
        (shared === best.shared && gridId.get(other) < gridId.get(best.name))
      ) {
        best = { name: other, shared };
      }
    }
    if (!best) continue;
    const claimant = index.get(country.name);
    const target = index.get(best.name);
    const bit = claimant < target ? FLAGS.claimA : FLAGS.claimB;
    const value = pairIndex(claimant, target);
    const entry = entries.get(value);
    if (entry) entry[3] |= bit;
    else entries.set(value, [value, structural(world, country.name, best.name), 35, bit]);
  }
}

export function initRelations(world) {
  const { ids } = pairOrder();
  const entries = new Map();
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const stance = structural(world, ids[i], ids[j]);
      if (Math.abs(stance) < STORAGE_STANCE) continue;
      entries.set(pairIndex(i, j), [pairIndex(i, j), stance, trust0(stance), 0]);
    }
  }
  seedClaims(world, entries);

  // §7.1 (016): the two seeded alliances also carry the trade-pact bit.
  const seeded = [
    ['United Kingdom', 'France', -60, 10, FLAGS.atWar],
    ['France', 'Spain', 40, 55, FLAGS.alliance | FLAGS.tradeAgreement],
    ['United Kingdom', 'Portugal', 45, 60, FLAGS.alliance | FLAGS.tradeAgreement],
  ];
  for (const [a, b, stance, trust, flags] of seeded) {
    const value = pairIndexFor(a, b);
    const entry = entries.get(value);
    if (entry) {
      entry[1] = round6(stance);
      entry[2] = round6(trust);
      entry[3] |= flags;
    } else {
      entries.set(value, [value, round6(stance), round6(trust), flags]);
    }
  }

  world.relations = [...entries.values()].sort((left, right) => left[0] - right[0]);
  for (const id of ['United Kingdom', 'France']) {
    if (world.nations[id]) world.nations[id].warStatus = 'war';
  }
  return world.relations;
}

// ---------------------------------------------------------------------------
// Drift (§4.2) and war pins.
// ---------------------------------------------------------------------------

export function structuralCached(world, a, b) {
  return structural(world, a, b);
}

// Dense per-pair static table for the drift sweep: typed-array lookups beat 23k Map
// reads per tick, and only the dev gap (plus the great-power flag) is dynamic.
const partsTableCache = new WeakMap();
const PAIR_TABLE_SIZE = PAIR_STRIDE * PAIR_STRIDE + PAIR_STRIDE;

function partsTableFor(world) {
  let table = partsTableCache.get(world);
  if (!table) {
    table = {
      base: new Float64Array(PAIR_TABLE_SIZE).fill(NaN),
      coeff: new Float64Array(PAIR_TABLE_SIZE),
    };
    partsTableCache.set(world, table);
  }
  return table;
}

export function driftPair(world, a, b) {
  const entry = findRelation(world, a, b);
  if (!entry) return null;
  let target = structuralCached(world, a, b);
  let trustTarget = 0.5 * entry[1] + 35;
  const flags = entry[3];
  if (flags & FLAGS.alliance) {
    target = Math.max(target, 31);
    trustTarget = Math.max(trustTarget, 55);
  }
  if (flags & FLAGS.client) {
    target = Math.max(target, 10);
    trustTarget = Math.max(trustTarget, 45);
  }
  entry[1] = round6(entry[1] + (target - entry[1]) / 36);
  entry[2] = round6(entry[2] + (trustTarget - entry[2]) / 36);
  if (flags & FLAGS.atWar) entry[1] = round6(Math.min(entry[1], -30));
  entry[1] = round6(clamp(entry[1], -100, 100));
  entry[2] = round6(clamp(entry[2], 0, 100));
  if (entry[3] === 0 && Math.abs(entry[1]) < STORAGE_STANCE) {
    const index = findIndex(world.relations, entry[0]);
    if (index >= 0) world.relations.splice(index, 1);
    return null;
  }
  return entry;
}

export function driftRelations(world) {
  expireNonAggression(world);
  const { ids } = pairOrder();
  const table = partsTableFor(world);
  for (let index = 0; index < world.relations.length; index++) {
    const entry = world.relations[index];
    const value = entry[0];
    const i = Math.floor(value / PAIR_STRIDE);
    const j = value - i * PAIR_STRIDE;
    const a = ids[i];
    const b = ids[j];
    let base = table.base[value];
    if (Number.isNaN(base)) {
      const parts = partsFor(world, a, b);
      base = parts.base;
      table.base[value] = base;
      table.coeff[value] = parts.devCoefficient;
    }
    const nationA = world.nations[a];
    const nationB = world.nations[b];
    const gp = greatPowerFlag(world, a, b);
    let target = round6(
      clamp(base - 15 * gp + table.coeff[value] * Math.abs(nationA.dev - nationB.dev), -100, 100),
    );
    let trustTarget = 0.5 * entry[1] + 35;
    const flags = entry[3];
    if (flags & FLAGS.alliance) {
      target = Math.max(target, 31);
      trustTarget = Math.max(trustTarget, 55);
    }
    if (flags & FLAGS.client) {
      target = Math.max(target, 10);
      trustTarget = Math.max(trustTarget, 45);
    }
    entry[1] = round6(entry[1] + (target - entry[1]) / 36);
    entry[2] = round6(entry[2] + (trustTarget - entry[2]) / 36);
    if (flags & FLAGS.atWar) entry[1] = round6(Math.min(entry[1], -30));
    entry[1] = round6(clamp(entry[1], -100, 100));
    entry[2] = round6(clamp(entry[2], 0, 100));
    // §6.4: a sanctioned pair clears the bit once drift has brought stance to >= 0.
    // Diplomacy runs after drift, so a sanction imposed this tick is never cleared here.
    if (entry[3] & FLAGS.tradeSanction && entry[1] >= 0) {
      const cleared = clearFlags(world, a, b, FLAGS.tradeSanction);
      if (!cleared && world.relations[index] !== entry) {
        index -= 1;
        continue;
      }
    }
    // §4.3: drop pairs that drift back inside the sparse storage window.
    if (entry[3] === 0 && Math.abs(entry[1]) < STORAGE_STANCE) {
      world.relations.splice(index, 1);
      index -= 1;
    }
  }
  return world.relations;
}

export function applyPeace(world, a, b) {
  const entry = findRelation(world, a, b);
  if (!entry) return null;
  entry[1] = round6(Math.min(entry[1], -10));
  entry[3] &= ~FLAGS.atWar;
  return entry;
}
