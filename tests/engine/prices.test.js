import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../../src/engine/state.js';
import {
  COMMODITY_IDS,
  commodityOutput,
  computeFlows,
  refreshTrade,
  seedBlockadeStrengths,
  volumeByNation,
} from '../../src/engine/trade.js';
import {
  PRICE_BASE,
  PRICE_CLAMP,
  PRICE_ELASTICITY,
  PRICE_REVERSION,
  applyTradeRevenue,
  exportValue,
  importValue,
  importVolume,
  priceActivity,
  priceTarget,
  refreshPrices,
  scarcity,
  selfSufficiency,
  tradeContext,
  tradeRevenue,
  tradeRevenueOf,
} from '../../src/engine/prices.js';
import { round6 } from '../../src/engine/util.js';

const world = createWorld({ seed: 1804, year: 1804, month: 2 });
const ids = Object.keys(world.nations).sort();
const blockades = seedBlockadeStrengths(world);
const routes = world.trade.routes;
const flows = computeFlows(world, { blockades });

test('G5: price constants and the seeded index', () => {
  assert.equal(PRICE_BASE, 100);
  assert.equal(PRICE_REVERSION, 0.15);
  assert.equal(PRICE_ELASTICITY, 0.4);
  assert.deepEqual(PRICE_CLAMP, [40, 250]);
  assert.deepEqual(world.trade.prices, new Array(10).fill(100));
  for (const price of world.trade.prices) assert.ok(price >= 40 && price <= 250);
});

test('G5: activity is measured against the re-derived per-commodity reference', () => {
  const activity = priceActivity(world.trade.ref, flows);
  for (const value of activity) assert.equal(value, 1);

  const sums = new Array(10).fill(0);
  for (const [, c, flow] of flows) sums[c] += round6(flow);
  for (let c = 0; c < 10; c++) assert.equal(world.trade.ref[c], round6(sums[c]));

  const zeroRef = new Array(10).fill(0);
  assert.deepEqual(priceActivity(zeroRef, []), new Array(10).fill(1), 'ref = 0 falls back to activity 1');
  // The stored triples are the floor-pruned subset, so they sit below the reference basis.
  const stored = priceActivity(world.trade.ref, routes);
  const liveTotal = flows.reduce((total, [, , flow]) => total + flow, 0);
  const routeTotal = routes.reduce((total, [, , flow]) => total + flow, 0);
  assert.ok(liveTotal > routeTotal, 'live flows exceed the stored subset');
  let below = false;
  for (const value of stored) {
    assert.ok(value > 0 && value <= 1, `stored activity ${value}`);
    if (value < 1 - 1e-9) below = true;
  }
  assert.ok(below, 'the floor-pruned subset is below the unpruned reference');
});

test('G5: target clamps to 40–250 and the index reverts by 0.15', () => {
  assert.equal(priceTarget(1), 100);
  assert.equal(priceTarget(0.5), 80);
  assert.equal(priceTarget(0), 60);
  assert.equal(priceTarget(-10), 40);
  assert.equal(priceTarget(5), 250);

  const synthetic = structuredClone(world);
  synthetic.trade.ref = new Array(10).fill(100);
  synthetic.trade.prices = new Array(10).fill(100);
  const half = COMMODITY_IDS.map((_, c) => [0, c, 50]);
  refreshPrices(synthetic, half);
  for (const price of synthetic.trade.prices) assert.equal(price, 97);

  synthetic.trade.prices = new Array(10).fill(100);
  refreshPrices(synthetic, []);
  for (const price of synthetic.trade.prices) assert.equal(price, 94);

  synthetic.trade.prices = new Array(10).fill(100);
  refreshPrices(
    synthetic,
    COMMODITY_IDS.map((_, c) => [0, c, 500]),
  );
  for (const price of synthetic.trade.prices) assert.equal(price, 122.5);

  for (let step = 0; step < 200; step++) refreshPrices(synthetic, []);
  for (const price of synthetic.trade.prices) {
    assert.ok(Math.abs(price - 60) < 1e-4, `index converges to the clamped target (${price})`);
    assert.ok(price >= PRICE_CLAMP[0] && price <= PRICE_CLAMP[1]);
  }
  for (let step = 0; step < 200; step++)
    refreshPrices(
      synthetic,
      COMMODITY_IDS.map((_, c) => [0, c, 500]),
    );
  for (const price of synthetic.trade.prices) assert.ok(Math.abs(price - 250) < 1e-4, `ceiling ${price}`);
  for (const price of synthetic.trade.prices) assert.equal(round6(price), price);
});

test('G5: a blockade lowers activity and the target', () => {
  const blocked = priceActivity(world.trade.ref, flows);
  const open = priceActivity(world.trade.ref, computeFlows(world, { blockades: null }));
  const sum = (list) => list.reduce((total, value) => total + value, 0);
  assert.ok(sum(blocked) < sum(open), `${sum(blocked)} < ${sum(open)}`);
  for (let c = 0; c < 10; c++) assert.ok(priceTarget(blocked[c]) <= priceTarget(open[c]));
});

test('§4.2: import-cover scarcity is informative and bounded', () => {
  const context = tradeContext(world, { flows: routes, blockades });
  const own = commodityOutput(world.nations['United Kingdom'])[0];
  const imported = importVolume(context, 'United Kingdom', 0);
  assert.ok(imported > 0, 'the UK imports grain');
  const expectedSelf = own / (own + imported);
  assert.ok(Math.abs(selfSufficiency(context, 'United Kingdom', 0) - expectedSelf) < 1e-12);
  const expected = clampScarcity(1 + 0.25 * (1 - expectedSelf));
  assert.ok(Math.abs(scarcity(world, 'United Kingdom', 0, { flows: routes }) - expected) < 1e-12);

  let min = Infinity;
  let max = -Infinity;
  let aboveOne = 0;
  for (const id of ids) {
    if (!(world.nations[id].pop > 0) || world.nations[id].kind === 'unexplored') continue;
    for (let c = 0; c < 10; c++) {
      const value = scarcity(world, id, c, { flows: routes, blockades });
      min = Math.min(min, value);
      max = Math.max(max, value);
      if (value > 1.001) aboveOne += 1;
    }
  }
  assert.ok(min >= 1 && max <= 2, `scarcity ${min}..${max}`);
  assert.ok(aboveOne > 0, 'import dependence produces scarcity above 1');
});

test('§4.2/§6.2: blockade strength raises the local scarcity multiplier', () => {
  const strength = blockades.get('France');
  assert.ok(Math.abs(strength - 0.285385) < 1e-6);
  const withBlockade = scarcity(world, 'France', 0, { flows: routes, blockades });
  const without = scarcity(world, 'France', 0, { flows: routes });
  assert.ok(withBlockade > without);
  assert.ok(Math.abs(withBlockade - without - 0.5 * strength) < 1e-9);
});

test('§4.2: importValue/exportValue use price × scarcity, exportValue price only', () => {
  const context = tradeContext(world, { flows: routes, blockades });
  const commodity = 0;
  const volume = importVolume(context, 'France', commodity);
  const price = world.trade.prices[commodity];
  assert.equal(price, 100);
  assert.ok(volume > 0);
  const scarcityValue = scarcity(world, 'France', commodity, { flows: routes, blockades });
  assert.equal(importValue(world, 'France', commodity, { flows: routes, blockades }), volume * scarcityValue);
  assert.equal(exportValue(world, 'France', commodity, { flows: routes, blockades }), volume);
});

test('§5.2: trade revenue is 0.10 × import value × tariff × 0.5 × capacity', () => {
  const context = tradeContext(world, { flows: routes, blockades });
  const nation = world.nations['France'];
  let total = 0;
  for (let c = 0; c < 10; c++)
    total += importValue(world, 'France', c, { flows: routes, blockades }) * (nation.tariffs[c] / 100);
  const expected = round6(0.1 * total * 0.5 * (nation.capacity / 100));
  assert.equal(tradeRevenue(world, 'France', { flows: routes, blockades }), expected);
  assert.equal(tradeRevenueOf(context, 'France'), expected);
  assert.ok(expected > 0);
  assert.equal(round6(expected), expected);

  const nonFiscal = ids.find((id) => world.nations[id].pop > 0 && !world.nations[id].fiscal);
  assert.equal(tradeRevenue(world, nonFiscal, { flows: routes, blockades }), 0);
  assert.equal(tradeRevenue(world, 'Antarctica', { flows: routes }), 0);
});

test('§5.2: applyTradeRevenue stores 6 dp values and zeroes non-fiscal nations', () => {
  const clone = structuredClone(world);
  applyTradeRevenue(clone, { flows: routes, blockades });
  let positive = 0;
  for (const id of ids) {
    const nation = clone.nations[id];
    assert.equal(round6(nation.tradeRevenue), nation.tradeRevenue, id);
    assert.ok(nation.tradeRevenue >= 0, id);
    if (nation.fiscal && nation.pop > 0) {
      if (nation.tradeRevenue > 0) positive += 1;
    } else {
      assert.equal(nation.tradeRevenue, 0, `${id} is non-fiscal`);
    }
  }
  assert.ok(positive > 150, `only ${positive} fiscal nations carry revenue`);
});

test('G5: ref is re-derived on refresh while prices persist', () => {
  const clone = structuredClone(world);
  clone.trade.prices[0] = 130;
  for (const id of ids) clone.nations[id].tariffs = new Array(10).fill(0);
  refreshTrade(clone);
  const sums = new Array(10).fill(0);
  for (const [, c, flow] of computeFlows(clone, { blockades })) sums[c] += round6(flow);
  for (let c = 0; c < 10; c++) assert.equal(clone.trade.ref[c], round6(sums[c]));
  assert.equal(clone.trade.prices[0], 130, 'prices survive a refresh');

  const open = structuredClone(world);
  for (const id of ids) open.nations[id].tariffs = new Array(10).fill(0);
  refreshTrade(open);
  assert.ok(
    open.trade.routes.reduce((total, [, , flow]) => total + flow, 0) >
      routes.reduce((total, [, , flow]) => total + flow, 0),
    'cutting tariffs raises the route volume',
  );
});

test('G5: price steps are deterministic across two runs', () => {
  const first = structuredClone(world);
  const second = structuredClone(world);
  refreshPrices(first, routes);
  refreshPrices(second, routes);
  assert.deepEqual(first.trade.prices, second.trade.prices);
  assert.ok(first.trade.prices.every((price) => price >= 40 && price <= 250));
  const volumes = volumeByNation(world, routes);
  assert.equal(volumes.size, 332);
});

function clampScarcity(value) {
  return Math.max(1, Math.min(2, value));
}
