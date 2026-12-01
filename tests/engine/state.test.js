import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createWorld,
  initialNation,
  assertInvariants,
  CLASS_KEYS,
  universeIds,
  INTEREST_KEYS,
} from '../../src/engine/state.js';
import { INTERESTS } from '../../src/engine/interests.js';
import { IDEA_IDS, seedIdeas } from '../../src/engine/ideas.js';
import { REGIMES } from '../../src/engine/politics.js';
import { round6 } from '../../src/engine/util.js';
import { CURATED_ANCHORS, PRIOR_ONLY_ANCHORS, entryOf } from './helpers.js';

const world = createWorld({ seed: 1804, year: 1804, month: 2 });
const ids = Object.keys(world.nations);

test('G1: 333 entities with exact ids, 204 fiscal / 129 non-fiscal', () => {
  assert.equal(ids.length, 333);
  assert.deepEqual(ids, universeIds());
  assert.deepEqual(ids, [...ids].sort());
  const fiscal = ids.filter((id) => world.nations[id].fiscal);
  assert.equal(fiscal.length, 204);
  assert.equal(ids.length - fiscal.length, 129);
  assert.equal(world.version, 7);
  assert.equal(world.engine, 5);
  assert.equal(world.player, 'United Kingdom');
  assert.deepEqual(world.records, {
    bulletins: [],
    history: [],
    outcomes: [],
    worldLog: world.records.worldLog,
    instrumentCounts: {},
  });
  assert.deepEqual(world.clock, { year: 1804, month: 2, tick: 0, seed: 1804, rngState: 1804 });
});

test('provenance counts are 24 curated / 309 prior / 0 assumption', () => {
  assert.deepEqual(world.meta.provenanceCounts, { curated: 24, prior: 309, assumption: 0 });
  for (const id of CURATED_ANCHORS) {
    assert.equal(world.nations[id].provenance, 'curated', id);
    assert.equal(world.nations[id].confidence, 0.7, id);
  }
  for (const id of PRIOR_ONLY_ANCHORS) {
    assert.equal(world.nations[id].provenance, 'prior', id);
    assert.equal(world.nations[id].confidence, 0.4, id);
  }
});

test('class shares sum to 100 for all 333 entities and are retained', () => {
  for (const id of ids) {
    const classes = world.nations[id].classes;
    const sum = CLASS_KEYS.reduce((total, key) => total + classes[key], 0);
    assert.ok(Math.abs(sum - 100) <= 0.5, `${id} sums to ${sum}`);
    for (const key of CLASS_KEYS) assert.equal(round6(classes[key]), classes[key], `${id}.${key}`);
  }
});

test('G1: v4 nation fields, enums and 6 dp on every entity', () => {
  for (const id of ids) {
    const nation = world.nations[id];
    assert.ok(REGIMES.includes(nation.regime), `${id}: regime ${nation.regime}`);
    assert.ok(
      ['absolutism', 'constitutionalism', 'mercantilism', 'theocratic', 'customary'].includes(
        nation.ideology,
      ),
      id,
    );
    assert.equal(nation.shortfallMonths, 0, id);
    assert.equal(round6(nation.coercion), nation.coercion, id);
    assert.ok(nation.coercion >= 0 && nation.coercion <= 100, id);
    for (const interestId of Object.keys(nation.interests)) {
      const entry = nation.interests[interestId];
      assert.deepEqual(Object.keys(entry), [...INTEREST_KEYS, 'ideas'], `${id}.${interestId}`);
      for (const key of INTEREST_KEYS)
        assert.equal(round6(entry[key]), entry[key], `${id}.${interestId}.${key}`);
      assert.ok(entry.access >= 0 && entry.access <= 1, `${id}.${interestId}.access`);
      const ideaKeys = Object.keys(entry.ideas);
      assert.deepEqual(ideaKeys, [...ideaKeys].sort(), `${id}.${interestId}.ideas sorted`);
      for (const ideaId of ideaKeys) {
        assert.ok(IDEA_IDS.includes(ideaId), `${id}.${interestId}: unknown idea ${ideaId}`);
        const presence = entry.ideas[ideaId];
        assert.equal(round6(presence), presence, `${id}.${interestId}.ideas.${ideaId}`);
        assert.ok(presence >= 10 && presence <= 100, `${id}.${interestId}.ideas.${ideaId}`);
      }
    }
    assert.equal(typeof nation.nationalQuestion, 'boolean', id);
    assert.equal(nation.nationalQuestion, false, id);
    for (const contradictionId of Object.keys(nation.contradictions)) {
      const entry = nation.contradictions[contradictionId];
      assert.deepEqual(Object.keys(entry), ['intensity', 'organisation'], `${id}.${contradictionId}`);
      for (const key of ['intensity', 'organisation']) {
        assert.equal(round6(entry[key]), entry[key], `${id}.${contradictionId}.${key}`);
      }
    }
    assert.ok(nation.rulingBloc.length <= 3, id);
    for (const interestId of nation.rulingBloc) {
      assert.ok(Object.hasOwn(nation.interests, interestId), `${id}: rulingBloc ${interestId}`);
    }
  }
});

test('G3: 1804 roster histogram is exact', () => {
  const histogram = {};
  for (const id of ids) {
    const size = Object.keys(world.nations[id].interests).length;
    histogram[size] = (histogram[size] || 0) + 1;
  }
  assert.deepEqual(histogram, { 0: 1, 4: 2, 5: 12, 6: 26, 7: 80, 8: 191, 9: 20, 10: 1 });
  for (const id of ids) {
    const nation = world.nations[id];
    for (const interestId of Object.keys(nation.interests)) {
      assert.ok(INTERESTS.includes(interestId), `${id}: unknown interest ${interestId}`);
    }
  }
});

test('assertInvariants accepts a fresh world and rejects tampered state', () => {
  assert.equal(assertInvariants(world), true);

  const negative = structuredClone(world);
  negative.nations['France'].debt = -1;
  assert.throws(() => assertInvariants(negative), /debt is negative/);

  const outOfBounds = structuredClone(world);
  outOfBounds.nations['France'].dev = 101;
  assert.throws(() => assertInvariants(outOfBounds), /dev is out of bounds/);

  const missing = structuredClone(world);
  delete missing.nations['France'];
  assert.throws(() => assertInvariants(missing), /expected 333 entities, found 332/);
});

test('G1: roster invariants - subset of catalog, poles inside roster, power>0', () => {
  const unknownInterest = structuredClone(world);
  unknownInterest.nations['France'].interests.yeomen = {
    power: 1,
    access: 0,
    organisation: 0,
    loyalty: 0,
    demandFulfil: 0,
  };
  assert.throws(() => assertInvariants(unknownInterest), /unknown interest yeomen/);

  const droppedPole = structuredClone(world);
  delete droppedPole.nations['France'].interests.landed;
  assert.throws(() => assertInvariants(droppedPole), /pole landed is outside the roster|total power/);

  const zeroPower = structuredClone(world);
  for (const interestId of Object.keys(zeroPower.nations['France'].interests)) {
    zeroPower.nations['France'].interests[interestId].power = 0;
  }
  assert.throws(() => assertInvariants(zeroPower), /total power/);

  const strayRoster = structuredClone(world);
  strayRoster.nations['Antarctica'].interests.landed = {
    power: 1,
    access: 0,
    legal: 0,
    organisation: 0,
    loyalty: 0,
    demandFulfil: 0,
    ideas: {},
  };
  assert.throws(() => assertInvariants(strayRoster), /roster emptiness/);
});

test('G1: Antarctica is unexplored with pop/output/revenue/expense/debt all 0', () => {
  const antarctica = world.nations['Antarctica'];
  assert.equal(antarctica.kind, 'unexplored');
  assert.equal(antarctica.pop, 0);
  assert.equal(antarctica.output, 0);
  assert.equal(antarctica.revenue, 0);
  assert.equal(antarctica.expense, 0);
  assert.equal(antarctica.debt, 0);
  assert.equal(antarctica.regime, 'none');
  assert.equal(antarctica.classes.peasants, 67);
  assert.deepEqual(antarctica.interests, {});
  assert.deepEqual(antarctica.contradictions, {});
  assert.deepEqual(antarctica.rulingBloc, []);
  assert.equal(
    CLASS_KEYS.reduce((total, key) => total + antarctica.classes[key], 0),
    100,
  );
});

test('initial debt is 1.0x initial annual revenue for every fiscal entity', () => {
  for (const id of ids) {
    const nation = world.nations[id];
    if (!nation.fiscal) {
      assert.equal(nation.debt, 0, id);
      continue;
    }
    const expected = round6(nation.output * 0.08 * (nation.capacity / 100));
    assert.equal(nation.debt, expected, id);
  }
});

test('initialNation is pure and reproducible', () => {
  const again = initialNation('Brazil', entryOf('Brazil'), 1804);
  seedIdeas({ nations: { Brazil: again } });
  assert.deepEqual(again, world.nations['Brazil']);
  assert.equal(again.alive, true);
  assert.equal(again.revenue, 0);
  assert.equal(again.expense, 0);
});
