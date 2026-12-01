import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../../src/engine/state.js';
import { COMMODITY_IDS, seedBlockadeStrengths } from '../../src/engine/trade.js';
import { applyTradeRevenue } from '../../src/engine/prices.js';
import {
  ACTION_BITS,
  INSTRUMENTS,
  INSTRUMENT_IDS,
  INSTRUMENT_INDEX,
  actionIndex,
  actionTick,
  executeInstrument,
  onCooldown,
  recentExecutions,
  recordExecution,
} from '../../src/engine/instruments.js';

const world = createWorld({ seed: 1804, year: 1804, month: 2 });

function sandbox(id = 'France') {
  const nation = structuredClone(world.nations[id]);
  nation.fiscal = true;
  nation.debt = 0;
  nation.tariffs = new Array(COMMODITY_IDS.length).fill(20);
  return nation;
}

function byId(id) {
  return INSTRUMENTS.find((instrument) => instrument.id === id);
}

// §5.2 denominator: the 013 monthly tax formula (tick.js), evaluated at t=0 state.
function monthlyTax(nation) {
  const baseAnnual = nation.output * 0.08 * (nation.capacity / 100);
  const ratio = nation.debt / Math.max(3 * baseAnnual, 1e-9);
  const taxRate = 0.08 + 0.04 * Math.max(0, Math.min(1, ratio));
  return (nation.output * taxRate * (nation.capacity / 100)) / 12;
}

test('G6: 35 instruments — 20 tariffs appended after build_canals, COMMODITY_IDS order', () => {
  assert.equal(INSTRUMENTS.length, 35);
  const expected = COMMODITY_IDS.flatMap((commodity) => [
    `tariff_raise_${commodity}`,
    `tariff_cut_${commodity}`,
  ]);
  assert.deepEqual(INSTRUMENT_IDS.slice(15), expected);
  for (let index = 0; index < COMMODITY_IDS.length; index++) {
    const raise = INSTRUMENTS[15 + index * 2];
    const cut = INSTRUMENTS[16 + index * 2];
    assert.equal(raise.id, `tariff_raise_${COMMODITY_IDS[index]}`);
    assert.equal(cut.id, `tariff_cut_${COMMODITY_IDS[index]}`);
    assert.deepEqual(
      [raise.family, raise.costOut, raise.dLeg, raise.dCoer, raise.cd],
      ['fiscal', 0.005, -1, 0, 6],
    );
    assert.deepEqual([cut.family, cut.costOut, cut.dLeg, cut.dCoer, cut.cd], ['fiscal', 0.005, 1, 0, 6]);
    assert.deepEqual(raise.tariff, { commodity: index, delta: 3 });
    assert.deepEqual(cut.tariff, { commodity: index, delta: -3 });
    assert.deepEqual(raise.serves, { tariff_protection: 1 });
    assert.deepEqual(cut.serves, { market_access: 1 });
    assert.deepEqual(raise.loyaltyPlus, { artisans: 1 });
    assert.deepEqual(raise.loyaltyMinus, { capital: 1 });
    assert.deepEqual(cut.loyaltyPlus, { capital: 2 });
    assert.deepEqual(cut.loyaltyMinus, { artisans: 1 });
  }
});

test('G6: a raise adds +3 and a cut −3 to nation.tariffs[commodity]', () => {
  const nation = sandbox();
  const before = structuredClone(nation.interests);
  executeInstrument(world, nation, 'tariff_raise_grain');
  assert.equal(nation.tariffs[0], 23);
  assert.equal(nation.interests.artisans.loyalty, before.artisans.loyalty + 1);
  assert.equal(nation.interests.capital.loyalty, before.capital.loyalty - 1);
  executeInstrument(world, nation, 'tariff_cut_metals');
  assert.equal(nation.tariffs[3], 17);
  assert.equal(nation.interests.capital.loyalty, before.capital.loyalty + 1);
  assert.equal(nation.interests.artisans.loyalty, before.artisans.loyalty);
  executeInstrument(world, nation, 'tariff_cut_captives');
  assert.equal(nation.tariffs[9], 17);
  assert.equal(nation.tariffs.length, 10);
});

test('G6: rates stay inside 0–40 after ±3', () => {
  const nation = sandbox();
  nation.tariffs[0] = 39;
  executeInstrument(world, nation, 'tariff_raise_grain');
  assert.equal(nation.tariffs[0], 40);
  executeInstrument(world, nation, 'tariff_raise_grain');
  assert.equal(nation.tariffs[0], 40);
  nation.tariffs[1] = 1;
  executeInstrument(world, nation, 'tariff_cut_timber');
  assert.equal(nation.tariffs[1], 0);
  executeInstrument(world, nation, 'tariff_cut_timber');
  assert.equal(nation.tariffs[1], 0);
  for (const rate of nation.tariffs) assert.ok(Number.isInteger(rate) && rate >= 0 && rate <= 40);
});

test('G6: cooldown 6 is enforced for tariff instruments', () => {
  const nation = sandbox();
  const instrument = byId('tariff_raise_grain');
  executeInstrument(world, nation, instrument.id);
  assert.equal(nation.cooldowns[instrument.id], world.clock.tick);
  for (let tick = world.clock.tick; tick < world.clock.tick + 6; tick++) {
    assert.equal(onCooldown(nation, instrument, tick), true, `tick ${tick}`);
  }
  assert.equal(onCooldown(nation, instrument, world.clock.tick + 6), false);
  assert.equal(instrument.cd, 6);
});

test('G6: recentActions round-trips index 34 without recording future ticks', () => {
  assert.equal(INSTRUMENT_INDEX.tariff_cut_captives, 34);
  assert.ok(INSTRUMENT_IDS.length <= ACTION_BITS);
  const nation = sandbox();
  const tick = 4021;
  recordExecution(nation, 'tariff_cut_captives', tick);
  const entry = nation.recentActions.at(-1);
  assert.equal(entry, tick * ACTION_BITS + 34);
  assert.equal(actionTick(entry), tick);
  assert.equal(actionIndex(entry), 34);
  assert.equal(recentExecutions(nation, 'tariff_cut_captives', tick), 1);
  for (const value of nation.recentActions) assert.ok(actionTick(value) <= tick, 'future tick recorded');
  // a 4-bit packing would have wrapped 34 to 2; the 6-bit decode keeps the instrument distinct
  const fresh = sandbox();
  recordExecution(fresh, 'tax_raise', 0);
  recordExecution(fresh, 'tariff_raise_grain', 0);
  assert.equal(actionIndex(fresh.recentActions[0]), INSTRUMENT_INDEX.tax_raise);
  assert.equal(actionIndex(fresh.recentActions[1]), INSTRUMENT_INDEX.tariff_raise_grain);
  assert.notEqual(INSTRUMENT_INDEX.tariff_raise_grain, INSTRUMENT_INDEX.tax_raise);
});

test('G6: tariff revenue is 12.5 % (±1.5) of monthly tax revenue on the pinned probe', () => {
  const probe = createWorld({ seed: 1804, year: 1804, month: 2 });
  const blockades = seedBlockadeStrengths(probe);
  applyTradeRevenue(probe, { flows: probe.trade.routes, blockades });
  let tradeRevenue = 0;
  let taxRevenue = 0;
  for (const id of Object.keys(probe.nations).sort()) {
    const nation = probe.nations[id];
    if (!nation.fiscal) continue;
    tradeRevenue += nation.tradeRevenue;
    taxRevenue += monthlyTax(nation);
  }
  const share = (100 * tradeRevenue) / taxRevenue;
  console.log(`G6 tariff revenue ${tradeRevenue} / tax ${taxRevenue} = ${share.toFixed(3)} %`);
  assert.ok(Math.abs(share - 12.5) <= 1.5, `tariff revenue share ${share.toFixed(3)} %`);
  assert.ok(share >= 10 && share <= 18, `tariff revenue share ${share.toFixed(3)} % outside 10–18 %`);
});
