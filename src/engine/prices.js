import {
  COMMODITY_COUNT,
  PRICE_BASE,
  blockadeStrengthOf,
  commodityOutput,
  routeReference,
  volumeByNation,
} from './trade.js';
import { clamp, round6 } from './util.js';

// Spec 016 §4/§5.2 constants.
export const PRICE_REVERSION = 0.15;
export const PRICE_ELASTICITY = 0.4;
export const PRICE_CLAMP = [40, 250];
export const TARIFF_REVENUE_SCALE = 0.1;
export { PRICE_BASE, routeReference };

export function initialPrices() {
  return new Array(COMMODITY_COUNT).fill(PRICE_BASE);
}

// §4.1 activity(c) = Σ_routes flow_c / ref(c); ref = 0 → activity 1.
// Both the flows and the reference are 6 dp, so a re-derived reference gives exactly 1.
export function priceActivity(ref, flows) {
  const sums = new Array(COMMODITY_COUNT).fill(0);
  for (const [, c, flow] of flows) sums[c] += round6(flow);
  const activity = new Array(COMMODITY_COUNT);
  for (let c = 0; c < COMMODITY_COUNT; c++) activity[c] = ref[c] > 0 ? round6(sums[c]) / ref[c] : 1;
  return activity;
}

export function priceTarget(activity) {
  return clamp(PRICE_BASE * (1 + PRICE_ELASTICITY * (activity - 1)), PRICE_CLAMP[0], PRICE_CLAMP[1]);
}

// §4.1 price index step; stored at 6 dp inside the clamp.
export function refreshPrices(world, flows = world.trade.routes) {
  const activity = priceActivity(world.trade.ref, flows);
  const prices = world.trade.prices;
  for (let c = 0; c < COMMODITY_COUNT; c++) {
    const target = priceTarget(activity[c]);
    prices[c] = round6(
      clamp(prices[c] + PRICE_REVERSION * (target - prices[c]), PRICE_CLAMP[0], PRICE_CLAMP[1]),
    );
  }
  return prices;
}

// §4.2 import-cover scarcity context, built once per tick.
export function tradeContext(world, { flows = world.trade.routes, blockades = null } = {}) {
  return {
    world,
    flows,
    blockades,
    volumes: volumeByNation(world, flows),
    outputs: new Map(),
  };
}

function outputOf(context, id) {
  let out = context.outputs.get(id);
  if (!out) {
    out = commodityOutput(context.world.nations[id]);
    context.outputs.set(id, out);
  }
  return out;
}

export function importVolume(context, id, commodity) {
  const row = context.volumes.get(id);
  return row ? row[commodity] : 0;
}

export function exportVolume(context, id, commodity) {
  return importVolume(context, id, commodity);
}

export function selfSufficiency(context, id, commodity) {
  const own = outputOf(context, id)[commodity];
  const imported = importVolume(context, id, commodity);
  const total = own + imported;
  return total > 0 ? own / total : 1;
}

export function scarcityOf(context, id, commodity) {
  const strength = blockadeStrengthOf(context.blockades, id);
  return clamp(1 + 0.5 * strength + 0.25 * (1 - selfSufficiency(context, id, commodity)), 1, 2);
}

export function importValueOf(context, id, commodity) {
  const price = context.world.trade.prices[commodity];
  return importVolume(context, id, commodity) * (price / PRICE_BASE) * scarcityOf(context, id, commodity);
}

export function exportValueOf(context, id, commodity) {
  const price = context.world.trade.prices[commodity];
  return exportVolume(context, id, commodity) * (price / PRICE_BASE);
}

// §5.2 revenue = 0.10 · Σ_c importValue · tariff/100 · 0.5 · capacity/100.
export function tradeRevenueOf(context, id) {
  const nation = context.world.nations[id];
  if (!nation || !nation.fiscal || nation.kind === 'unexplored' || !(nation.pop > 0)) return 0;
  let total = 0;
  for (let c = 0; c < COMMODITY_COUNT; c++) {
    total += importValueOf(context, id, c) * (nation.tariffs[c] / 100);
  }
  return round6(TARIFF_REVENUE_SCALE * total * 0.5 * (nation.capacity / 100));
}

// §5.2/§6.2: store revenue for every nation; non-fiscal and unexplored keep 0.
export function applyTradeRevenue(world, { flows = world.trade.routes, blockades = null } = {}) {
  const context = tradeContext(world, { flows, blockades });
  for (const id of Object.keys(world.nations).sort()) {
    world.nations[id].tradeRevenue = tradeRevenueOf(context, id);
  }
  return world;
}

// Pinned accessor behind §8 scarcity(n,c).
export function scarcity(world, id, commodity, options = {}) {
  return scarcityOf(tradeContext(world, options), id, commodity);
}

export function importValue(world, id, commodity, options = {}) {
  return importValueOf(tradeContext(world, options), id, commodity);
}

export function exportValue(world, id, commodity, options = {}) {
  return exportValueOf(tradeContext(world, options), id, commodity);
}

export function tradeRevenue(world, id, options = {}) {
  return tradeRevenueOf(tradeContext(world, options), id);
}
