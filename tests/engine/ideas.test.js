import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, assertInvariants } from '../../src/engine/state.js';
import { colonialExportShare } from '../../src/engine/trade.js';
import { round6 } from '../../src/engine/util.js';
import {
  ABOLITION_BIAS,
  DEMAND_DELTA,
  IDEA_BIAS_CAP,
  IDEA_IDS,
  IDEA_RATE,
  IDEA_REPRODUCTION,
  IDEOLOGY_WEIGHT,
  INSTRUMENT_AFFINITY,
  NQ_WEIGHT,
  PRESENCE_FLOOR,
  PRESTIGE_SPREAD,
  PRESTIGE_TOP,
  ROUTE_WEIGHT,
  SOCIAL_ADOPT,
  STATE_ADOPT,
  SUPPRESSION_BONUS,
  SUPPRESSION_DECAY,
  SUPPRESSION_HIDE,
  SUSCEPTIBILITY,
  WAR_SPREAD,
  ideaBiasFor,
  ideaCondition,
  ideaDemandDelta,
  ideaDominant,
  ideaRaw,
  ideaShare,
  ideaSocial,
  ideaSuppression,
  nationalQuestionGate,
  nationalQuestionTarget,
  runIdeas,
  seedIdeas,
  seedPresence,
  suppressionFor,
} from '../../src/engine/ideas.js';

const world = createWorld({ seed: 1804, year: 1804, month: 2 });
const ids = Object.keys(world.nations);

function entry(access, power, loyalty) {
  return {
    power,
    access,
    legal: 0.5,
    organisation: 50,
    loyalty,
    demandFulfil: 0.5,
    ideas: {},
  };
}

function fixture(overrides = {}) {
  return {
    kind: 'sovereign',
    regime: 'constitutional',
    ideology: 'constitutionalism',
    coercion: 20,
    literacy: 60,
    capacity: 60,
    dev: 60,
    urban: 20,
    unrest: 20,
    classes: {
      landowners: 10,
      peasants: 40,
      artisans: 5,
      workers: 10,
      merchants: 5,
      bureaucrats: 2,
      coerced: 0,
      pastoral: 3,
    },
    contradictions: {},
    interests: { landed: entry(0.5, 1, 80), peasantry: entry(0.2, 1, 40) },
    rulingBloc: ['landed'],
    ...overrides,
  };
}

test('§2 constants and tables are pinned', () => {
  assert.deepEqual(IDEA_IDS, ['nationalism', 'liberalism', 'labour_organisation', 'reaction']);
  assert.equal(PRESENCE_FLOOR, 10);
  assert.equal(SOCIAL_ADOPT, 40);
  assert.equal(STATE_ADOPT, 50);
  assert.equal(IDEA_RATE, 1.0);
  assert.equal(IDEA_REPRODUCTION, 0.5);
  assert.deepEqual(ROUTE_WEIGHT, { trade: 0.35, war: 0.25, print: 0.2, prestige: 0.2 });
  assert.equal(WAR_SPREAD, 0.5);
  assert.equal(PRESTIGE_TOP, 5);
  assert.equal(PRESTIGE_SPREAD, 0.5);
  assert.equal(SUPPRESSION_HIDE, 0.5);
  assert.equal(SUPPRESSION_DECAY, 0.5);
  assert.deepEqual(SUPPRESSION_BONUS, {
    absolutist: 0.2,
    theocratic: 0.25,
    colonial: 0.15,
    plantation: 0.1,
    communal: 0.0,
    constitutional: -0.1,
    none: 0.0,
  });
  assert.deepEqual(IDEOLOGY_WEIGHT.constitutionalism, {
    nationalism: 1.0,
    liberalism: 1.5,
    labour_organisation: 1.0,
    reaction: 0.5,
  });
  assert.deepEqual(IDEOLOGY_WEIGHT.customary, {
    nationalism: 1.0,
    liberalism: 0.5,
    labour_organisation: 0.5,
    reaction: 1.5,
  });
  assert.deepEqual(SUSCEPTIBILITY.nationalism, {
    landed: 0.3,
    planters: 0.2,
    peasantry: 1.0,
    artisans: 0.8,
    labour: 0.5,
    capital: 0.4,
    officials: 0.5,
    clergy: 0.2,
    military: 0.6,
    pastoralists: 0.4,
    coerced: 0.2,
  });
  assert.deepEqual(SUSCEPTIBILITY.liberalism.coerced, 0.0);
  assert.deepEqual(SUSCEPTIBILITY.labour_organisation.capital, 0.0);
  assert.deepEqual(DEMAND_DELTA.reaction, {
    landed: 0.08,
    planters: 0.06,
    peasantry: 0.03,
    artisans: -0.02,
    labour: -0.06,
    capital: -0.03,
    officials: 0.04,
    clergy: 0.1,
    military: 0.05,
    pastoralists: 0.02,
    coerced: -0.04,
  });
  assert.deepEqual(INSTRUMENT_AFFINITY.representation_expand, {
    liberalism: 0.5,
    nationalism: 0.2,
    labour_organisation: 0.2,
  });
  assert.equal(INSTRUMENT_AFFINITY.abolition_act, undefined, 'no unconditional abolition row');
  assert.equal(IDEA_BIAS_CAP, 1.5);
  assert.deepEqual(ABOLITION_BIAS, { liberalism: 0.5, labour_organisation: 0.25, floor: 40 });
  assert.deepEqual(NQ_WEIGHT, { gap: 0.6, extraction: 0.2, capacity: 0.2 });
});

test('§2.1 condition formulas are exact', () => {
  const nation = fixture({
    contradictions: {
      'extraction-autonomy': { intensity: 50, organisation: 25 },
      'centre-periphery': { intensity: 40, organisation: 20 },
      'fiscal-consent': { intensity: 30, organisation: 15 },
      'accumulation-labour': { intensity: 20, organisation: 10 },
    },
  });
  assert.equal(round6(ideaCondition(nation, 'nationalism')), 0.425);
  assert.equal(round6(ideaCondition(nation, 'liberalism')), 0.525);
  assert.equal(round6(ideaCondition(nation, 'labour_organisation')), 0.26);
  assert.equal(round6(ideaCondition(nation, 'reaction')), 0.24);
  const dependent = fixture({ kind: 'colony', contradictions: nation.contradictions });
  assert.equal(round6(ideaCondition(dependent, 'nationalism')), 0.53);
});

test('§2.2 seed has no floor but floors positive carriers at 10', () => {
  const nation = fixture({
    contradictions: { 'extraction-autonomy': { intensity: 50, organisation: 25 } },
  });
  assert.equal(seedPresence(nation, 'nationalism', 'peasantry'), 34.5);
  assert.equal(seedPresence(nation, 'nationalism', 'landed'), 10.35);
  assert.equal(seedPresence(nation, 'labour_organisation', 'landed'), 0, 'zero susceptibility');
  const weak = fixture({ literacy: 0, unrest: 0 });
  assert.equal(seedPresence(weak, 'nationalism', 'landed'), 10, 'floored carrier');
});

test('§2.2 1804 seed: every idea has a carrier in all 332 populated nations', () => {
  for (const idea of IDEA_IDS) {
    let carriers = 0;
    for (const id of ids) {
      const nation = world.nations[id];
      if (nation.kind === 'unexplored' || !(nation.pop > 0)) continue;
      let any = false;
      for (const interestId of Object.keys(nation.interests)) {
        const presence = nation.interests[interestId].ideas[idea];
        if (presence === undefined) continue;
        any = true;
        assert.ok(presence >= 10 && presence <= 100, `${id}.${interestId}.${idea}`);
        assert.equal(round6(presence), presence, `${id}.${interestId}.${idea}`);
      }
      if (any) carriers += 1;
    }
    assert.equal(carriers, 332, idea);
  }
  assert.deepEqual(world.nations['Antarctica'].interests, {});
});

test('§2.3 suppression is clamped and reaction is exempt', () => {
  const absolutist = fixture({ regime: 'absolutist', coercion: 80 });
  assert.equal(round6(ideaSuppression(absolutist)), 0.6);
  assert.equal(suppressionFor(absolutist, 'reaction'), 0);
  assert.equal(round6(suppressionFor(absolutist, 'liberalism')), 0.6);
  const constitutional = fixture({ regime: 'constitutional', coercion: 20 });
  assert.equal(ideaSuppression(constitutional), 0);
  const none = fixture({ regime: 'none', coercion: 0 });
  assert.equal(ideaSuppression(none), 0);
});

test('§2.3 social prevalence weights effective presence by interest share', () => {
  const nation = fixture();
  nation.interests.landed.ideas = { nationalism: 100 };
  nation.interests.peasantry.ideas = { nationalism: 50 };
  assert.equal(ideaSocial(world, nation, 'nationalism'), 60);
  assert.equal(ideaSocial(world, nation, 'liberalism'), 0);

  const suppressed = fixture({ regime: 'absolutist', coercion: 80 });
  suppressed.interests.landed.ideas = { nationalism: 100, reaction: 100 };
  suppressed.interests.peasantry.ideas = { nationalism: 50, reaction: 50 };
  assert.equal(round6(ideaSocial(world, suppressed, 'nationalism')), 42);
  assert.equal(ideaSocial(world, suppressed, 'reaction'), 60, 'reaction unhidden');
});

test('§2.3 raw conviction uses stored access and consent', () => {
  const nation = fixture();
  nation.interests.landed.ideas = { nationalism: 100 };
  assert.equal(ideaRaw(world, nation, 'nationalism'), 100);

  const two = fixture();
  two.rulingBloc = ['landed', 'peasantry'];
  two.interests.landed = entry(1, 2, 80);
  two.interests.landed.ideas = { nationalism: 100 };
  two.interests.peasantry = entry(0, 1, 50);
  two.interests.peasantry.ideas = { nationalism: 50 };
  const landedWeight = 2 * (0.25 + 0.75 * 1) * (1 - 0.5 * 0.2);
  const peasantWeight = 1 * (0.25 + 0.75 * 0) * ((50 - 30) / 50) * (1 - 0.5 * 0.2);
  assert.equal(
    round6(ideaRaw(world, two, 'nationalism')),
    round6((landedWeight * 100 + peasantWeight * 50) / (landedWeight + peasantWeight)),
  );

  const changed = structuredClone(two);
  changed.interests.landed.access = 0;
  assert.notEqual(ideaRaw(world, changed, 'nationalism'), ideaRaw(world, two, 'nationalism'));
});

test('§2.3 consent is 0 at loyalty 30 and falls with coercion', () => {
  const nation = fixture();
  nation.interests.landed.ideas = { nationalism: 100 };
  const zero = structuredClone(nation);
  zero.interests.landed.loyalty = 30;
  assert.equal(ideaRaw(world, zero, 'nationalism'), 0);
  assert.equal(ideaShare(world, zero, 'nationalism'), 0);

  const normal = structuredClone(nation);
  const coerced = structuredClone(nation);
  coerced.coercion = 100;
  normal.interests.landed.ideas = { nationalism: 100, reaction: 100 };
  coerced.interests.landed.ideas = { nationalism: 100, reaction: 100 };
  assert.ok(ideaRaw(world, coerced, 'nationalism') < ideaRaw(world, normal, 'nationalism'));
});

test('§2.3 B-prime shares: weights, dominance, tie order, adoption at 50', () => {
  const nation = fixture();
  const all = { nationalism: 100, liberalism: 100, labour_organisation: 100, reaction: 100 };
  nation.interests.landed.ideas = { ...all };
  nation.interests.peasantry.ideas = { ...all };
  assert.equal(ideaShare(world, nation, 'nationalism'), 25);
  assert.equal(ideaShare(world, nation, 'liberalism'), 37.5);
  assert.equal(ideaShare(world, nation, 'labour_organisation'), 25);
  assert.equal(ideaShare(world, nation, 'reaction'), 12.5);
  assert.equal(ideaDominant(world, nation), 'liberalism');
  const sum = IDEA_IDS.reduce((total, idea) => total + ideaShare(world, nation, idea), 0);
  assert.ok(Math.abs(sum - 100) <= 1e-4);

  const tied = fixture({ ideology: 'none' });
  tied.interests.landed.ideas = { nationalism: 100, reaction: 100 };
  assert.equal(ideaShare(world, tied, 'nationalism'), 50);
  assert.equal(ideaShare(world, tied, 'reaction'), 50);
  assert.equal(ideaDominant(world, tied), 'nationalism', 'ties by IDEA_IDS order');
  assert.ok(ideaShare(world, tied, ideaDominant(world, tied)) >= STATE_ADOPT);
});

test('§2.5 instrument bias: affinity, cap and conditional abolition', () => {
  const nation = fixture();
  const all = { nationalism: 100, liberalism: 100, labour_organisation: 100, reaction: 100 };
  nation.interests.landed.ideas = { ...all };
  nation.interests.peasantry.ideas = { ...all };
  const bias = ideaBiasFor(world, nation);
  assert.equal(bias.representation_expand, 1.2875);
  assert.equal(bias.church_subvention, 1.0625);
  assert.equal(bias.abolition_act, 1, 'no unconditional abolition affinity');
  assert.equal(Object.keys(bias).length, Object.keys(INSTRUMENT_AFFINITY).length + 1);
  for (const value of Object.values(bias)) assert.ok(value >= 1 && value <= IDEA_BIAS_CAP);

  const reactionary = fixture();
  reactionary.interests.landed.ideas = { reaction: 100 };
  const capped = ideaBiasFor(world, reactionary);
  assert.equal(capped.church_subvention, 1.5, 'cap 1.5');
  assert.equal(capped.army_expand, 1.3);

  const abolition = fixture({
    contradictions: { 'coercion-freedom': { intensity: 40, organisation: 20 } },
  });
  abolition.interests.landed.ideas = { ...all };
  abolition.interests.peasantry.ideas = { ...all };
  assert.equal(ideaBiasFor(world, abolition).abolition_act, 1.25);
  const below = structuredClone(abolition);
  below.contradictions['coercion-freedom'].intensity = 39.99;
  assert.equal(ideaBiasFor(world, below).abolition_act, 1);
});

test('§2.5 demand delta is the presence-weighted table sum', () => {
  const nation = fixture();
  const all = { nationalism: 100, liberalism: 100, labour_organisation: 100, reaction: 100 };
  nation.interests.landed.ideas = { ...all };
  nation.interests.peasantry.ideas = { ...all };
  assert.equal(ideaDemandDelta(world, nation, 'landed'), -0.07);
  assert.equal(ideaDemandDelta(world, nation, 'peasantry'), 0.19);

  const suppressed = fixture({ regime: 'absolutist', coercion: 80 });
  suppressed.interests.landed.ideas = { ...all };
  suppressed.interests.peasantry.ideas = { ...all };
  const hidden = 0.7;
  assert.equal(
    round6(ideaDemandDelta(world, suppressed, 'landed')),
    round6(-0.05 * hidden + -0.05 * hidden + -0.05 * hidden + 0.08),
  );
  const empty = fixture();
  assert.equal(ideaDemandDelta(world, empty, 'landed'), 0);
});

test('§2.6 national-question gate: dependent or centre-periphery >= 50', () => {
  assert.equal(nationalQuestionGate(fixture()), false);
  assert.equal(nationalQuestionGate(fixture({ kind: 'colony' })), true);
  assert.equal(nationalQuestionGate(fixture({ kind: 'partitioned' })), true);
  assert.equal(
    nationalQuestionGate(fixture({ contradictions: { 'centre-periphery': { intensity: 50 } } })),
    true,
  );
  assert.equal(
    nationalQuestionGate(fixture({ contradictions: { 'centre-periphery': { intensity: 49.999999 } } })),
    false,
  );
});

test('§2.6 national-question input is exact, with the partitioned exception', () => {
  const uk = world.nations['United Kingdom'];
  const social = ideaSocial(world, uk, 'nationalism');
  const state = ideaShare(world, uk, 'nationalism');
  const exportShare = colonialExportShare(world, uk.id);
  const gap = Math.max(0, social - state);
  const expected = round6(
    100 *
      Math.min(
        1,
        Math.max(0, (0.6 * gap) / 100 + 0.2 * Math.min(1, 2 * exportShare) + 0.2 * (1 - uk.capacity / 100)),
      ),
  );
  assert.equal(nationalQuestionTarget(world, uk), expected);
  assert.equal(expected, 13.447125);

  const partitioned = world.nations['Durrani Afghanistan'];
  const partitionedSocial = ideaSocial(world, partitioned, 'nationalism');
  const partitionedExport = colonialExportShare(world, partitioned.id);
  const partitionedExpected = round6(
    100 *
      Math.min(
        1,
        Math.max(
          0,
          (0.6 * partitionedSocial) / 100 +
            0.2 * Math.min(1, 2 * partitionedExport) +
            0.2 * (1 - partitioned.capacity / 100),
        ),
      ),
  );
  assert.equal(nationalQuestionTarget(world, partitioned), partitionedExpected);
});

test('§2.6 no national question at 1804; created by runIdeas only past the gates', () => {
  for (const id of ids) {
    assert.equal(world.nations[id].nationalQuestion, false, id);
    assert.ok(!Object.hasOwn(world.nations[id].contradictions, 'national-question'), id);
  }

  const copy = structuredClone(world);
  const target = copy.nations['Awadh'];
  for (const interestId of Object.keys(target.interests)) {
    target.interests[interestId].ideas.nationalism = 100;
  }
  assert.ok(ideaSocial(copy, target, 'nationalism') >= SOCIAL_ADOPT);
  assert.equal(nationalQuestionGate(target), true);
  const kind = target.kind;
  const clientOf = target.clientOf;
  const events = [];
  runIdeas(copy, events);
  assert.equal(target.nationalQuestion, true);
  const created = target.contradictions['national-question'];
  assert.equal(created.intensity, target.nationalQuestionInput);
  assert.equal(created.organisation, round6(0.5 * target.nationalQuestionInput));
  assert.deepEqual(Object.keys(target.contradictions), [...Object.keys(target.contradictions)].sort());
  assert.equal(target.kind, kind);
  assert.equal(target.clientOf, clientOf);
  assert.ok(events.some((event) => event.kind === 'national_question' && event.nation === 'Awadh'));

  const gated = structuredClone(world);
  const sovereign = gated.nations['France'];
  for (const interestId of Object.keys(sovereign.interests)) {
    sovereign.interests[interestId].ideas.nationalism = 100;
  }
  sovereign.contradictions = {};
  runIdeas(gated, []);
  assert.equal(sovereign.nationalQuestion, false, 'structural gate still required');
  assert.ok(!Object.hasOwn(sovereign.contradictions, 'national-question'));
});

test('§2.4 one quiet update follows the pinned growth/reproduction/decay equation', () => {
  const solo = structuredClone(world);
  const nation = solo.nations['France'];
  solo.nations = { France: nation };
  solo.player = 'France';
  solo.trade.routes = [];
  solo.wars = [];
  nation.literacy = 0;
  nation.dev = 0;
  const before = nation.interests.landed.ideas.nationalism;
  const condition = ideaCondition(nation, 'nationalism');
  const susceptibility = SUSCEPTIBILITY.nationalism.landed;
  const weight = IDEOLOGY_WEIGHT[nation.ideology].nationalism;
  const supp = suppressionFor(nation, 'nationalism');
  const target = Math.min(100, condition * 100 * susceptibility * weight);
  let expected = before;
  expected += 0;
  expected += ((IDEA_REPRODUCTION * Math.max(0, target - before)) / 100) * (1 - supp);
  expected -= (SUPPRESSION_DECAY * supp * Math.max(0, before - PRESENCE_FLOOR)) / 100;
  expected = expected > 0 ? round6(Math.min(100, Math.max(PRESENCE_FLOOR, expected))) : 0;
  runIdeas(solo, []);
  assert.equal(nation.interests.landed.ideas.nationalism, expected);
  assert.equal(
    nation.nationalQuestionInput,
    nationalQuestionTarget(
      {
        nations: { France: nation },
        trade: { prices: world.trade.prices, routes: [] },
      },
      nation,
    ),
  );
});

test('G2/G1: runIdeas is deterministic and keeps every record valid', () => {
  const a = structuredClone(world);
  const b = structuredClone(world);
  for (let tick = 0; tick < 12; tick += 1) {
    runIdeas(a, []);
    runIdeas(b, []);
  }
  assert.deepEqual(a.nations, b.nations);
  assert.equal(assertInvariants(a), true);
  for (const id of Object.keys(a.nations)) {
    const nation = a.nations[id];
    for (const interestId of Object.keys(nation.interests)) {
      const ideas = nation.interests[interestId].ideas;
      assert.deepEqual(Object.keys(ideas), [...Object.keys(ideas)].sort(), `${id}.${interestId}`);
      for (const [ideaId, presence] of Object.entries(ideas)) {
        assert.ok(IDEA_IDS.includes(ideaId), `${id}.${interestId}.${ideaId}`);
        assert.ok(presence >= 10 && presence <= 100, `${id}.${interestId}.${ideaId}`);
      }
    }
  }
});

test('G10: the first ideas step fires no false idea_shift', () => {
  const copy = structuredClone(world);
  const events = [];
  runIdeas(copy, events);
  assert.equal(events.filter((event) => event.kind === 'idea_shift').length, 0);
});
