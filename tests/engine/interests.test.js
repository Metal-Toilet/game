import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, initialNation } from '../../src/engine/state.js';
import {
  ACCESS,
  DEMAND_PRIMARY,
  DEMAND_SECONDARY,
  DEMAND_TOKENS,
  INTERESTS,
  LEGAL,
  annualRevenueOf,
  debtRatioOf,
  demandTargetFor,
  driftInterests,
  exists,
  legalOf,
  loyaltyTarget,
  organisationFor,
  powerFor,
  rosterFor,
  shareOf,
  stanceOf,
  voteFor,
} from '../../src/engine/interests.js';
import { round6 } from '../../src/engine/util.js';
import { seedIdeas } from '../../src/engine/ideas.js';
import { entryOf } from './helpers.js';

const world = createWorld({ seed: 1804, year: 1804, month: 2 });

function n(id) {
  return world.nations[id];
}
function round4(value) {
  return Math.round(value * 1e4) / 1e4;
}
function round2(value) {
  return Math.round(value * 1e2) / 1e2;
}
function vote(nation, id) {
  return voteFor(nation.interests[id], id, nation.regime);
}

test('interest catalog, class anchors and demand vocabulary are exact', () => {
  assert.deepEqual(INTERESTS, [
    'landed',
    'planters',
    'peasantry',
    'artisans',
    'labour',
    'capital',
    'officials',
    'clergy',
    'military',
    'pastoralists',
    'coerced',
  ]);
  assert.equal(DEMAND_TOKENS.length, 21);
  assert.deepEqual(Object.keys(DEMAND_PRIMARY), INTERESTS);
  assert.deepEqual(Object.keys(DEMAND_SECONDARY), INTERESTS);
  assert.equal(shareOf('planters', { classes: { landowners: 5 } }), 2);
  assert.equal(shareOf('clergy', { classes: {} }), 1.5);
  assert.equal(shareOf('military', { classes: {} }), 1.5);
});

test('§3.1 existence predicates read shares as percentages and abs as millions', () => {
  const base = n('Qing Empire');
  assert.equal(
    exists('planters', { ...base, archetype: 'agrarian', classes: { ...base.classes, coerced: 8 } }),
    true,
  );
  assert.equal(
    exists('planters', { ...base, archetype: 'agrarian', classes: { ...base.classes, coerced: 7.99 } }),
    false,
  );
  const tiny = { ...base, pop: 0.1, classes: { ...base.classes, landowners: 1.5 } };
  assert.equal(exists('landed', tiny), false, 'abs(landed) 0.0015 < 0.005');
  const small = { ...base, pop: 1, classes: { ...base.classes, landowners: 1.5 } };
  assert.equal(exists('landed', small), true, 'abs(landed) 0.015 >= 0.005');
  assert.equal(exists('pastoralists', { ...base, classes: { ...base.classes, pastoral: 8 } }), true);
  assert.equal(
    exists('pastoralists', { ...base, pop: 1, classes: { ...base.classes, pastoral: 6 } }),
    false,
    'abs(pastoral) 0.06 < 0.5',
  );
  assert.equal(exists('clergy', { ...base, legitimacy: 35 }), true);
  assert.equal(exists('clergy', { ...base, legitimacy: 34.99 }), false);
  assert.equal(exists('officials', { ...base, capacity: 20 }), true);
  assert.equal(exists('military', { ...base, capacity: 19.99 }), false);
});

test('§3.1 Hawaii roster has no artisans (pinned for §4 fulfil.artisans ?? 0)', () => {
  const hawaii = n('Kingdom of Hawaiʻi');
  assert.equal(hawaii.pop, 0.15);
  assert.equal(exists('artisans', hawaii), false);
  assert.equal(Object.hasOwn(hawaii.interests, 'artisans'), false);
  assert.deepEqual(rosterFor(hawaii).sort(), Object.keys(hawaii.interests).sort());
});

test('§3.2/§3.4 G4 anchors: Qing power ordinals and vote ratio', () => {
  const qing = n('Qing Empire');
  assert.equal(round4(qing.interests.landed.power), 0.8435);
  assert.equal(round4(qing.interests.peasantry.power), 0.4342);
  assert.ok(qing.interests.landed.power > qing.interests.peasantry.power);

  const ratio = vote(qing, 'landed') / vote(qing, 'peasantry');
  assert.ok(ratio >= 3, `Qing landed/peasantry vote ratio ${ratio}`);
  assert.equal(round2(ratio), 6.61);

  const totalPower = Object.values(qing.interests).reduce((sum, entry) => sum + entry.power, 0);
  const share = (qing.interests.peasantry.power / totalPower) * 100;
  assert.ok(share < 20, `Qing peasantry share ${share}`);
  assert.equal(round2(share), 15.98);
});

test('§3.2/§3.4 G4 anchors: UK votes and Jamaica coerced power', () => {
  const uk = n('United Kingdom');
  assert.equal(round4(vote(uk, 'landed')), 0.1874);
  assert.equal(round4(vote(uk, 'labour')), 0.0953);
  assert.ok(vote(uk, 'landed') > vote(uk, 'labour'));

  const jamaica = n('Jamaica');
  assert.equal(round4(jamaica.interests.coerced.power), 0.0112);
  assert.ok(jamaica.interests.coerced.power > 0);
});

test('§3.3 organisation: mult/mod table applied literally', () => {
  const qing = n('Qing Empire');
  assert.equal(organisationFor('landed', qing, 'absolutist'), 13.3);
  assert.equal(qing.interests.landed.organisation, 13.3);
  for (const id of Object.keys(qing.interests)) {
    assert.equal(qing.interests[id].organisation, organisationFor(id, qing, qing.regime), id);
    assert.equal(qing.interests[id].power, powerFor(qing, id, qing.interests[id].organisation), id);
  }
});

test('§3.2 access/legal tables are bounded and match pinned cells', () => {
  assert.equal(ACCESS.absolutist.landed, 0.8);
  assert.equal(ACCESS.plantation.planters, 0.8);
  assert.equal(ACCESS.communal.coerced, 0);
  assert.equal(LEGAL.communal.peasantry, 0.4);
  assert.equal(LEGAL.theocratic.clergy, 1);
  assert.equal(LEGAL.communal.coerced, 0.1);
  assert.equal(legalOf('absolutist', 'landed'), 1);
  for (const regime of Object.keys(ACCESS)) {
    for (const id of INTERESTS) {
      assert.ok(ACCESS[regime][id] >= 0 && ACCESS[regime][id] <= 1, `${regime}.${id}`);
      assert.ok(LEGAL[regime][id] >= 0 && LEGAL[regime][id] <= 1, `${regime}.${id}`);
    }
  }
});

test('§3.5 annualRevenue takes the max of both terms and the floor', () => {
  assert.equal(annualRevenueOf({ revenue: 0, output: 10, capacity: 50, debt: 0 }), 0.4);
  assert.equal(annualRevenueOf({ revenue: 1, output: 10, capacity: 50, debt: 0 }), 12);
  assert.equal(annualRevenueOf({ revenue: 0, output: 0, capacity: 0, debt: 0 }), 1e-9);
  assert.equal(debtRatioOf({ revenue: 0, output: 10, capacity: 50, debt: 0.4 }), 1);
});

test('§3.5 initial demandFulfil targets and loyalty at 1804', () => {
  const qing = n('Qing Empire');
  assert.equal(qing.interests.landed.demandFulfil, 1, 'revenue 0 at 1804');
  assert.equal(qing.interests.officials.demandFulfil, 0.55);
  assert.equal(qing.interests.peasantry.demandFulfil, round6(1 - qing.unrest / 100));
  assert.equal(qing.interests.military.demandFulfil, round6(qing.coercion / 100));
  assert.equal(qing.interests.landed.loyalty, 80.2);
  for (const id of Object.keys(qing.interests)) {
    assert.equal(
      qing.interests[id].loyalty,
      round6(loyaltyTarget(qing.interests[id].demandFulfil, qing.legitimacy)),
      id,
    );
    assert.equal(qing.interests[id].demandFulfil, round6(demandTargetFor(id, qing)), id);
  }
});

test('§3.5 drift moves demandFulfil by /24 and loyalty by /18', () => {
  const nation = structuredClone(n('Qing Empire'));
  const target = demandTargetFor('peasantry', nation);
  nation.interests.peasantry.demandFulfil = 0;
  nation.interests.peasantry.loyalty = 50;
  driftInterests(nation);
  assert.equal(nation.interests.peasantry.demandFulfil, round6(target / 24));
  const expectedLoyalty = round6(
    50 + (loyaltyTarget(nation.interests.peasantry.demandFulfil, nation.legitimacy) - 50) / 18,
  );
  assert.equal(nation.interests.peasantry.loyalty, expectedLoyalty);
});

test('§3.5 demandTargetFor applies and clamps the idea delta', () => {
  const nation = structuredClone(n('Qing Empire'));
  const base = demandTargetFor('landed', nation);
  assert.equal(base, 1, 'revenue 0 at 1804');
  assert.equal(demandTargetFor('landed', nation, -0.5), 0.5);
  assert.equal(demandTargetFor('landed', nation, 0.5), 1, 'clamped above');
  assert.equal(demandTargetFor('coerced', nation, -5), 0, 'clamped below');
  assert.ok(
    Math.abs(demandTargetFor('peasantry', nation, -0.05) - (round6(1 - nation.unrest / 100) - 0.05)) < 1e-12,
  );
});

test('§3.5 driftInterests folds the callback delta into the target', () => {
  const nation = structuredClone(n('Qing Empire'));
  const base = demandTargetFor('peasantry', nation);
  const delta = -0.05;
  nation.interests.peasantry.demandFulfil = 0;
  nation.interests.peasantry.loyalty = 50;
  driftInterests(nation, (id) => (id === 'peasantry' ? delta : 0));
  const target = Math.max(0, Math.min(1, base + delta));
  assert.equal(nation.interests.peasantry.demandFulfil, round6(target / 24));
  const expectedLoyalty = round6(
    50 + (loyaltyTarget(nation.interests.peasantry.demandFulfil, nation.legitimacy) - 50) / 18,
  );
  assert.equal(nation.interests.peasantry.loyalty, expectedLoyalty);
});

test('§3.5 voteFor reads stored access when present', () => {
  const entry = { power: 2, access: 1, legal: 0, organisation: 0, loyalty: 80, demandFulfil: 0.5 };
  assert.equal(voteFor(entry, 'landed', 'absolutism'), 2, 'stored access 1 -> 0.25+0.75');
  const accessForRegime = ACCESS.absolutist.landed;
  const fallback = { ...entry, access: undefined };
  assert.equal(voteFor(fallback, 'landed', 'absolutist'), 2 * (0.25 + 0.75 * accessForRegime));
  assert.ok(voteFor(fallback, 'landed', 'absolutist') !== 2, 'regime access differs from stored');
});

test('§3.5 stance bands are exact at the boundaries', () => {
  assert.equal(stanceOf(60), 'loyal');
  assert.equal(stanceOf(59.99), 'acquiescent');
  assert.equal(stanceOf(45), 'acquiescent');
  assert.equal(stanceOf(44.99), 'petitioning');
  assert.equal(stanceOf(30), 'petitioning');
  assert.equal(stanceOf(29.99), 'obstructive');
  assert.equal(stanceOf(15), 'obstructive');
  assert.equal(stanceOf(14.99), 'hostile');
});

test('roster powers are positive and initialNation stays pure', () => {
  for (const id of ['Qing Empire', 'United Kingdom', 'Jamaica', 'Kingdom of Hawaiʻi']) {
    const nation = n(id);
    for (const interestId of Object.keys(nation.interests)) {
      assert.ok(nation.interests[interestId].power > 0, `${id}.${interestId}`);
    }
  }
  const again = initialNation('Qing Empire', entryOf('Qing Empire'), 1804);
  seedIdeas({ nations: { 'Qing Empire': again } });
  assert.deepEqual(again, n('Qing Empire'));
});
