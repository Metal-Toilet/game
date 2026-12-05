import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, assertInvariants } from '../../src/engine/state.js';
import {
  CONTRADICTION_EFFECTS,
  CONTRADICTION_IDS,
  CONTRADICTION_REDUCERS,
} from '../../src/engine/contradictions.js';
import {
  DEMAND_PRIMARY,
  DEMAND_SECONDARY,
  INTERESTS,
  refreshPowers,
  voteFor,
} from '../../src/engine/interests.js';
import { ideologyBiasFor } from '../../src/engine/politics.js';
import { ideaBiasFor } from '../../src/engine/ideas.js';
import { INSTRUMENTS, INSTRUMENT_IDS } from '../../src/engine/instruments.js';
import {
  AFFORDABILITY_FLOOR,
  alignOf,
  executeInstrument,
  INSTRUMENT_INDEX,
  recordExecution,
  saturationOf,
  expressionOf,
  feasibilityOf,
  financeOf,
  feasibilityFrom,
  onCooldown,
  principalOf,
  utilityOf,
} from '../../src/engine/instruments.js';
import { cabinetBudget, runCabinet } from '../../src/engine/cabinet.js';
import { createRng } from '../../src/engine/rng.js';
import { principalContradiction } from '../../src/engine/contradictions.js';

// §5 pinned table: id, family, costOut, dLeg, dCoer, cd.
const COMMODITIES = [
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

const TABLE = [
  ['tax_raise', 'fiscal', 0, -3, 0, 0],
  ['tax_cut', 'fiscal', 0.01, 2, 0, 0],
  ['spend_relief', 'fiscal', 0.02, 3, 0, 0],
  ['borrow', 'fiscal', 0.05, 0, 0, 0],
  ['police_expand', 'coercive', 0.01, -1, 3, 0],
  ['emergency_powers', 'coercive', 0.01, -5, 5, 0],
  ['army_expand', 'coercive', 0.03, -1, 6, 0],
  ['land_reform', 'legislative', 0.02, 2, 0, 6],
  ['labour_rights', 'legislative', 0.01, 1, 0, 6],
  ['representation_expand', 'legislative', 0.01, 3, 0, 12],
  ['abolition_act', 'legislative', 0.04, 4, 0, 24],
  ['offices', 'patronage', 0.01, 2, 0, 0],
  ['church_subvention', 'patronage', 0.01, 3, 0, 0],
  ['press_control', 'patronage', 0.01, -1, 0, 6],
  ['build_canals', 'infrastructure', 0.03, 0, 0, 12],
  // §5.3 (016): 20 tariff instruments, COMMODITY_IDS order, raise before cut.
  ...COMMODITIES.flatMap((commodity) => [
    [`tariff_raise_${commodity}`, 'fiscal', 0.005, -1, 0, 6],
    [`tariff_cut_${commodity}`, 'fiscal', 0.005, 1, 0, 6],
  ]),
];

function fullNation(world, id = 'United Kingdom') {
  const nation = structuredClone(world.nations[id]);
  for (const interestId of INTERESTS) {
    if (!nation.interests[interestId]) {
      nation.interests[interestId] = {
        power: 1,
        access: 0.5,
        organisation: 50,
        loyalty: 50,
        demandFulfil: 0.5,
      };
    }
  }
  nation.interests = Object.fromEntries(
    Object.keys(nation.interests)
      .sort()
      .map((key) => [key, nation.interests[key]]),
  );
  for (const contradictionId of CONTRADICTION_IDS) {
    if (!nation.contradictions[contradictionId]) {
      nation.contradictions[contradictionId] = { intensity: 60, organisation: 50 };
    }
  }
  nation.contradictions = Object.fromEntries(
    Object.keys(nation.contradictions)
      .sort()
      .map((key) => [key, nation.contradictions[key]]),
  );
  return nation;
}

function close(actual, expected, message) {
  assert.ok(Math.abs(actual - expected) <= 1e-12, `${message}: ${actual} !== ${expected}`);
}

function clampRate(value) {
  return Math.max(0, Math.min(40, value));
}

function sandbox(id = 'United Kingdom') {
  const world = createWorld({ seed: 1804, year: 1804, month: 2 });
  world.nations[id] = fullNation(world, id);
  return { world, nation: world.nations[id] };
}

test('§5 table: 35 instruments with pinned family/cost/deltas/cooldowns', () => {
  assert.equal(INSTRUMENTS.length, 35);
  assert.deepEqual(
    INSTRUMENTS.map((i) => [i.id, i.family, i.costOut, i.dLeg, i.dCoer, i.cd]),
    TABLE,
  );
  assert.deepEqual(
    INSTRUMENT_IDS,
    TABLE.map((row) => row[0]),
  );
});

test('§5 serves: signs are {-1,0,1} and every instrument has a non-zero (interest, token) pair', () => {
  for (const instrument of INSTRUMENTS) {
    for (const [token, sign] of Object.entries(instrument.serves)) {
      assert.ok([-1, 0, 1].includes(sign), `${instrument.id}.${token} = ${sign}`);
      assert.notEqual(sign, 0, `${instrument.id}.${token} is zero`);
    }
    const aligned = INTERESTS.filter((interestId) => alignOf(interestId, instrument) !== 0);
    assert.ok(aligned.length > 0, `${instrument.id} has no aligned interest`);
  }
});

test('§5 alignment: pinned worked examples (press_control/clergy, tax_raise/officials, representation/capital)', () => {
  const byId = Object.fromEntries(INSTRUMENTS.map((i) => [i.id, i]));
  assert.equal(alignOf('clergy', byId.press_control), 0.5, 'moral_regulation is clergy secondary');
  assert.equal(alignOf('officials', byId.tax_raise), 0.5, 'salaries is officials secondary');
  assert.equal(alignOf('landed', byId.tax_raise), -0.5, 'low_land_tax is landed secondary, negative');
  assert.equal(alignOf('capital', byId.representation_expand), 1, 'legal_security is capital primary');
  assert.equal(alignOf('labour', byId.representation_expand), 0.5, 'combination_rights secondary');
  assert.equal(alignOf('labour', byId.labour_rights), 1.5, 'wages 1.0 + combination_rights 0.5');
  assert.equal(alignOf('military', byId.army_expand), 1, 'budget_share primary');
  // demand weights come from the §3.5 primary/secondary table
  for (const instrument of INSTRUMENTS) {
    const alignment = INTERESTS.reduce((sum, id) => sum + alignOf(id, instrument), 0);
    assert.ok(Number.isFinite(alignment), instrument.id);
  }
  for (const interestId of INTERESTS) {
    assert.ok(DEMAND_PRIMARY[interestId]);
    assert.ok(DEMAND_SECONDARY[interestId]);
  }
});

test('§5 feasibility: fiscal family is closed to non-fiscal nations, the other 11 stay available', () => {
  const { world } = sandbox();
  const nonFiscal = structuredClone(world.nations['United Kingdom']);
  nonFiscal.fiscal = false;
  nonFiscal.debt = 0;
  const fiscalIds = INSTRUMENTS.filter((i) => i.family === 'fiscal').map((i) => i.id);
  const otherIds = INSTRUMENTS.filter((i) => i.family !== 'fiscal').map((i) => i.id);
  for (const id of fiscalIds) {
    assert.equal(
      feasibilityOf(
        nonFiscal,
        INSTRUMENTS.find((i) => i.id === id),
      ),
      0,
      id,
    );
  }
  for (const id of otherIds) {
    assert.ok(
      feasibilityOf(
        nonFiscal,
        INSTRUMENTS.find((i) => i.id === id),
      ) > 0,
      id,
    );
  }
});

test('§5 feasibility formula: f = clamp(familyMult · affordability, 0, 1) with a 0.15 floor', () => {
  const { nation } = sandbox();
  const finance = financeOf(nation);
  const borrow = INSTRUMENTS.find((i) => i.id === 'borrow');
  const expected = Math.max(
    AFFORDABILITY_FLOOR,
    Math.max(
      0,
      Math.min(1, 1 * (1 - (nation.debt + borrow.costOut * nation.output) / (3 * finance.annualRevenue))),
    ),
  );
  assert.equal(feasibilityFrom(borrow, finance), expected);
  const police = INSTRUMENTS.find((i) => i.id === 'police_expand');
  assert.equal(
    feasibilityFrom(police, finance),
    (nation.coercion / 100) *
      Math.max(
        AFFORDABILITY_FLOOR,
        Math.max(
          0,
          Math.min(1, 1 - (nation.debt + police.costOut * nation.output) / (3 * finance.annualRevenue)),
        ),
      ),
  );
  // zero-cost fiscal instruments ignore affordability entirely
  const taxRaise = INSTRUMENTS.find((i) => i.id === 'tax_raise');
  assert.equal(feasibilityFrom(taxRaise, finance), 1);
  // the floor keeps costly instruments (weakly) feasible even at the debt ceiling
  const broke = structuredClone(nation);
  broke.debt = 3 * finance.annualRevenue;
  assert.equal(feasibilityFrom(borrow, financeOf(broke)), AFFORDABILITY_FLOOR);
});

test('§5 utility matches the pinned formula term by term', () => {
  const { nation } = sandbox('France');
  const principal = principalContradiction(nation.contradictions);
  assert.equal(principalOf(nation.contradictions), principal);
  const weights = {};
  let total = 0;
  for (const id of Object.keys(nation.interests).sort()) {
    const vote = voteFor(nation.interests[id], id, nation.regime);
    weights[id] = vote;
    total += vote;
  }
  const bias = ideologyBiasFor(nation.regime);
  const ideaBias = ideaBiasFor(null, nation);
  for (const instrument of INSTRUMENTS) {
    const f = feasibilityOf(nation, instrument);
    if (!(f > 0)) {
      assert.equal(utilityOf(nation, instrument), 0, instrument.id);
      continue;
    }
    let alignment = 0;
    for (const id of Object.keys(weights)) alignment += (weights[id] / total) * alignOf(id, instrument);
    const effectKeys = Object.keys(CONTRADICTION_EFFECTS[instrument.id] ?? {});
    const names =
      effectKeys.includes(principal) ||
      Object.hasOwn(instrument.principal, 'expression') ||
      Object.hasOwn(instrument.principal, 'organisation');
    const pressure = names ? 1 + (0.5 * nation.contradictions[principal].intensity) / 100 : 1;
    const expected =
      alignment * f * bias[instrument.family] * (ideaBias[instrument.id] ?? 1) * pressure +
      (0.02 * nation.capacity) / 100;
    close(utilityOf(nation, instrument), expected, instrument.id);
  }
});

test('§5 execution: costs, legitimacy, coercion, loyalty and access deltas', () => {
  const { world, nation } = sandbox('France');
  const before = structuredClone(nation);
  const result = executeInstrument(world, nation, 'tax_raise');
  assert.deepEqual(result.reductions, []);
  assert.equal(nation.legitimacy, before.legitimacy - 3);
  assert.equal(nation.coercion, before.coercion);
  for (const [id, delta] of Object.entries({ peasantry: 4, labour: 4, capital: 3 })) {
    assert.equal(nation.interests[id].loyalty, before.interests[id].loyalty - delta, id);
  }
  assert.equal(nation.contradictions['fiscal-consent'].intensity > 0, true);
  assert.equal(
    nation.contradictions['fiscal-consent'].intensity,
    Math.round((before.contradictions['fiscal-consent'].intensity + 5) * 1e6) / 1e6,
  );
  assert.equal(world.records.instrumentCounts.tax_raise, 1);

  const spend = structuredClone(nation);
  spend.debt = 0;
  executeInstrument(world, spend, 'spend_relief');
  assert.equal(spend.debt, Math.round(0.02 * spend.output * 1e6) / 1e6);

  const access = structuredClone(nation);
  const beforeAccess = access.interests.labour.access;
  executeInstrument(world, access, 'representation_expand');
  assert.equal(access.interests.labour.access, Math.min(1, beforeAccess + 0.05));

  const canals = structuredClone(nation);
  const beforeDev = canals.dev;
  const beforeUrban = canals.urban;
  executeInstrument(world, canals, 'build_canals');
  assert.equal(canals.dev, beforeDev + 1);
  assert.equal(canals.urban, Math.round((beforeUrban + 0.5) * 1e6) / 1e6);
});

test('§5 labour_rights lifts labour legal standing by +0.05 (stored, clamped)', () => {
  const { world, nation } = sandbox('France');
  const labourRight = INSTRUMENTS.find((instrument) => instrument.id === 'labour_rights');
  assert.deepEqual(labourRight.legal, { labour: 0.05 });
  const before = nation.interests.labour.legal;
  executeInstrument(world, nation, 'labour_rights');
  assert.equal(nation.interests.labour.legal, Math.round((before + 0.05) * 1e6) / 1e6);
  assert.ok(nation.interests.labour.legal <= 1);
  // power is recomputed by the next tick's §3.4 step from the new legal standing
  const refreshed = structuredClone(nation);
  refreshPowers(refreshed);
  assert.notEqual(refreshed.interests.labour.power, nation.interests.labour.power);
});

test('G5: suppression raises organisation while lowering expression', () => {
  for (const id of ['police_expand', 'emergency_powers', 'press_control']) {
    const { world, nation } = sandbox('France');
    for (const contradictionId of Object.keys(nation.contradictions)) {
      nation.contradictions[contradictionId].intensity = 50;
      nation.contradictions[contradictionId].organisation = 40;
    }
    const principal = principalOf(nation.contradictions);
    const entry = nation.contradictions[principal];
    const organisationBefore = entry.organisation;
    const expressionBefore = expressionOf(entry);
    const result = executeInstrument(world, nation, id);
    assert.ok(result, id);
    assert.ok(entry.organisation > organisationBefore, `${id} did not raise organisation`);
    assert.ok(expressionOf(entry) < expressionBefore, `${id} did not lower expression`);
  }
});

test('G5: every instrument moves at least one interest and one contradiction in a scripted scenario', () => {
  for (const instrument of INSTRUMENTS) {
    const { world, nation } = sandbox('France');
    nation.fiscal = true;
    nation.debt = 0;
    const beforeInterests = structuredClone(nation.interests);
    const beforeContradictions = structuredClone(nation.contradictions);
    const beforeTariffs = [...nation.tariffs];
    const result = executeInstrument(world, nation, instrument.id);
    assert.ok(result, `${instrument.id} did not execute`);
    const interestsMoved =
      instrument.abolition ||
      Object.keys(nation.interests).some(
        (id) =>
          !beforeInterests[id] ||
          nation.interests[id].loyalty !== beforeInterests[id].loyalty ||
          nation.interests[id].access !== beforeInterests[id].access,
      );
    assert.ok(interestsMoved, `${instrument.id} moved no interest`);
    if (instrument.abolition) {
      assert.equal(Object.hasOwn(nation.contradictions, 'coercion-freedom'), false, instrument.id);
      continue;
    }
    if (instrument.tariff) {
      // §5.3: tariff instruments carry no contradiction effect; the rate is their channel.
      assert.equal(
        nation.tariffs[instrument.tariff.commodity],
        clampRate(beforeTariffs[instrument.tariff.commodity] + instrument.tariff.delta),
        instrument.id,
      );
      continue;
    }
    const contradictionsMoved = Object.keys(nation.contradictions).some(
      (id) =>
        !beforeContradictions[id] ||
        nation.contradictions[id].intensity !== beforeContradictions[id].intensity ||
        nation.contradictions[id].organisation !== beforeContradictions[id].organisation,
    );
    assert.ok(contradictionsMoved, `${instrument.id} moved no contradiction`);
  }
});

test('§4 reducers: every contradiction has a §5 reducer instrument that lowers its intensity', () => {
  for (const id of CONTRADICTION_IDS) {
    assert.ok(CONTRADICTION_REDUCERS[id].length >= 1, `${id} has no reducer`);
    for (const reducer of CONTRADICTION_REDUCERS[id]) {
      const { world, nation } = sandbox('France');
      nation.debt = 0;
      const before = structuredClone(nation.contradictions[id]);
      executeInstrument(world, nation, reducer.instrument);
      if (nation.contradictions[id] === undefined) {
        assert.equal(reducer.instrument, 'abolition_act', `${reducer.instrument} dropped ${id}`);
        continue;
      }
      assert.ok(
        nation.contradictions[id].intensity < before.intensity,
        `${reducer.instrument} did not reduce ${id}`,
      );
    }
  }
});

test('§5 saturation: 0.85^k over the last 6 months damps repeat use', () => {
  const { world, nation } = sandbox('France');
  const borrow = INSTRUMENTS.find((instrument) => instrument.id === 'borrow');
  assert.equal(saturationOf(nation, 'borrow', 0), 1);
  recordExecution(nation, 'borrow', 0);
  assert.equal(saturationOf(nation, 'borrow', 0), 0.85);
  recordExecution(nation, 'borrow', 1);
  recordExecution(nation, 'borrow', 2);
  assert.equal(saturationOf(nation, 'borrow', 2), Math.pow(0.85, 3));
  // executions older than the 6-month window no longer count
  assert.equal(saturationOf(nation, 'borrow', 6), Math.pow(0.85, 2));
  assert.equal(saturationOf(nation, 'borrow', 9), 1);
  // §8 storage: small integers tick*16 + instrument index
  assert.equal(nation.recentActions[0], INSTRUMENT_INDEX.borrow);
  // saturation multiplies into utility (§5) and execution extends the log
  const dampedUtility = utilityOf(nation, borrow, { tick: 2 });
  const plainUtility = utilityOf(nation, borrow, { tick: 9 });
  assert.ok(dampedUtility < plainUtility, 'saturation did not damp utility');
  executeInstrument(world, nation, 'borrow');
  assert.equal(nation.recentActions.at(-1), INSTRUMENT_INDEX.borrow);
  assert.equal(nation.recentActions.length, 4);
});

test('§5 cooldowns: executed instruments block for cd months and then release', () => {
  const { world, nation } = sandbox('France');
  const pressControl = INSTRUMENTS.find((instrument) => instrument.id === 'press_control');
  executeInstrument(world, nation, 'press_control');
  assert.equal(nation.cooldowns.press_control, world.clock.tick);
  assert.equal(onCooldown(nation, pressControl, world.clock.tick), true);
  for (let tick = 1; tick < 6; tick++) {
    assert.equal(onCooldown(nation, pressControl, tick), true, `tick ${tick}`);
  }
  assert.equal(onCooldown(nation, pressControl, 6), false);
  assert.equal(onCooldown(nation, pressControl, 7), false);
});

test('abolition_act applies the §4 roster mutation and keeps invariants', () => {
  const world = createWorld({ seed: 1804, year: 1804, month: 2 });
  const jamaica = world.nations['Jamaica'];
  jamaica.debt = 0;
  assert.ok(Object.hasOwn(jamaica.interests, 'coerced'));
  executeInstrument(world, jamaica, 'abolition_act');
  assert.equal(Object.hasOwn(jamaica.interests, 'coerced'), false);
  assert.equal(Object.hasOwn(jamaica.interests, 'planters'), false);
  assert.equal(Object.hasOwn(jamaica.contradictions, 'coercion-freedom'), false);
  assert.equal(jamaica.classes.coerced, 0);
  assert.equal(assertInvariants(world), true);
});

test('cabinet execution respects budget and empty rosters skip the cabinet', () => {
  const world = createWorld({ seed: 1804, year: 1804, month: 2 });
  const rng = createRng(7);
  for (const id of Object.keys(world.nations).sort()) {
    const nation = world.nations[id];
    const actions = runCabinet(world, nation, rng, {});
    assert.ok(actions.length <= cabinetBudget(nation), `${id} exceeded budget`);
    if (Object.keys(nation.interests).length === 0) assert.deepEqual(actions, [], id);
  }
  assert.equal(cabinetBudget({ capacity: 69 }), 2);
  assert.equal(cabinetBudget({ capacity: 70 }), 3);
});
