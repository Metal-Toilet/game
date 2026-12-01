import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../../src/engine/state.js';
import {
  BLOCKADE_MAX_STRENGTH,
  BLOCKADE_MIN_ADVANTAGE,
  BLOCKADE_MIN_NAVY,
  blockadeFlowFactor,
  blockadeLegitimacyDelta,
  blockadeRevenueCut,
  computeBlockadeStrengths,
  seedBlockadeStrengths,
  warBlockade,
} from '../../src/engine/blockade.js';
import { seedBlockadeStrengths as seedFromTrade } from '../../src/engine/trade.js';
import {
  FLAGS,
  findRelation,
  setNonAggression,
  expireNonAggression,
  setFlags,
} from '../../src/engine/relations.js';
import { concludeWar } from '../../src/engine/war.js';

function fresh() {
  return createWorld({ seed: 1804, year: 1804, month: 2 });
}

test('G7: blockade strength is bounded; the seeded UK–France war gives France 0.285385', () => {
  const world = fresh();
  const strengths = seedBlockadeStrengths(world);
  assert.ok(strengths.size > 0, 'the seeded war must blockade somebody');
  for (const [id, strength] of strengths) {
    assert.ok(strength > 0 && strength <= BLOCKADE_MAX_STRENGTH, `${id} strength ${strength}`);
    assert.ok(world.nations[id].navy > 0, `${id} is landlocked but blockaded`);
  }
  assert.ok(Math.abs(strengths.get('France') - 0.285385) < 1e-6);
  assert.equal(strengths.has('United Kingdom'), false, 'the blockading side is never blockaded');

  const info = warBlockade(world, world.wars[0]);
  assert.ok(Math.abs(info.advantage - 15.974168) < 1e-6);
  assert.ok(info.strength > 0 && info.strength <= BLOCKADE_MAX_STRENGTH);
  assert.equal(info.blockader, 'United Kingdom');
  assert.equal(info.blockaded, 'France');
  assert.equal(info.blockadedIds.includes('France'), true);
  assert.equal(BLOCKADE_MIN_NAVY, 20);
  assert.equal(BLOCKADE_MIN_ADVANTAGE, 15);
});

test('G7: seedBlockadeStrengths is the single implementation both modules share', () => {
  const world = fresh();
  const canonical = computeBlockadeStrengths(world);
  const traded = seedFromTrade(world);
  assert.deepEqual([...traded.entries()], [...canonical.entries()]);
  assert.deepEqual([...seedBlockadeStrengths(world).entries()], [...canonical.entries()]);
});

test('G7: landlocked nations never blockade', () => {
  const world = fresh();
  for (const id of Object.keys(world.nations)) {
    if (world.nations[id].navy > 0) continue;
    assert.equal(seedBlockadeStrengths(world).has(id), false, `${id} has no navy`);
  }
  const landlocked = fresh();
  for (const id of Object.keys(landlocked.nations)) landlocked.nations[id].navy = 0;
  assert.equal(computeBlockadeStrengths(landlocked).size, 0);
  assert.equal(warBlockade(landlocked, landlocked.wars[0]), null);
});

test('G7: peace removes the blockade and leaves zero effect', () => {
  const world = fresh();
  assert.ok(computeBlockadeStrengths(world).get('France') > 0);
  const war = world.wars[0];
  const result = concludeWar(world, war, []);
  assert.equal(result.winner, null);
  assert.equal(result.loser, null);
  assert.deepEqual(result.terms, []);
  assert.equal(computeBlockadeStrengths(world).size, 0, 'no war means no blockade');
  assert.equal(world.wars.length, 0);

  assert.equal(blockadeFlowFactor(0), 1);
  assert.equal(blockadeRevenueCut(0, 100), 0);
  assert.ok(Math.abs(blockadeLegitimacyDelta(0)) === 0);

  const relation = findRelation(world, 'United Kingdom', 'France');
  assert.ok(relation[3] & FLAGS.nonAggression);
  assert.equal(world.nonAggression.length, 1);
  assert.deepEqual(world.nonAggression[0][1], { year: 1806, month: 2 });
});

test('G7: revenue and legitimacy deltas stay bounded by the strength', () => {
  const revenue = 100;
  for (let step = 0; step <= 80; step++) {
    const strength = step / 100;
    const cut = blockadeRevenueCut(strength, revenue);
    assert.ok(cut >= 0);
    assert.ok(cut <= 0.5 * strength * revenue + 1e-12);
    const delta = blockadeLegitimacyDelta(strength);
    assert.ok(delta <= 0 && delta >= -4);
    assert.ok(Math.abs(delta + 5 * strength) < 1e-12);
    const factor = blockadeFlowFactor(strength);
    assert.ok(factor >= 1 - 0.7 * BLOCKADE_MAX_STRENGTH - 1e-12 && factor <= 1);
  }
});

test('G12: non-aggression expires on the first tick past the stored month (inclusive boundary)', () => {
  const world = fresh();
  const relation = findRelation(world, 'United Kingdom', 'France');
  relation[3] |= FLAGS.nonAggression;
  world.nonAggression = [];
  setNonAggression(world, relation[0], { year: 1806, month: 2 });
  world.clock.year = 1806;
  world.clock.month = 2;
  expireNonAggression(world);
  assert.equal(world.nonAggression.length, 1, 'the boundary month is still non-aggressive');
  assert.ok(findRelation(world, 'United Kingdom', 'France')[3] & FLAGS.nonAggression);

  world.clock.month = 3;
  expireNonAggression(world);
  assert.equal(world.nonAggression.length, 0);
  const cleared = findRelation(world, 'United Kingdom', 'France');
  assert.equal(cleared ? cleared[3] & FLAGS.nonAggression : 0, 0);
  assert.deepEqual(setNonAggression(world, relation[0], { year: 1807, month: 0 }), [
    relation[0],
    { year: 1807, month: 0 },
  ]);
  setFlags(world, 'United Kingdom', 'France', FLAGS.nonAggression);
});
