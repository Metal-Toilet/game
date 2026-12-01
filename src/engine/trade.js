import { FLAGS, PAIR_STRIDE, decodePairIndex, flagsOf, pairIndexFor, pairOrder } from './relations.js';
import { seedBlockadeStrengths } from './blockade.js';
import { round6 } from './util.js';
import { techTradeFactor } from './technology.js';

// §6.1: the canonical seed snapshot lives in blockade.js; re-exported for the
// t=0 seeding path (single implementation, no divergent copy).
export { seedBlockadeStrengths };

// Spec 016 §2: canonical commodity order (index 0–9).
export const COMMODITY_IDS = [
  'grain',
  'timber',
  'textiles',
  'metals',
  'sugar',
  'spices',
  'furs',
  'tea',
  'ivory',
  'captives',
];

export const COMMODITY_COUNT = COMMODITY_IDS.length;
export const COMMODITY_INDEX = Object.fromEntries(COMMODITY_IDS.map((id, index) => [id, index]));

// §2.1 production matrix (each row sums to 1.000000).
export const PRODUCTION = {
  agrarian: [0.5, 0.16, 0.1, 0.04, 0.06, 0.02, 0.02, 0.04, 0.02, 0.04],
  industrial: [0.2, 0.12, 0.32, 0.24, 0.04, 0.02, 0.02, 0.02, 0.02, 0],
  plantation: [0.05, 0.05, 0.02, 0, 0.45, 0.08, 0, 0.1, 0, 0.25],
  pastoral: [0.1, 0.05, 0.1, 0.03, 0.02, 0.02, 0.35, 0.02, 0.28, 0.03],
  mercantile: [0.15, 0.1, 0.25, 0.15, 0.1, 0.1, 0.03, 0.08, 0.02, 0.02],
};

// §2.2 region affinity.
export const AFFINITY = {
  grain: ['europe', 'north-america', 'south-asia', 'east-asia', 'mena'],
  timber: ['europe', 'north-america', 'arctic', 'central-asia'],
  textiles: ['europe', 'south-asia', 'east-asia'],
  metals: ['europe', 'latin-america', 'africa'],
  sugar: ['latin-america', 'africa', 'oceania', 'southeast-asia'],
  spices: ['southeast-asia', 'south-asia', 'africa'],
  furs: ['arctic', 'north-america', 'central-asia'],
  tea: ['east-asia', 'south-asia', 'southeast-asia'],
  ivory: ['africa', 'south-asia'],
  captives: ['africa', 'latin-america'],
};

// §3.3–§3.5 pinned constants.
export const PARTNER_K = 6;
export const ROUTE_REFRESH_MONTHS = 12;
export const TRADE_SHARE_TARGET = 0.1;
export const EXPORT_SHARE_CAP = 0.6;
export const MIN_ROUTE_FLOW = 1e-4;

// §7.2 per-evaluation sugar factor.
export const SUGAR_ABOLITION_FACTOR = 0.85;

// §5.1 initial tariff rates by archetype (`other` is the fallback).
export const TARIFF_BASE = {
  industrial: 20,
  mercantile: 20,
  plantation: 15,
  agrarian: 10,
  pastoral: 10,
  other: 5,
};

// §4.1 price base; reused by prices.js for the initial index.
export const PRICE_BASE = 100;

const MAX_PAIR_INDEX = (PAIR_STRIDE - 2) * PAIR_STRIDE + (PAIR_STRIDE - 1);

export function maxPairIndex() {
  return MAX_PAIR_INDEX;
}

export function initialTariffs(nation) {
  const rate = nation.kind === 'unexplored' ? 0 : (TARIFF_BASE[nation.archetype] ?? TARIFF_BASE.other);
  return new Array(COMMODITY_COUNT).fill(rate);
}

export function initialPrices() {
  return new Array(COMMODITY_COUNT).fill(PRICE_BASE);
}

// §3.3: trading nodes are every nation with pop > 0 and kind !== 'unexplored'.
export function tradeNodes(world) {
  return Object.keys(world.nations)
    .filter((id) => world.nations[id].pop > 0 && world.nations[id].kind !== 'unexplored')
    .sort();
}

// §2.3, with the §7.2 per-evaluation sugar factor (never a cached mutation).
export function commodityOutput(nation) {
  const row = PRODUCTION[nation.archetype] ?? PRODUCTION.agrarian;
  const sugarScale = nation.captivesAbolished ? SUGAR_ABOLITION_FACTOR : 1;
  const out = new Array(COMMODITY_COUNT);
  for (let c = 0; c < COMMODITY_COUNT; c++) {
    const commodity = COMMODITY_IDS[c];
    const affinity = AFFINITY[commodity].includes(nation.region) ? 1.5 : 1;
    const scale = commodity === 'sugar' ? sugarScale : 1;
    out[c] = round6(nation.output * row[c] * affinity * scale);
  }
  return out;
}

// §3.1 complementarity and gravity mass.
export function complementarity(a, b) {
  return 1 + 0.5 * (1 - Math.abs(a.dev - b.dev) / 100);
}

export function gravityMass(outA, outB) {
  const total = outA + outB;
  return total === 0 ? 0 : (outA * outB) / total;
}

export function blockadeStrengthOf(blockades, id) {
  if (!blockades) return 0;
  const value = typeof blockades.get === 'function' ? blockades.get(id) : blockades[id];
  return value ?? 0;
}

// §3.2 policy: every factor is pair-symmetric (gate G4).
export function policyFactor(world, a, b, commodity, blockades = null) {
  const flags = flagsOf(world, a, b);
  const treaty = flags & FLAGS.tradeAgreement ? 1.25 : 1;
  const tariffA = world.nations[a].tariffs[commodity];
  const tariffB = world.nations[b].tariffs[commodity];
  const tariffImport = (1 - (0.5 * tariffA) / 100) * (1 - (0.5 * tariffB) / 100);
  const blockadeA = 1 - 0.7 * blockadeStrengthOf(blockades, a);
  const blockadeB = 1 - 0.7 * blockadeStrengthOf(blockades, b);
  const sanction = flags & FLAGS.tradeSanction ? 0 : 1;
  return treaty * tariffImport * blockadeA * blockadeB * sanction * techTradeFactor(world, a, b);
}

export function flowFor(world, a, b, commodity, { nu = null, blockades = null } = {}) {
  const nationA = world.nations[a];
  const nationB = world.nations[b];
  if (!nationA || !nationB) return 0;
  if (commodity === COMMODITY_INDEX.captives && (nationA.captivesAbolished || nationB.captivesAbolished)) {
    return 0;
  }
  const rate = nu ?? world.trade.nu;
  const mass = gravityMass(commodityOutput(nationA)[commodity], commodityOutput(nationB)[commodity]);
  return rate * mass * complementarity(nationA, nationB) * policyFactor(world, a, b, commodity, blockades);
}

function outputMatrix(world, nodes) {
  const outs = new Map();
  for (const id of nodes) outs.set(id, commodityOutput(world.nations[id]));
  return outs;
}

function totalOutput(world) {
  let total = 0;
  for (const id of Object.keys(world.nations)) total += world.nations[id].output;
  return total;
}

function rankPartners(world, outs, nodes) {
  const top = new Map();
  for (const a of nodes) {
    const nationA = world.nations[a];
    const outA = outs.get(a);
    const scored = [];
    for (const b of nodes) {
      if (a === b) continue;
      const comp = complementarity(nationA, world.nations[b]);
      const outB = outs.get(b);
      let score = 0;
      for (let c = 0; c < COMMODITY_COUNT; c++) score += gravityMass(outA[c], outB[c]) * comp;
      scored.push([b, score]);
    }
    scored.sort((p, q) => q[1] - p[1] || (p[0] < q[0] ? -1 : p[0] > q[0] ? 1 : 0));
    top.set(
      a,
      scored.slice(0, PARTNER_K).map((entry) => entry[0]),
    );
  }
  return top;
}

function pairUnion(top) {
  const pairs = new Set();
  for (const [a, list] of top) {
    for (const b of list) pairs.add(pairIndexFor(a, b));
  }
  return [...pairs].sort((left, right) => left - right);
}

// §3.4 unpolicied potential over the kept pairs.
function potentialOf(world, pairs, outs) {
  const { ids } = pairOrder();
  let potential = 0;
  for (const pair of pairs) {
    const [i, j] = decodePairIndex(pair);
    const a = ids[i];
    const b = ids[j];
    const comp = complementarity(world.nations[a], world.nations[b]);
    const outA = outs.get(a);
    const outB = outs.get(b);
    for (let c = 0; c < COMMODITY_COUNT; c++) potential += gravityMass(outA[c], outB[c]) * comp;
  }
  return potential;
}

function policyOf(world, a, b, commodity, flags, blockades) {
  const treaty = flags & FLAGS.tradeAgreement ? 1.25 : 1;
  const tariffImport =
    (1 - (0.5 * world.nations[a].tariffs[commodity]) / 100) *
    (1 - (0.5 * world.nations[b].tariffs[commodity]) / 100);
  const blockadeA = 1 - 0.7 * blockadeStrengthOf(blockades, a);
  const blockadeB = 1 - 0.7 * blockadeStrengthOf(blockades, b);
  const sanction = flags & FLAGS.tradeSanction ? 0 : 1;
  return treaty * tariffImport * blockadeA * blockadeB * sanction * techTradeFactor(world, a, b);
}

// §3.4 flow = ν · mass · comp · policy over the given partner set.
function rawFlows(world, pairs, outs, nu, blockades) {
  const { ids } = pairOrder();
  const flows = [];
  for (const pair of pairs) {
    const [i, j] = decodePairIndex(pair);
    const a = ids[i];
    const b = ids[j];
    const nationA = world.nations[a];
    const nationB = world.nations[b];
    const comp = complementarity(nationA, nationB);
    const outA = outs.get(a);
    const outB = outs.get(b);
    const flags = flagsOf(world, a, b);
    for (let c = 0; c < COMMODITY_COUNT; c++) {
      if (c === COMMODITY_INDEX.captives && (nationA.captivesAbolished || nationB.captivesAbolished)) {
        continue;
      }
      const policy = policyOf(world, a, b, c, flags, blockades);
      const flow = nu * gravityMass(outA[c], outB[c]) * comp * policy;
      if (flow > 0) flows.push([pair, c, flow]);
    }
  }
  return flows;
}

// §2.4 export cap over the full flow set, applied per route as min(scale(a), scale(b)).
function applyExportCap(world, flows, outs) {
  const { index } = pairOrder();
  const size = PAIR_STRIDE * COMMODITY_COUNT;
  const totals = new Float64Array(size);
  for (const [pair, c, flow] of flows) {
    const [i, j] = decodePairIndex(pair);
    totals[i * COMMODITY_COUNT + c] += flow;
    totals[j * COMMODITY_COUNT + c] += flow;
  }
  const scales = new Float64Array(size).fill(1);
  for (const [id, out] of outs) {
    const i = index.get(id);
    for (let c = 0; c < COMMODITY_COUNT; c++) {
      const total = totals[i * COMMODITY_COUNT + c];
      const limit = EXPORT_SHARE_CAP * out[c];
      if (total > limit) scales[i * COMMODITY_COUNT + c] = total > 0 ? limit / total : 1;
    }
  }
  const capped = [];
  for (const [pair, c, flow] of flows) {
    const [i, j] = decodePairIndex(pair);
    const scaleA = scales[i * COMMODITY_COUNT + c];
    const scaleB = scales[j * COMMODITY_COUNT + c];
    capped.push([pair, c, flow * Math.min(scaleA, scaleB)]);
  }
  return capped;
}

// §3.5 floor → large-route retention (order pinned by §2.4).
function storeRoutes(world, flows) {
  const { ids } = pairOrder();
  const kept = [];
  const seen = new Set();
  const retained = new Map();
  for (const [pair, c, flow] of flows) {
    const [i, j] = decodePairIndex(pair);
    const a = ids[i];
    const b = ids[j];
    const floor = MIN_ROUTE_FLOW * Math.max(world.nations[a].output, world.nations[b].output);
    if (flow >= floor) {
      kept.push([pair, c, flow]);
      seen.add(`${pair}|${c}`);
    }
    for (const id of [a, b]) {
      const current = retained.get(id);
      if (!current || flow > current[2]) retained.set(id, [pair, c, flow]);
    }
  }
  // §3.5 retention: each nation keeps its single largest post-cap triple.
  for (const entry of retained.values()) {
    const key = `${entry[0]}|${entry[1]}`;
    if (seen.has(key)) continue;
    if (round6(entry[2]) <= 0) continue;
    kept.push(entry);
    seen.add(key);
  }
  kept.sort((left, right) => left[0] - right[0] || left[1] - right[1]);
  return kept.map(([pair, c, flow]) => [pair, c, round6(flow)]);
}

export function routeReference(routes) {
  const ref = new Array(COMMODITY_COUNT).fill(0);
  for (const [, c, flow] of routes) ref[c] += flow;
  return ref.map((value) => round6(value));
}

// §4.1: the reference is the UNPRUNED per-commodity flow mass over the persisted
// partner set (same basis as the per-tick `computeFlows`), never the floor-pruned
// stored triples — otherwise activity carries the floor ratio and prices saturate.
export function flowReference(flows) {
  const ref = new Array(COMMODITY_COUNT).fill(0);
  for (const [, c, flow] of flows) ref[c] += round6(flow);
  return ref.map((value) => round6(value));
}

// Current per-pair flows (post-cap, pre-floor) from a persisted partner set.
export function computeFlows(world, { blockades = null, pairs = null, nu = null } = {}) {
  const partnerPairs = [...(pairs ?? world.trade.pairs)];
  const nodes = tradeNodes(world);
  const outs = outputMatrix(world, nodes);
  const rate = nu ?? world.trade.nu;
  const flows = rawFlows(world, partnerPairs, outs, rate, blockades);
  return applyExportCap(world, flows, outs);
}

function rebuild(world, { blockades = null, prices = null } = {}) {
  const nodes = tradeNodes(world);
  const outs = outputMatrix(world, nodes);
  const top = rankPartners(world, outs, nodes);
  const pairs = pairUnion(top);
  const potential = potentialOf(world, pairs, outs);
  const nu = potential > 0 ? (TRADE_SHARE_TARGET * totalOutput(world)) / potential : 0;
  const strengths = blockades ?? seedBlockadeStrengths(world);
  const flows = rawFlows(world, pairs, outs, nu, strengths);
  const capped = applyExportCap(world, flows, outs);
  const routes = storeRoutes(world, capped);
  world.trade = {
    nu,
    pairs,
    ref: flowReference(capped),
    prices: preservedPrices(world, prices),
    routes,
  };
  return world.trade;
}

function preservedPrices(world, prices) {
  if (prices) return [...prices];
  const current = world.trade && world.trade.prices;
  return Array.isArray(current) && current.length === COMMODITY_COUNT ? [...current] : initialPrices();
}

// §7.1: seed the 1804 trade network (routes, ν, ref, prices).
export function seedTrade(world, options = {}) {
  world.trade = { nu: 0, pairs: [], ref: [], prices: initialPrices(), routes: [] };
  return rebuild(world, options);
}

// §3.3 annual refresh: ranking, ν and ref are re-derived; prices persist.
export function refreshTrade(world, options = {}) {
  return rebuild(world, options);
}

// Per-nation per-commodity flow volume (import and export volume share one number).
export function volumeByNation(world, flows = world.trade.routes) {
  const { ids, index } = pairOrder();
  const size = PAIR_STRIDE * COMMODITY_COUNT;
  const totals = new Float64Array(size);
  for (const [pair, c, flow] of flows) {
    const [i, j] = decodePairIndex(pair);
    totals[i * COMMODITY_COUNT + c] += flow;
    totals[j * COMMODITY_COUNT + c] += flow;
  }
  const volumes = new Map();
  for (const id of tradeNodes(world)) {
    const i = index.get(id);
    const row = new Array(COMMODITY_COUNT);
    for (let c = 0; c < COMMODITY_COUNT; c++) row[c] = totals[i * COMMODITY_COUNT + c];
    volumes.set(id, row);
  }
  return volumes;
}

// §8: flowValue(a,b) / totalFlowValue(a).
export function routeShare(world, a, b, flows = null) {
  const list = flows ?? world.trade.routes;
  const { index } = pairOrder();
  const target = pairIndexFor(a, b);
  const ia = index.get(a);
  let pairValue = 0;
  let totalValue = 0;
  for (const [pair, , flow] of list) {
    const [i, j] = decodePairIndex(pair);
    if (pair === target) pairValue += flow;
    if (i === ia || j === ia) totalValue += flow;
  }
  return totalValue > 0 ? round6(pairValue / totalValue) : 0;
}

// §8: exportValue(n) / output(n).
export function colonialExportShare(world, id, flows = null) {
  const volumes = volumeByNation(world, flows ?? world.trade.routes);
  const row = volumes.get(id);
  const nation = world.nations[id];
  if (!row || !(nation.output > 0)) return 0;
  let value = 0;
  for (let c = 0; c < COMMODITY_COUNT; c++) value += row[c] * (world.trade.prices[c] / PRICE_BASE);
  return round6(value / nation.output);
}
