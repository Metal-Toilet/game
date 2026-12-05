import test from 'node:test';
import assert from 'node:assert/strict';
import { assertInvariants, createWorld } from '../../src/engine/state.js';
import {
  assertV6Invariants,
  decodeV5,
  decodeV6,
  encodeV5,
  encodeV6,
  migrateV4,
  migrateV5,
  projectV4,
} from '../../src/engine/save.js';
import { tickMonth } from '../../src/engine/tick.js';
import { FLAGS, pairIndexFor } from '../../src/engine/relations.js';
import { TARIFF_BASE } from '../../src/engine/trade.js';

function fresh(year = 1804) {
  return createWorld({ seed: 1804, year, month: 2 });
}

function genuineV5() {
  // A v5 world produced by the v4 → v5 path, then through the v5 codec: no v6 fields at all.
  const world = migrateV4(structuredClone(projectV4(fresh())));
  assert.equal(world.version, 5);
  const decoded = decodeV5(encodeV5(world));
  assert.equal(decoded.version, 5);
  return decoded;
}

function tariffFor(nation) {
  return nation.kind === 'unexplored' ? 0 : (TARIFF_BASE[nation.archetype] ?? TARIFF_BASE.other);
}

test('G1/G6: v6 round-trip is exact at t=0 and after 12 ticks', () => {
  for (const world of [
    fresh(),
    (() => {
      const w = fresh();
      for (let i = 0; i < 12; i++) tickMonth(w);
      return w;
    })(),
  ]) {
    const json = encodeV6(world);
    assert.equal(encodeV6(decodeV6(json)), json);
  }
});

test('G1: v6 canonical JSON is sorted, 6 dp and carries trade, tariffs and nonAggression', () => {
  const json = encodeV6(fresh());
  const parsed = JSON.parse(json);
  assert.equal(parsed.version, 6);
  assert.equal(parsed.engine, 4);
  assert.equal(parsed.player, 'United Kingdom');
  assert.deepEqual(Object.keys(parsed.nations), Object.keys(parsed.nations).sort());
  assert.deepEqual(parsed.nonAggression, []);
  assert.ok(Number.isFinite(parsed.trade.nu) && parsed.trade.nu > 0);
  assert.equal(parsed.trade.prices.length, 10);
  assert.equal(parsed.trade.ref.length, 10);
  assert.equal(parsed.trade.routes.length > 0, true);
  assert.equal(/[0-9]e[-+]/i.test(json), false);
  let previous = -1;
  for (const entry of parsed.relations) {
    assert.equal(entry.length, 4);
    assert.ok(entry[0] > previous);
    previous = entry[0];
    assert.equal(Math.round(entry[1] * 1e6) / 1e6, entry[1]);
    assert.equal(Math.round(entry[2] * 1e6) / 1e6, entry[2]);
  }
  const tariffs = Object.values(parsed.nations).map((nation) => nation.tariffs);
  for (const rates of tariffs) {
    assert.equal(rates.length, 10);
    assert.ok(rates.every((rate) => Number.isInteger(rate) && rate >= 0 && rate <= 40));
  }
});

test('G2: migrateV5 is deterministic and byte-identical', () => {
  const v5 = genuineV5();
  const first = migrateV5(structuredClone(v5));
  const second = migrateV5(structuredClone(v5));
  assert.equal(encodeV6(first), encodeV6(second));
  assert.equal(first.version, 6);
  assert.equal(first.engine, 4);
  assertV6Invariants(first);
  assert.equal(first.trade.pairs.length > 0, true);
  assert.deepEqual(first.trade.prices, new Array(10).fill(100));
  assert.equal(encodeV6(decodeV6(encodeV6(first))), encodeV6(first));
});

test('G2/G6: migrateV5 fills tariffs, tradeRevenue, captivesAbolished and clears recentActions', () => {
  const v5 = genuineV5();
  v5.nations.France.recentActions = [3, 16 + 4, 120 + 7];
  v5.nations.France.cooldowns = { tax_raise: 5 };
  const world = migrateV5(v5);
  for (const id of Object.keys(world.nations).sort()) {
    const nation = world.nations[id];
    assert.equal(nation.tariffs.length, 10, id);
    assert.deepEqual(nation.tariffs, new Array(10).fill(tariffFor(nation)), id);
    assert.equal(nation.tradeRevenue, 0, id);
    assert.equal(nation.captivesAbolished, false, id);
    assert.deepEqual(nation.recentActions, [], id);
  }
  assert.equal(world.nations.France.cooldowns.tax_raise, 5);
});

test('G2: migrateV5 synthesises non-aggression expiries 24 months ahead for flagged pairs', () => {
  const v5 = genuineV5();
  const pair = pairIndexFor('France', 'Spain');
  const entry = v5.relations.find((relation) => relation[0] === pair);
  assert.ok(entry, 'France–Spain relation is stored in v5');
  entry[3] |= FLAGS.nonAggression;
  const world = migrateV5(structuredClone(v5));
  assert.equal(world.nonAggression.length, 1);
  const [index, expiry] = world.nonAggression[0];
  assert.equal(index, pair);
  // clock 1804, 0-based month 2; +24 months lands on 1806-02
  assert.deepEqual(expiry, { year: 1806, month: 2 });
  assert.ok(world.relations.find((relation) => relation[0] === pair)[3] & FLAGS.nonAggression);
  for (let i = 1; i < world.nonAggression.length; i++) {
    assert.ok(world.nonAggression[i][0] > world.nonAggression[i - 1][0]);
  }
  assertV6Invariants(world);
});

test('G10: v6 save stays under the 2 MB gate at 1804 and 2004', () => {
  for (const year of [1804, 2004]) {
    const bytes = Buffer.byteLength(encodeV6(fresh(year)), 'utf8');
    console.log(`v6 save ${year}: ${bytes} B (${(bytes / 1024).toFixed(1)} KB)`);
    assert.ok(bytes < 2 * 1024 * 1024, `${year} save is ${(bytes / 1024).toFixed(1)} KB`);
  }
});

test('G1: the v5 codec keeps the legacy profile — mask 127, v6 bit 128 stays malformed', () => {
  const v5 = genuineV5();
  assert.equal(encodeV5(decodeV5(encodeV5(v5))), encodeV5(v5));
  const parsed = JSON.parse(encodeV5(v5));
  const badFlag = structuredClone(parsed);
  badFlag.relations[0][3] = 128;
  assert.throws(() => decodeV5(JSON.stringify(badFlag)), /flags are invalid/);
  // ... while the same bit is legal in v6
  const v6 = JSON.parse(encodeV6(fresh()));
  const target = v6.relations.find((relation) => relation[3] !== 0);
  target[3] |= FLAGS.tradeSanction;
  assert.equal(decodeV6(JSON.stringify(v6)).version, 6);
});
