import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, assertInvariants } from '../../src/engine/state.js';
import {
  CONTRADICTION_EFFECTS,
  CONTRADICTION_IDS,
  CONTRADICTION_REDUCERS,
  CONTRADICTIONS,
  applyAbolition,
  contradictionGate,
  contradictionTarget,
  deriveTier,
  eligibleContradictions,
  initialContradictions,
  polePresent,
  rankContradictions,
} from '../../src/engine/contradictions.js';
import { INTERESTS, powerFor, rulingBlocFor, voteFor } from '../../src/engine/interests.js';
import { round6 } from '../../src/engine/util.js';

const world = createWorld({ seed: 1804, year: 1804, month: 2 });
const ids = Object.keys(world.nations);

test('§4 catalog: 11 contradictions, pinned poles and channels', () => {
  assert.deepEqual(
    CONTRADICTIONS.map((entry) => [entry.id, entry.poles.join(','), entry.channel]),
    [
      ['surplus-tenure', 'landed,peasantry', 'fiscal'],
      ['accumulation-labour', 'capital,labour', 'legislative'],
      ['coercion-freedom', 'planters,coerced', 'legislative'],
      ['extraction-autonomy', 'officials,peasantry', 'colonial'],
      ['fiscal-consent', 'officials,@state', 'fiscal'],
      ['enclosure-mobility', 'landed,pastoralists', 'coercive'],
      ['rights-dependence', '@labour_or_peasantry,@legalOrder', 'legislative'],
      ['world-subordination', 'capital,@world', 'market'],
      ['church-state', 'clergy,officials', 'ecclesiastical'],
      ['centre-periphery', 'officials,landed', 'fiscal'],
      ['national-question', '@nation,@state', 'national'],
    ],
  );
  assert.deepEqual(
    CONTRADICTION_IDS,
    CONTRADICTIONS.map((entry) => entry.id),
  );
});

test('§4 gates: extraction-autonomy, fiscal-consent, centre-periphery', () => {
  assert.equal(contradictionGate('extraction-autonomy', { kind: 'colony' }), true);
  assert.equal(contradictionGate('extraction-autonomy', { kind: 'company' }), true);
  assert.equal(contradictionGate('extraction-autonomy', { kind: 'vassal' }), true);
  assert.equal(contradictionGate('extraction-autonomy', { kind: 'sovereign' }), false);
  assert.equal(contradictionGate('extraction-autonomy', { kind: 'de-facto' }), false);
  assert.equal(contradictionGate('fiscal-consent', { fiscal: true }), true);
  assert.equal(contradictionGate('fiscal-consent', { fiscal: false }), false);
  assert.equal(contradictionGate('centre-periphery', { pop: 5 }), true);
  assert.equal(contradictionGate('centre-periphery', { pop: 4.99 }), false);
  assert.equal(contradictionGate('national-question', { nationalQuestion: true }), true);
  assert.equal(contradictionGate('national-question', { nationalQuestion: false }), false);
  assert.equal(contradictionGate('national-question', {}), false);
  assert.equal(contradictionGate('surplus-tenure', {}), true);

  const extractionKinds = ['colony', 'company', 'client', 'vassal', 'tributary', 'partitioned'];
  for (const id of ids) {
    const nation = world.nations[id];
    const roster = Object.keys(nation.interests);
    const has = Object.hasOwn(nation.contradictions, 'extraction-autonomy');
    if (has) assert.ok(extractionKinds.includes(nation.kind), `${id} extraction-autonomy on ${nation.kind}`);
    if (
      extractionKinds.includes(nation.kind) &&
      roster.includes('officials') &&
      roster.includes('peasantry')
    ) {
      assert.ok(has, `${id} missing extraction-autonomy`);
    }
    if (Object.hasOwn(nation.contradictions, 'fiscal-consent')) assert.ok(nation.fiscal, id);
    if (nation.fiscal && roster.includes('officials')) {
      assert.ok(Object.hasOwn(nation.contradictions, 'fiscal-consent'), id);
    }
    if (Object.hasOwn(nation.contradictions, 'centre-periphery')) assert.ok(nation.pop >= 5, id);
    if (nation.pop >= 5 && roster.includes('officials') && roster.includes('landed')) {
      assert.ok(Object.hasOwn(nation.contradictions, 'centre-periphery'), id);
    }
  }
});

test('§2.6 national-question is excluded from eligibility and the initial roster', () => {
  for (const id of ids) {
    const nation = world.nations[id];
    assert.ok(!eligibleContradictions(nation).includes('national-question'), id);
    assert.ok(!Object.hasOwn(initialContradictions(nation), 'national-question'), id);
  }
  const flagged = structuredClone(world.nations['Qing Empire']);
  flagged.nationalQuestion = true;
  assert.ok(!eligibleContradictions(flagged).includes('national-question'));
  assert.equal(contradictionGate('national-question', flagged), true);
});

test('§4 poles: virtual poles and labour_or_peasantry', () => {
  assert.equal(polePresent('@state', []), true);
  assert.equal(polePresent('@legalOrder', []), true);
  assert.equal(polePresent('@world', []), true);
  assert.equal(polePresent('@labour_or_peasantry', ['labour']), true);
  assert.equal(polePresent('@labour_or_peasantry', ['peasantry']), true);
  assert.equal(polePresent('@labour_or_peasantry', ['landed', 'capital']), false);
  assert.equal(polePresent('landed', ['landed']), true);
  assert.equal(polePresent('landed', ['peasantry']), false);
});

test('G3: 1804 contradiction histogram is exact; Antarctica 0/0', () => {
  const histogram = {};
  let instances = 0;
  for (const id of ids) {
    const size = Object.keys(world.nations[id].contradictions).length;
    histogram[size] = (histogram[size] || 0) + 1;
    instances += size;
  }
  assert.deepEqual(histogram, { 0: 1, 2: 2, 3: 12, 4: 22, 5: 65, 6: 111, 7: 89, 8: 30, 9: 1 });
  assert.equal(instances, 1991);
  assert.equal(Object.keys(world.nations['Antarctica'].contradictions).length, 0);
  assert.equal(Object.keys(world.nations['Antarctica'].interests).length, 0);
});

test('§4 initial state pins: intensity=target, organisation=target*0.5, one principal', () => {
  let antagonistic = 0;
  let atLeast70 = 0;
  for (const id of ids) {
    const nation = world.nations[id];
    const ranked = rankContradictions(nation.contradictions);
    const principals = Object.keys(ranked).filter((key) => ranked[key] === 'principal');
    assert.ok(principals.length <= 1, `${id}: ${principals.length} principals`);
    if (Object.keys(nation.contradictions).length > 0) {
      assert.equal(principals.length, 1, `${id}: no principal`);
    }
    for (const contradictionId of Object.keys(nation.contradictions)) {
      const entry = nation.contradictions[contradictionId];
      const target = contradictionTarget(contradictionId, nation);
      assert.equal(entry.intensity, target, `${id}.${contradictionId}.intensity`);
      assert.equal(entry.organisation, round6(Math.min(100, target * 0.5)), `${id}.${contradictionId}.org`);
      if (entry.intensity >= 70) atLeast70 += 1;
      if (deriveTier(entry.intensity) === 'antagonistic') antagonistic += 1;
    }
    assert.deepEqual(initialContradictions(nation), nation.contradictions, id);
  }
  assert.ok(atLeast70 > 0);
  assert.ok(antagonistic >= 0);
  const initial = initialContradictions(world.nations['Qing Empire']);
  assert.deepEqual(Object.keys(initial).sort(), Object.keys(world.nations['Qing Empire'].contradictions));
});

test('§4 tier boundaries and rank tie-break by catalog order', () => {
  assert.equal(deriveTier(44.999999), 'latent');
  assert.equal(deriveTier(45), 'trenchant');
  assert.equal(deriveTier(69.999999), 'trenchant');
  assert.equal(deriveTier(70), 'antagonistic');
  const tied = {
    'church-state': { intensity: 50, organisation: 20 },
    'surplus-tenure': { intensity: 50, organisation: 20 },
  };
  const ranked = rankContradictions(tied);
  assert.equal(ranked['surplus-tenure'], 'principal');
  assert.equal(ranked['church-state'], 'secondary');
});

test('§4 rulingBloc is the top-3 vote interests at init', () => {
  for (const id of ids) {
    const nation = world.nations[id];
    const expected = rulingBlocFor(nation.interests, nation.regime);
    assert.deepEqual(nation.rulingBloc, expected, id);
    assert.ok(nation.rulingBloc.length <= Math.min(3, Object.keys(nation.interests).length), id);
    const sorted = INTERESTS.filter((interestId) => Object.hasOwn(nation.interests, interestId))
      .map((interestId) => ({
        interestId,
        vote: voteFor(nation.interests[interestId], interestId, nation.regime),
      }))
      .sort((a, b) => b.vote - a.vote);
    if (sorted.length > 0) assert.equal(nation.rulingBloc[0], sorted[0].interestId, id);
  }
});

test('G5 prerequisite: every contradiction has at least one §5 reducer', () => {
  for (const id of CONTRADICTION_IDS) {
    assert.ok(CONTRADICTION_REDUCERS[id].length >= 1, `${id} has no reducer`);
    for (const reducer of CONTRADICTION_REDUCERS[id]) {
      assert.ok(reducer.delta < 0, `${id} ${reducer.instrument}`);
      assert.equal(CONTRADICTION_EFFECTS[reducer.instrument][id], reducer.delta);
    }
  }
  assert.deepEqual(CONTRADICTION_REDUCERS['extraction-autonomy'], [
    { instrument: 'build_canals', delta: -3 },
    { instrument: 'land_reform', delta: -3 },
  ]);
  assert.deepEqual(CONTRADICTION_REDUCERS['enclosure-mobility'], [
    { instrument: 'land_reform', delta: -4 },
    { instrument: 'spend_relief', delta: -4 },
  ]);
  assert.deepEqual(CONTRADICTION_REDUCERS['centre-periphery'], [
    { instrument: 'build_canals', delta: -3 },
    { instrument: 'offices', delta: -4 },
  ]);
  assert.deepEqual(CONTRADICTION_REDUCERS['church-state'], [{ instrument: 'church_subvention', delta: -6 }]);
  assert.deepEqual(CONTRADICTION_REDUCERS['world-subordination'], [
    { instrument: 'build_canals', delta: -2 },
    { instrument: 'tax_cut', delta: -2 },
  ]);
  assert.deepEqual(CONTRADICTION_REDUCERS['national-question'], [
    { instrument: 'representation_expand', delta: -4 },
  ]);
});

test('§4 abolition mutation: coerced folded into peasants, roster/register trimmed, powers recomputed', () => {
  const copy = structuredClone(world);
  const jamaica = copy.nations['Jamaica'];
  const oldCoerced = jamaica.classes.coerced;
  const oldPeasants = jamaica.classes.peasants;
  assert.ok(oldCoerced > 0);
  assert.ok(Object.hasOwn(jamaica.interests, 'planters'));
  assert.ok(Object.hasOwn(jamaica.interests, 'coerced'));
  assert.ok(Object.hasOwn(jamaica.contradictions, 'coercion-freedom'));

  applyAbolition(jamaica);
  assert.equal(jamaica.classes.coerced, 0);
  assert.equal(jamaica.classes.peasants, round6(oldPeasants + oldCoerced));
  assert.equal(Object.hasOwn(jamaica.interests, 'planters'), false);
  assert.equal(Object.hasOwn(jamaica.interests, 'coerced'), false);
  assert.equal(Object.hasOwn(jamaica.contradictions, 'coercion-freedom'), false);
  for (const interestId of Object.keys(jamaica.interests)) {
    assert.equal(
      jamaica.interests[interestId].power,
      powerFor(jamaica, interestId, jamaica.interests[interestId].organisation),
    );
  }
  assert.deepEqual(jamaica.rulingBloc, rulingBlocFor(jamaica.interests, jamaica.regime));
  assert.equal(assertInvariants(copy), true);
});
