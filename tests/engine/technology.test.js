import test from 'node:test';
import assert from 'node:assert/strict';
import { assertInvariants, createWorld } from '../../src/engine/state.js';
import { tickMaterial, tickMonth } from '../../src/engine/tick.js';
import { COMMODITY_INDEX, commodityOutput } from '../../src/engine/trade.js';
import { computeBlockadeStrengths, maxNavyOf } from '../../src/engine/blockade.js';
import { strength, strengthWithTech } from '../../src/engine/war.js';
import {
  TECH_CAP,
  TECH_IDS,
  ideaPrintFactor,
  runTechnology,
  seedTech,
  techGate,
  techGrowthFactors,
  techNavyFactor,
  techOutputFactor,
  techPrintFactor,
  techTradeFactor,
  techWarFactor,
} from '../../src/engine/technology.js';

function fresh() {
  return createWorld({ seed: 1804, year: 1804, month: 2 });
}

const world = fresh();
const ids = Object.keys(world.nations);

function seeded(tech) {
  const index = TECH_IDS.indexOf(tech);
  return ids.filter((id) => world.nations[id].tech[index] === 0.2).sort();
}

test('G7: TECH_IDS canonical order and the exact 1804 seed set', () => {
  assert.deepEqual(TECH_IDS, [
    'rail',
    'steamship',
    'telegraph',
    'mass_press',
    'steel',
    'chemicals',
    'electrification',
    'oil_combustion',
  ]);
  assert.deepEqual(seeded('rail'), ['United Kingdom']);
  assert.deepEqual(seeded('steamship'), ['France', 'United Kingdom']);
  assert.deepEqual(seeded('telegraph'), []);
  assert.deepEqual(seeded('mass_press'), ['United Kingdom', 'United States']);
  assert.deepEqual(seeded('steel'), []);
  assert.deepEqual(seeded('chemicals'), ['United Kingdom']);
  assert.deepEqual(seeded('electrification'), []);
  assert.deepEqual(seeded('oil_combustion'), []);
  for (const id of ids) {
    const levels = world.nations[id].tech;
    assert.equal(levels.length, 8);
    for (const level of levels) assert.ok(level === 0 || level === 0.2);
  }
});

test('G7: no technology without every gate term; metals gates are absolute', () => {
  const uk = world.nations['United Kingdom'];
  const rail = TECH_IDS.indexOf('rail');
  const steel = TECH_IDS.indexOf('steel');

  // dev/capacity clear but absolute metalsOutput < 2.0 (UK 11.85 at output 32.9).
  const lean = { ...uk, output: 5 };
  assert.ok(lean.dev >= 70 && lean.capacity >= 60);
  assert.ok(commodityOutput(lean)[COMMODITY_INDEX.metals] < 2.0);
  assert.equal(techGate(lean, rail), false);

  // metals between 2.0 and 4.0: rail holds, steel does not.
  const middle = { ...uk, dev: 90, capacity: 72, output: 8 };
  const metals = commodityOutput(middle)[COMMODITY_INDEX.metals];
  assert.ok(metals >= 2.0 && metals < 4.0);
  assert.equal(techGate(middle, rail), true);
  assert.equal(techGate(middle, steel), false);

  // metals >= 4.0 clears the absolute steel gate.
  const rich = { ...middle, output: 12 };
  assert.ok(commodityOutput(rich)[COMMODITY_INDEX.metals] >= 4.0);
  assert.equal(techGate(rich, steel), true);

  // No year term: a gate only reads dev/capacity/urban/literacy/output.
  const yearless = { ...middle };
  delete yearless.year;
  assert.equal(techGate(yearless, rail), true);
});

test('G8: every factor is exactly 1 at tick 0 and without a world', () => {
  assert.equal(world.clock.tick, 0);
  const uk = world.nations['United Kingdom'];
  const france = world.nations.France;
  assert.equal(techOutputFactor(world, uk), 1);
  assert.equal(techTradeFactor(world, uk.id, france.id), 1);
  assert.equal(techNavyFactor(world, uk), 1);
  assert.equal(techWarFactor(world, uk), 1);
  assert.equal(techPrintFactor(world, uk), 1);
  assert.equal(ideaPrintFactor(world, uk), 1);
  assert.deepEqual(techGrowthFactors(world, uk), {
    output: 1,
    dev: 1,
    urban: 1,
    literacy: 1,
    capacity: 1,
    pop: 1,
  });

  for (const fn of [techOutputFactor, techNavyFactor, techWarFactor, techPrintFactor, ideaPrintFactor]) {
    assert.equal(fn(null, uk), 1);
  }
  assert.equal(techTradeFactor(null, uk.id, france.id), 1);
  assert.deepEqual(techGrowthFactors(null, uk), {
    output: 1,
    dev: 1,
    urban: 1,
    literacy: 1,
    capacity: 1,
    pop: 1,
  });
});

test('G8: t=0 trade/blockade anchors are unchanged', () => {
  const war = world.wars[0];
  assert.equal(maxNavyOf(world, war.sides.A), Math.max(...war.sides.A.map((id) => world.nations[id].navy)));
  assert.equal(maxNavyOf(world, war.sides.B), Math.max(...war.sides.B.map((id) => world.nations[id].navy)));
  assert.equal(computeBlockadeStrengths(world).size, 1);
  const uk = world.nations['United Kingdom'];
  assert.equal(strengthWithTech(world, uk), strength(uk));
  assert.equal(techTradeFactor(world, 'United Kingdom', 'France'), 1);
});

test('G8: material step stays inert with technology levels present', () => {
  const a = fresh();
  const b = fresh();
  for (const id of Object.keys(b.nations)) {
    b.nations[id].tech = b.nations[id].tech.map(() => 1);
  }
  for (let t = 0; t < 12; t++) {
    tickMaterial(a);
    tickMaterial(b);
  }
  for (const id of Object.keys(a.nations)) {
    assert.equal(b.nations[id].output, a.nations[id].output, id);
    assert.equal(b.nations[id].dev, a.nations[id].dev, id);
    assert.equal(b.nations[id].pop, a.nations[id].pop, id);
  }
});

test('G8: factor formulas and caps after tick 0', () => {
  const w = fresh();
  w.clock.tick = 1;
  const uk = w.nations['United Kingdom'];
  uk.tech = TECH_IDS.map(() => 1);
  assert.ok(Math.abs(techOutputFactor(w, uk) - 1.093044) < 1e-9);
  assert.ok(techOutputFactor(w, uk) <= TECH_CAP.output);
  assert.equal(techTradeFactor(w, uk.id, uk.id), TECH_CAP.trade);
  assert.equal(techNavyFactor(w, uk), 1.0815);
  assert.equal(techWarFactor(w, uk), 1.05);
  assert.equal(techPrintFactor(w, uk), 1.2);
  assert.equal(ideaPrintFactor(w, uk), 1.2);
  const growth = techGrowthFactors(w, uk);
  assert.equal(growth.urban, 1);
  assert.equal(growth.dev, TECH_CAP.devGrowth);
  assert.equal(growth.capacity, 1.232);
  assert.equal(growth.literacy, 1.15);
  assert.equal(growth.pop, 1.02);
  for (const [key, limit] of [
    ['output', TECH_CAP.output],
    ['dev', TECH_CAP.devGrowth],
    ['capacity', TECH_CAP.capacityGrowth],
    ['literacy', TECH_CAP.literacyGrowth],
    ['pop', TECH_CAP.popGrowth],
  ]) {
    assert.ok(growth[key] <= limit, `${key} exceeds its cap`);
  }
});

test('G8: trade factor is pair-symmetric and only needs the two nations', () => {
  const w = fresh();
  w.clock.tick = 1;
  w.nations['United Kingdom'].tech[TECH_IDS.indexOf('steamship')] = 0.6;
  w.nations.France.tech[TECH_IDS.indexOf('oil_combustion')] = 0.4;
  const ab = techTradeFactor(w, 'United Kingdom', 'France');
  const ba = techTradeFactor(w, 'France', 'United Kingdom');
  assert.equal(ab, ba);
  assert.ok(ab > 1 && ab <= TECH_CAP.trade);
  assert.ok(techTradeFactor(w, 'United Kingdom', 'United Kingdom') > ab);
});

test('G8: diffusion only while the gate holds, monotone and clamped', () => {
  const w = fresh();
  const uk = w.nations['United Kingdom'];
  const rail = TECH_IDS.indexOf('rail');
  const steel = TECH_IDS.indexOf('steel');
  const before = uk.tech[rail];
  w.clock.tick = 1;
  runTechnology(w, []);
  assert.ok(uk.tech[rail] > before && uk.tech[rail] <= 1);
  assert.equal(uk.tech[steel], 0, 'ungated technology must not grow');
  for (let t = 0; t < 360; t++) runTechnology(w, []);
  assert.ok(uk.tech[rail] > 0.9);
  assert.ok(uk.tech[rail] <= 1);
  assert.equal(assertInvariants(w), true);
});

test('G8: technology levels move only from tick 1; seeded levels are stored at t=0', () => {
  const w = fresh();
  const rail = TECH_IDS.indexOf('rail');
  assert.equal(w.nations['United Kingdom'].tech[rail], 0.2);
  assert.equal(techOutputFactor(w, w.nations['United Kingdom']), 1);
  for (let t = 0; t < 20; t++) tickMonth(w);
  assert.equal(w.clock.tick, 20);
  assert.ok(techOutputFactor(w, w.nations['United Kingdom']) > 1);
  assert.ok(techNavyFactor(w, w.nations['United Kingdom']) > 1);
  assert.ok(techTradeFactor(w, 'United Kingdom', 'France') > 1);
});

test('G8: the player tech_adopted event fires when a level first reaches 0.5', () => {
  const w = fresh();
  w.clock.tick = 1;
  const rail = TECH_IDS.indexOf('rail');
  w.nations['United Kingdom'].tech[rail] = 0.499999;
  const events = [];
  runTechnology(w, events);
  assert.equal(events.length, 1);
  assert.deepEqual(
    { kind: events[0].kind, nation: events[0].nation, tech: events[0].tech },
    { kind: 'tech_adopted', nation: 'United Kingdom', tech: 'rail' },
  );
});

test('G7: seedTech seeds 0.2 exactly where the gate holds', () => {
  const w = fresh();
  for (const id of Object.keys(w.nations)) w.nations[id].tech = new Array(8).fill(0);
  seedTech(w);
  for (const id of Object.keys(w.nations)) {
    const nation = w.nations[id];
    for (let k = 0; k < TECH_IDS.length; k++) {
      assert.equal(nation.tech[k], techGate(nation, k) ? 0.2 : 0, `${id}:${TECH_IDS[k]}`);
    }
  }
});
