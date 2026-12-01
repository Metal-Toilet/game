import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, cloneWorld, worldHash, assertInvariants } from '../../src/engine/state.js';
import { decodeV6, encodeV6 } from '../../src/engine/save.js';
import { tickMonth } from '../../src/engine/tick.js';
import {
  cabinetBudget,
  cabinetChoices,
  checkRupture,
  conservativeDefault,
  runCabinet,
} from '../../src/engine/cabinet.js';
import {
  INSTRUMENTS,
  executeInstrument,
  feasibilityOf,
  onCooldown,
  setCooldown,
  utilityOf,
} from '../../src/engine/instruments.js';
import { createRng } from '../../src/engine/rng.js';

function countingRng(seed = 11) {
  const inner = createRng(seed);
  return {
    calls: 0,
    nextFloat() {
      this.calls += 1;
      return inner.nextFloat();
    },
  };
}

test('§0 budget: 2 instruments/month, 3 at capacity >= 70', () => {
  assert.equal(cabinetBudget({ capacity: 0 }), 2);
  assert.equal(cabinetBudget({ capacity: 69.999 }), 2);
  assert.equal(cabinetBudget({ capacity: 70 }), 3);
  assert.equal(cabinetBudget({ capacity: 100 }), 3);
});

test('G7: the cabinet never exceeds the budget and never repeats an instrument', () => {
  const world = createWorld({ seed: 1804, year: 1804, month: 2 });
  const rng = createRng(3);
  for (const id of Object.keys(world.nations).sort()) {
    const nation = world.nations[id];
    const actions = runCabinet(world, nation, rng, {});
    assert.ok(actions.length <= cabinetBudget(nation), `${id}: ${actions.length} actions`);
    assert.equal(new Set(actions).size, actions.length, `${id}: repeated instrument`);
  }
});

test('G7: cooldowns block repeat use and release after cd months', () => {
  const world = createWorld({ seed: 1804, year: 1804, month: 2 });
  const nation = world.nations['United Kingdom'];
  const pressControl = INSTRUMENTS.find((instrument) => instrument.id === 'press_control');
  setCooldown(nation, 'press_control', 0);
  assert.equal(onCooldown(nation, pressControl, 0), true);
  const rng = createRng(1);
  for (let i = 1; i < 6; i++) {
    const choices = cabinetChoices(world, nation, rng);
    assert.equal(choices.includes('press_control'), false, `press_control chosen on cooldown (${i})`);
    world.clock.tick += 1;
  }
  assert.equal(onCooldown(nation, pressControl, 6), false);
});

test('G2/G10: cabinet near-tie draws are reproducible, one draw per tie, and advance clock.rngState', () => {
  const nation = createWorld({ seed: 1804, year: 1804, month: 2 }).nations['United Kingdom'];
  const a = countingRng(42);
  const b = countingRng(42);
  const worldA = createWorld({ seed: 1804, year: 1804, month: 2 });
  const worldB = createWorld({ seed: 1804, year: 1804, month: 2 });
  const first = cabinetChoices(worldA, worldA.nations['United Kingdom'], a);
  const second = cabinetChoices(worldB, worldB.nations['United Kingdom'], b);
  assert.deepEqual(first, second);
  assert.equal(a.calls, b.calls);
  assert.ok(a.calls <= cabinetBudget(nation), 'more draws than selection rounds');

  // the tick consumes the world RNG: clock.rngState advances and is part of worldHash (§9 G2)
  const world = createWorld({ seed: 1804, year: 1804, month: 2 });
  tickMonth(world);
  assert.notEqual(world.clock.rngState, world.clock.seed);
  const replay = decodeV6(encodeV6(cloneWorld(world)));
  assert.equal(replay.clock.rngState, world.clock.rngState);
  tickMonth(world);
  tickMonth(replay);
  assert.equal(worldHash(replay), worldHash(world));
});

test('G2: two identical worlds stay identical over 24 ticks with cabinet draws', () => {
  const a = createWorld({ seed: 1804, year: 1804, month: 2 });
  const b = createWorld({ seed: 1804, year: 1804, month: 2 });
  for (let i = 0; i < 24; i++) {
    tickMonth(a);
    tickMonth(b);
  }
  assert.equal(worldHash(a), worldHash(b));
  assert.ok(Object.keys(a.records.instrumentCounts).length > 1, 'no instruments executed');
});

test('§5 player actions: valid actions execute, invalid ones are rejected, defaults fill the rest', () => {
  const world = createWorld({ seed: 1804, year: 1804, month: 2 });
  const uk = world.nations[world.player];
  const rng = createRng(5);
  const before = structuredClone(uk.contradictions['fiscal-consent']);

  const executed = runCabinet(world, uk, rng, {
    playerActions: [
      { instrument: 'tax_raise' },
      { instrument: 'not_an_instrument' },
      { instrument: 'build_canals' },
      { instrument: 'tax_raise' },
    ],
  });
  assert.ok(executed.includes('tax_raise'));
  assert.equal(executed.length, cabinetBudget(uk));
  assert.equal(uk.cooldowns.tax_raise, world.clock.tick, 'tax_raise did not execute');
  assert.ok(
    uk.contradictions['fiscal-consent'].intensity > before.intensity,
    'tax_raise did not raise fiscal-consent',
  );
  assert.ok((world.records.instrumentCounts.tax_raise ?? 0) >= 1);

  const capped = createWorld({ seed: 1804, year: 1804, month: 2 });
  const uk2 = capped.nations[capped.player];
  const actions = runCabinet(capped, uk2, createRng(5), {
    playerActions: [{ instrument: 'tax_raise' }, { instrument: 'tax_cut' }, { instrument: 'borrow' }],
  });
  assert.equal(actions.length, cabinetBudget(uk2));
});

test('§5 diversity rotation: the last slot goes to an instrument unused in the previous 12 months', () => {
  const world = createWorld({ seed: 1804, year: 1804, month: 2 });
  const nation = world.nations['France'];
  const rng = createRng(9);
  const lastUsed = new Map();
  const chosen = new Set();
  for (let month = 0; month < 36; month++) {
    world.clock.tick = month;
    const choices = cabinetChoices(world, nation, rng);
    const rotation = choices.at(-1);
    const recently = (id) => lastUsed.has(id) && month - lastUsed.get(id) < 12;
    if (recently(rotation)) {
      // the fallback (top utility) is only allowed when nothing else is available
      const alternatives = INSTRUMENTS.filter(
        (instrument) =>
          !choices.slice(0, -1).includes(instrument.id) &&
          !recently(instrument.id) &&
          !onCooldown(nation, instrument, month) &&
          feasibilityOf(nation, instrument) > 0,
      );
      assert.equal(alternatives.length, 0, `${rotation} repeated while ${alternatives.length} unused`);
    }
    for (const id of choices) {
      setCooldown(nation, id, month);
      lastUsed.set(id, month);
      chosen.add(id);
    }
  }
  assert.ok(chosen.size >= 12, `rotation only reached ${chosen.size} instruments in 36 months`);
});

test('§5 player drift: an ignored player nation uses the AI utility + rotation policy with bias^2', () => {
  const world = createWorld({ seed: 1804, year: 1804, month: 2 });
  const twin = createWorld({ seed: 1804, year: 1804, month: 2 });
  const uk = world.nations[world.player];
  const executed = runCabinet(world, uk, createRng(5), {});
  const expected = cabinetChoices(twin, twin.nations[twin.player], createRng(5), null, {
    biasTwice: true,
  });
  assert.deepEqual(executed, expected);
  assert.equal(executed.length, cabinetBudget(uk));

  // and it drifts across the catalogue instead of repeating one fiscal trio
  const drift = createWorld({ seed: 1804, year: 1804, month: 2 });
  const player = drift.nations[drift.player];
  const seen = new Set();
  for (let i = 0; i < 24; i++) {
    tickMonth(drift);
    const tick = drift.clock.tick;
    for (const [id, last] of Object.entries(player.cooldowns)) if (last === tick) seen.add(id);
  }
  assert.ok(seen.size >= 6, `player only used ${[...seen].join(',')}`);
});

test('G5/G7: empty-roster nations skip the cabinet and instruments increment instrumentCounts', () => {
  const world = createWorld({ seed: 1804, year: 1804, month: 2 });
  const antarctica = world.nations['Antarctica'];
  assert.deepEqual(runCabinet(world, antarctica, createRng(1), {}), []);
  assert.deepEqual(world.records.instrumentCounts, {});

  const jamaica = world.nations['Jamaica'];
  const before = { ...world.records.instrumentCounts };
  const actions = runCabinet(world, jamaica, createRng(1), {});
  assert.ok(actions.length > 0);
  for (const action of actions) {
    assert.ok((world.records.instrumentCounts[action] ?? 0) > (before[action] ?? 0), action);
  }
});

test('§4 outcome: rupture needs tier antagonistic + organisation >= 60 + (debtRatio >= 2 or coercion < 40)', () => {
  const world = createWorld({ seed: 1804, year: 1804, month: 2 });
  const nation = world.nations['France'];
  nation.coercion = 30;
  for (const id of Object.keys(nation.contradictions)) {
    nation.contradictions[id].intensity = 60;
    nation.contradictions[id].organisation = 55;
  }
  assert.equal(checkRupture(world, nation), null, 'no antagonistic contradiction');

  nation.contradictions['surplus-tenure'].intensity = 72;
  nation.contradictions['surplus-tenure'].organisation = 62;
  const legitimacy = nation.legitimacy;
  const coercion = nation.coercion;
  const rupture = checkRupture(world, nation);
  assert.equal(rupture.contradiction, 'surplus-tenure');
  assert.equal(rupture.kind, 'rupture');
  assert.equal(nation.legitimacy, Math.round((legitimacy - 10) * 1e6) / 1e6);
  assert.equal(nation.coercion, Math.round((coercion - 5) * 1e6) / 1e6);
  assert.equal(nation.contradictions['surplus-tenure'].intensity, 50);
  assert.equal(nation.contradictions['surplus-tenure'].organisation, 40);
  assert.equal(world.records.outcomes.at(-1).kind, 'rupture');
  assert.equal(world.records.outcomes.at(-1).nation, 'France');
  assert.equal(assertInvariants(world), true);

  // 24-month cooldown per contradiction
  nation.contradictions['surplus-tenure'].intensity = 72;
  nation.contradictions['surplus-tenure'].organisation = 62;
  world.clock.tick = 12;
  assert.equal(checkRupture(world, nation), null, 'rupture repeated inside the cooldown');
  world.clock.tick = 24;
  assert.ok(checkRupture(world, nation), 'rupture blocked after the cooldown');
  assert.equal(assertInvariants(world), true);
});

test('§4 outcome: a cabinet instrument cutting an antagonistic contradiction by >= 8 records a concession', () => {
  const world = createWorld({ seed: 1804, year: 1804, month: 2 });
  world.player = 'France';
  const nation = world.nations['France'];
  nation.debt = 0;
  nation.contradictions['surplus-tenure'].intensity = 76;
  nation.contradictions['surplus-tenure'].organisation = 50;
  const executed = runCabinet(world, nation, createRng(2), {
    playerActions: [{ instrument: 'land_reform' }],
  });
  assert.ok(executed.includes('land_reform'), 'land_reform not executed');
  const record = world.records.outcomes.find((o) => o.instrument === 'land_reform');
  assert.ok(record, 'no concession recorded');
  assert.equal(record.contradiction, 'surplus-tenure');
  assert.equal(record.kind, 'concession');
  assert.equal(record.tick, world.clock.tick);

  // §5 12-month per-contradiction cooldown (instrument cooldown cleared at tick 6)
  world.clock.tick = 8;
  nation.contradictions['surplus-tenure'].intensity = 76;
  const again = runCabinet(world, nation, createRng(3), {
    playerActions: [{ instrument: 'land_reform' }],
  });
  assert.ok(again.includes('land_reform'));
  assert.equal(
    world.records.outcomes.filter((o) => o.contradiction === 'surplus-tenure').length,
    1,
    'concession repeated inside the 12-month cooldown',
  );
});

test('§5 outcome mapping: coercive expression suppression on an antagonistic contradiction records repression', () => {
  const world = createWorld({ seed: 1804, year: 1804, month: 2 });
  world.player = 'France';
  const nation = world.nations['France'];
  for (const id of Object.keys(nation.contradictions)) {
    nation.contradictions[id].intensity = 50;
    nation.contradictions[id].organisation = 50;
  }
  const principal = nation.contradictions['surplus-tenure'];
  principal.intensity = 80;
  principal.organisation = 50;
  const executed = runCabinet(world, nation, createRng(4), {
    playerActions: [{ instrument: 'police_expand', target: 'surplus-tenure' }],
  });
  assert.ok(executed.includes('police_expand'));
  const record = world.records.outcomes.find((o) => o.instrument === 'police_expand');
  assert.ok(record, 'no repression recorded');
  assert.equal(record.kind, 'repression');
  assert.equal(record.contradiction, 'surplus-tenure');
});

test('§4 outcome: a non-antagonistic reduction records nothing', () => {
  const world = createWorld({ seed: 1804, year: 1804, month: 2 });
  const nation = world.nations['France'];
  nation.debt = 0;
  nation.contradictions['surplus-tenure'].intensity = 55;
  executeInstrument(world, nation, 'land_reform');
  assert.equal(world.records.outcomes.length, 0);
});

test('G2: save → load → tick reproduces the direct tick including cabinet state', () => {
  const direct = createWorld({ seed: 1804, year: 1804, month: 2 });
  for (let i = 0; i < 24; i++) tickMonth(direct);
  const loaded = decodeV6(encodeV6(cloneWorld(direct)));
  tickMonth(direct);
  tickMonth(loaded);
  assert.equal(worldHash(loaded), worldHash(direct));

  const fresh = createWorld({ seed: 1804, year: 1804, month: 2 });
  for (let i = 0; i < 24; i++) tickMonth(fresh);
  const restored = decodeV6(encodeV6(cloneWorld(fresh)));
  for (let i = 0; i < 6; i++) {
    tickMonth(fresh);
    tickMonth(restored);
  }
  assert.equal(worldHash(restored), worldHash(fresh));
  assert.ok(Object.keys(fresh.nations[fresh.player].cooldowns).length > 0, 'cooldowns are persisted');
});
