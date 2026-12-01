import test from 'node:test';
import assert from 'node:assert/strict';
import { assertInvariants, createWorld } from '../../src/engine/state.js';
import {
  COMMODITY_IDS,
  EXPORT_SHARE_CAP,
  MIN_ROUTE_FLOW,
  PARTNER_K,
  PRODUCTION,
  TARIFF_BASE,
  AFFINITY,
  colonialExportShare,
  commodityOutput,
  computeFlows,
  flowFor,
  maxPairIndex,
  refreshTrade,
  routeShare,
  seedBlockadeStrengths,
  tradeNodes,
  volumeByNation,
} from '../../src/engine/trade.js';
import { FLAGS, decodePairIndex, flagsOf, setFlags } from '../../src/engine/relations.js';
import { round6 } from '../../src/engine/util.js';

const world = createWorld({ seed: 1804, year: 1804, month: 2 });
const ids = Object.keys(world.nations).sort();
const blockades = seedBlockadeStrengths(world);

function endpoints(pair) {
  const [i, j] = decodePairIndex(pair);
  return [ids[i], ids[j]];
}

function tradeValue(routes) {
  return routes.reduce((total, [, , flow]) => total + flow, 0);
}

test('G1: v6 trade schema — tariffs, prices, ref, pairs, routes and nu', () => {
  const trade = world.trade;
  assert.equal(world.version, 6);
  assert.equal(world.engine, 4);
  assert.equal(PARTNER_K, 6);
  assert.deepEqual(world.nonAggression, []);
  assert.ok(Number.isFinite(trade.nu) && trade.nu > 0);
  assert.equal(trade.prices.length, COMMODITY_IDS.length);
  assert.equal(trade.ref.length, COMMODITY_IDS.length);

  for (const id of ids) {
    const nation = world.nations[id];
    assert.equal(nation.tariffs.length, 10, id);
    for (const rate of nation.tariffs) {
      assert.ok(Number.isInteger(rate) && rate >= 0 && rate <= 40, `${id}: tariff ${rate}`);
    }
    assert.equal(nation.tradeRevenue, 0, id);
    assert.equal(nation.captivesAbolished, false, id);
    const expected = nation.kind === 'unexplored' ? 0 : (TARIFF_BASE[nation.archetype] ?? TARIFF_BASE.other);
    assert.deepEqual(nation.tariffs, new Array(10).fill(expected), id);
  }

  let previous = -1;
  for (const pair of trade.pairs) {
    assert.ok(Number.isInteger(pair) && pair >= 0 && pair <= maxPairIndex(), `pair ${pair}`);
    assert.ok(pair > previous, 'pairs sorted and unique');
    previous = pair;
  }

  const pairSet = new Set(trade.pairs);
  const seen = new Set();
  let lastPair = -1;
  let lastCommodity = -1;
  for (const [pair, commodity, flow] of trade.routes) {
    assert.ok(pairSet.has(pair), `route pair ${pair} in trade.pairs`);
    assert.ok(commodity >= 0 && commodity < 10 && Number.isInteger(commodity));
    assert.ok(pair > lastPair || (pair === lastPair && commodity > lastCommodity), 'routes sorted');
    lastPair = pair;
    lastCommodity = commodity;
    assert.ok(flow > 0, 'route flow is positive');
    assert.equal(round6(flow), flow, 'route flow is 6 dp');
    const key = `${pair}|${commodity}`;
    assert.ok(!seen.has(key), 'routes unique');
    seen.add(key);
    const [a, b] = endpoints(pair);
    assert.notEqual(a, b, 'no self route');
  }

  for (const price of trade.prices) {
    assert.ok(price >= 40 && price <= 250 && round6(price) === price, `price ${price}`);
  }
  for (const ref of trade.ref) assert.ok(ref >= 0 && round6(ref) === ref, `ref ${ref}`);

  assert.deepEqual(world.trade.prices, new Array(10).fill(100));
  assert.equal(assertInvariants(world), true);
});

test('G3: 1804 anchor — 1,965 pairs, 7,346 triples, 148.762 value, 6.919 % share', () => {
  const trade = world.trade;
  assert.equal(trade.pairs.length, 1965);
  assert.ok(trade.routes.length >= 7346 * 0.95 && trade.routes.length <= 7346 * 1.05, 'triple band');
  assert.equal(trade.routes.length, 7346);

  const value = tradeValue(trade.routes);
  assert.ok(Math.abs(value - 148.762) < 1e-3, `trade value ${value}`);
  const worldOutput = ids.reduce((total, id) => total + world.nations[id].output, 0);
  const share = (value / worldOutput) * 100;
  assert.ok(Math.abs(share - 6.919) < 0.01, `realised share ${share}`);

  const byCommodity = new Array(10).fill(0);
  for (const [, commodity, flow] of trade.routes) byCommodity[commodity] += flow;
  const grain = (byCommodity[0] / value) * 100;
  assert.ok(Math.abs(grain - 54.39) < 0.01, `grain share ${grain}`);
  assert.ok(grain <= 60, 'concentration ceiling');

  assert.ok(Math.abs(trade.nu - 0.01507732) < 1e-8, `nu ${trade.nu}`);
  assert.equal(trade.nu.toFixed(8), '0.01507732');

  // ref is the unpruned per-commodity flow mass over the persisted partner set at the seed.
  const liveSums = new Array(10).fill(0);
  for (const [, c, flow] of computeFlows(world, { blockades })) liveSums[c] += round6(flow);
  for (let c = 0; c < 10; c++) assert.equal(trade.ref[c], round6(liveSums[c]));

  // largest-route retention: every trading node has at least one route.
  const routed = new Set();
  for (const [pair] of trade.routes) {
    const [a, b] = endpoints(pair);
    routed.add(a);
    routed.add(b);
  }
  const nodes = tradeNodes(world);
  assert.equal(nodes.length, 332);
  const missing = nodes.filter((id) => !routed.has(id));
  assert.deepEqual(missing, []);
  const frenchGuiana = trade.routes.filter(([pair]) => endpoints(pair).includes('French Guiana'));
  assert.equal(frenchGuiana.length, 1);
});

test('G3: production matrix rows sum to 1 and commodity output follows §2.3', () => {
  for (const [archetype, row] of Object.entries(PRODUCTION)) {
    assert.equal(round6(row.reduce((total, share) => total + share, 0)), 1, archetype);
  }
  const brazil = world.nations['Brazil'];
  const out = commodityOutput(brazil);
  assert.equal(out.length, 10);
  const grainFactor = AFFINITY.grain.includes(brazil.region) ? 1.5 : 1;
  assert.equal(round6(brazil.output * PRODUCTION[brazil.archetype][0] * grainFactor), out[0]);
  assert.deepEqual(commodityOutput(world.nations.Antarctica), new Array(10).fill(0));

  const abolished = structuredClone(brazil);
  abolished.captivesAbolished = true;
  const sugar = COMMODITY_IDS.indexOf('sugar');
  const after = commodityOutput(abolished);
  assert.equal(after[sugar], round6(out[sugar] * 0.85));
  for (let c = 0; c < 10; c++) if (c !== sugar) assert.equal(after[c], out[c]);
});

test('G4: flow is pair-symmetric and a sanctioned pair trades nothing', () => {
  const sample = world.trade.routes.filter((_, index) => index % 23 === 0);
  for (const [pair, commodity] of sample) {
    const [a, b] = endpoints(pair);
    assert.equal(flowFor(world, a, b, commodity), flowFor(world, b, a, commodity));
  }

  const sanctioned = structuredClone(world);
  const [first] = world.trade.routes;
  const [pairA, pairB] = endpoints(first[0]);
  setFlags(sanctioned, pairA, pairB, FLAGS.tradeSanction);
  assert.equal(flagsOf(sanctioned, pairA, pairB) & FLAGS.tradeSanction, FLAGS.tradeSanction);
  for (let c = 0; c < 10; c++) assert.equal(flowFor(sanctioned, pairA, pairB, c), 0);
});

test('G4: flow is monotone non-decreasing in partner output at fixed other inputs', () => {
  const [pair, commodity] = world.trade.routes[0];
  const [a, b] = endpoints(pair);
  const before = flowFor(world, a, b, commodity);
  const richer = structuredClone(world);
  richer.nations[b].output = round6(richer.nations[b].output * 2);
  const after = flowFor(richer, a, b, commodity, { nu: world.trade.nu });
  assert.ok(after >= before, `${after} >= ${before}`);
  assert.ok(after > before, 'doubling partner output strictly raises the flow');
});

test('G4: export cap bounds every (nation, commodity) at 60 % of output', () => {
  const totals = volumeByNation(world, world.trade.routes);
  for (const [id, row] of totals) {
    const out = commodityOutput(world.nations[id]);
    for (let c = 0; c < 10; c++) {
      assert.ok(
        row[c] <= EXPORT_SHARE_CAP * out[c] + 1e-6,
        `${id}/${COMMODITY_IDS[c]} ${row[c]} > ${EXPORT_SHARE_CAP * out[c]}`,
      );
    }
  }
});

test('G4: seeded pairs, treaties and blockade shape the flow set', () => {
  const france = blockades.get('France');
  assert.ok(Math.abs(france - 0.285385) < 1e-6, `France strength ${france}`);
  const unblocked = computeFlows(world, { blockades: null });
  const blocked = computeFlows(world, { blockades });
  const sum = (flows) => flows.reduce((total, [, , flow]) => total + flow, 0);
  assert.ok(sum(blocked) < sum(unblocked), 'blockade lowers total flow');

  const sanctionedPair = world.trade.routes[0][0];
  const [a, b] = endpoints(sanctionedPair);
  const clone = structuredClone(world);
  setFlags(clone, a, b, FLAGS.tradeSanction);
  const restricted = computeFlows(clone, { pairs: [sanctionedPair], blockades });
  assert.deepEqual(restricted, []);
});

test('G3/G4: no route falls below the nation-output floor unless it is a retained largest route', () => {
  const largest = new Map();
  for (const [pair, , flow] of world.trade.routes) {
    for (const id of endpoints(pair)) largest.set(id, Math.max(largest.get(id) ?? 0, flow));
  }
  for (const [pair, , flow] of world.trade.routes) {
    const [a, b] = endpoints(pair);
    const floor = MIN_ROUTE_FLOW * Math.max(world.nations[a].output, world.nations[b].output);
    if (flow < floor) {
      assert.ok(
        flow === largest.get(a) || flow === largest.get(b),
        `${a}/${b} sits under the floor without being a retained largest route`,
      );
    }
  }
});

test('§8 accessors: routeShare and colonialExportShare stay in range', () => {
  const [pair] = world.trade.routes[0];
  const [a, b] = endpoints(pair);
  const share = routeShare(world, a, b);
  assert.ok(share > 0 && share <= 1, `route share ${share}`);
  assert.equal(routeShare(world, a, 'Antarctica'), 0);

  for (const id of ['United Kingdom', 'France', 'Brazil']) {
    const measured = colonialExportShare(world, id);
    assert.ok(Number.isFinite(measured) && measured >= 0, `${id}: ${measured}`);
    assert.equal(round6(measured), measured);
  }
  assert.equal(colonialExportShare(world, 'Antarctica'), 0);
});

test('G2: routes and prices are deterministic across two builds and two refreshes', () => {
  const again = createWorld({ seed: 1804, year: 1804, month: 2 });
  assert.deepEqual(again.trade, world.trade);

  const first = structuredClone(world);
  const second = structuredClone(world);
  refreshTrade(first);
  refreshTrade(second);
  assert.deepEqual(first.trade, second.trade);
  assert.equal(first.trade.pairs.length, 1965);
  assert.deepEqual(first.trade.prices, new Array(10).fill(100));
});
