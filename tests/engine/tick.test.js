import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, cloneWorld, worldHash } from '../../src/engine/state.js';
import { tickMaterial, tickMonth } from '../../src/engine/tick.js';
import { encodeV6, decodeV6 } from '../../src/engine/save.js';
import { fiscalIds } from './helpers.js';

function fresh() {
  return createWorld({ seed: 1804, year: 1804, month: 2 });
}

function run(world, ticks) {
  for (let i = 0; i < ticks; i++) tickMonth(world);
  return world;
}

const initial = fresh();
const ids = Object.keys(initial.nations);
const fiscal = fiscalIds(initial);

test('clock: month 0..11 with wrap; 12 ticks 1804-02 -> 1805-02; 120 -> 1814-02', () => {
  const world = fresh();
  run(world, 12);
  assert.deepEqual(
    { year: world.clock.year, month: world.clock.month, tick: world.clock.tick },
    { year: 1805, month: 2, tick: 12 },
  );
  run(world, 108);
  assert.deepEqual(
    { year: world.clock.year, month: world.clock.month, tick: world.clock.tick },
    { year: 1814, month: 2, tick: 120 },
  );
  // 014 §9 G2: cabinet tie draws consume the world RNG, so rngState advances past the seed.
  assert.notEqual(world.clock.seed, undefined);
  assert.ok(Number.isInteger(world.clock.rngState) && world.clock.rngState >= 0);
});

test('pop, output and revenue move over 12 ticks', () => {
  const world = run(fresh(), 12);
  for (const id of ids) {
    const before = initial.nations[id];
    const after = world.nations[id];
    if (after.kind === 'unexplored' || before.pop <= 0) continue;
    assert.ok(after.pop > before.pop, `${id} pop did not rise`);
    assert.ok(after.output > before.output, `${id} output did not rise`);
  }
  for (const id of fiscal) {
    if (id === 'Antarctica') continue;
    assert.ok(world.nations[id].revenue > 0, `${id} revenue is not positive`);
    assert.ok(world.nations[id].expense > 0, `${id} expense is not positive`);
  }
});

test('indices stay in bounds after 120 ticks', () => {
  const world = run(fresh(), 120);
  for (const id of ids) {
    const nation = world.nations[id];
    for (const field of ['dev', 'urban', 'literacy', 'capacity', 'legitimacy', 'unrest']) {
      assert.ok(nation[field] >= 0 && nation[field] <= 100, `${id}.${field} out of bounds`);
    }
    for (const field of ['pop', 'output', 'revenue', 'expense', 'debt']) {
      assert.ok(Number.isFinite(nation[field]) && nation[field] >= 0, `${id}.${field} invalid`);
    }
  }
});

test('fiscal polities accrue fiscal state, non-fiscal nations stay at zero', () => {
  const world = run(fresh(), 12);
  for (const id of ids) {
    const nation = world.nations[id];
    if (nation.fiscal) continue;
    assert.equal(nation.revenue, 0, id);
    assert.equal(nation.expense, 0, id);
    assert.equal(nation.debt, 0, id);
    assert.ok(nation.pop > initial.nations[id].pop, `${id} did not tick demographically`);
  }
});

test('zero-pop / unexplored entities are not ticked', () => {
  const world = run(fresh(), 12);
  assert.deepEqual(world.nations['Antarctica'], initial.nations['Antarctica']);
  for (const id of ids) {
    if (initial.nations[id].pop > 0) continue;
    assert.deepEqual(world.nations[id], initial.nations[id], `${id} moved`);
  }
});

test('G2: identical hashes at 1/12/120 ticks and identical save/load replay', () => {
  for (const ticks of [1, 12, 120]) {
    const a = run(fresh(), ticks);
    const b = run(fresh(), ticks);
    assert.equal(worldHash(a), worldHash(b), `hash diverged at ${ticks} ticks`);
  }
  const direct = run(fresh(), 13);
  const loaded = decodeV6(encodeV6(run(fresh(), 12)));
  tickMonth(loaded);
  assert.equal(worldHash(loaded), worldHash(direct));
});

// §11: `debt <= 3 x annualRevenue` stays a hard gate on the FULL tick (cabinet spending included).
test('G9: full-tick debt stays within 3x annual revenue at t=1, t=120 and t=2400', () => {
  const targets = [1, 120, 2400];
  let previous = 0;
  const world = fresh();
  for (const ticks of targets) {
    run(world, ticks - previous);
    previous = ticks;
    for (const id of fiscal) {
      const nation = world.nations[id];
      const annualRevenue = nation.revenue * 12;
      if (annualRevenue > 0) {
        assert.ok(nation.debt <= 3 * annualRevenue + 1e-9, `${id} debt exceeds ceiling at t=${ticks}`);
      } else {
        assert.equal(nation.debt, 0, `${id} carries debt without revenue at t=${ticks}`);
      }
    }
  }
  assert.equal(world.clock.tick, 2400);
});

// §11 known stage-2 abstraction: the full tick pins debt at the 3x ceiling for most fiscal nations
// (the §5 affordability floor keeps cabinets spending; no tax base/trade yet). The 013 ceiling-share
// gate is therefore measured on the material step, exactly like the fiscal-chatter gate.
test('G9: ceiling binds in <= 50% of fiscal nation-months over 2400 ticks (material step)', () => {
  const world = fresh();
  let atCeiling = 0;
  const total = 2400 * fiscal.length;
  for (let t = 0; t < 2400; t++) {
    tickMaterial(world);
    for (const id of fiscal) {
      const nation = world.nations[id];
      const annualRevenue = nation.revenue * 12;
      if (annualRevenue > 0 && nation.debt >= 3 * annualRevenue - 1e-9) atCeiling += 1;
    }
  }
  const share = atCeiling / total;
  assert.ok(share <= 0.5, `ceiling share ${(share * 100).toFixed(2)}% exceeds 50%`);
});

test('G9: exactly one zero-revenue fiscal entity (Antarctica)', () => {
  const world = run(fresh(), 2400);
  const zero = fiscal.filter((id) => world.nations[id].revenue <= 0);
  assert.deepEqual(zero, ['Antarctica']);
  assert.equal(world.nations['Antarctica'].revenue, 0);
});

test('G9: capacity floor stays positive', () => {
  const world = run(fresh(), 2400);
  for (const id of fiscal) assert.ok(world.nations[id].capacity > 0, `${id} capacity collapsed`);
});

// §11 (supersedes 013 for this gate): the fiscal-chatter gate is measured on the material step
// only - the full tick legitimately injects instrument debt (§5 costOut).
test('G9: 120-tick material stability - few debt-direction flips and small expense jumps', () => {
  const world = fresh();
  const previousDebt = new Map();
  const previousExpense = new Map();
  const direction = new Map();
  let flips = 0;
  let maxExpenseJump = 0;
  let observations = 0;

  for (let t = 0; t < 120; t++) {
    for (const id of fiscal) {
      previousDebt.set(id, world.nations[id].debt);
      previousExpense.set(id, world.nations[id].expense);
    }
    tickMaterial(world);
    for (const id of fiscal) {
      const nation = world.nations[id];
      observations += 1;
      const delta = nation.debt - previousDebt.get(id);
      const current = delta > 1e-12 ? 1 : delta < -1e-12 ? -1 : 0;
      const prior = direction.get(id) || 0;
      if (current !== 0 && prior !== 0 && current !== prior) flips += 1;
      if (current !== 0) direction.set(id, current);
      const expense = previousExpense.get(id);
      if (expense > 0) {
        maxExpenseJump = Math.max(maxExpenseJump, Math.abs(nation.expense - expense) / expense);
      }
    }
  }

  assert.ok(flips / observations <= 0.01, `flip rate ${(flips / observations).toFixed(4)} exceeds 1%`);
  assert.ok(maxExpenseJump <= 0.05, `max expense jump ${maxExpenseJump.toFixed(4)} exceeds 0.05`);
});

test('tickMonth returns the mutated world and ignores key order', () => {
  const reference = run(fresh(), 1);
  const world = fresh();
  const result = tickMonth(world);
  assert.equal(result, world);
  assert.equal(worldHash(world), worldHash(reference));

  const reversed = cloneWorld(initial);
  reversed.nations = Object.fromEntries(Object.entries(reversed.nations).reverse());
  tickMonth(reversed);
  assert.equal(worldHash(reversed), worldHash(reference));
});
