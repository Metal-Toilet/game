import test from 'node:test';
import assert from 'node:assert/strict';
import { assertInvariants, createWorld } from '../../src/engine/state.js';
import {
  FLAGS,
  findRelation,
  flagsOf,
  pairOrder,
  setFlags,
  setStance,
  stanceOf,
  trustOf,
} from '../../src/engine/relations.js';
import {
  CASUS_WEIGHTS,
  DIPLO_CD,
  DIPLO_SECONDARY,
  DIPLO_THRESHOLD,
  DIPLO_TOKENS,
  acceptAlliance,
  acceptPeace,
  actionLegal,
  alignDiplomacy,
  blocPreference,
  callUpAllies,
  casusBelliFor,
  casusWeight,
  claimantOf,
  costNormalised,
  declareWar,
  diploBudget,
} from '../../src/engine/diplomacy.js';
import { advanceWar, createWar } from '../../src/engine/war.js';
import { createRng } from '../../src/engine/rng.js';
import { tickMonth } from '../../src/engine/tick.js';
import { buildContext } from '../../src/engine/diplomacy.js';

function fresh() {
  return createWorld({ seed: 1804, year: 1804, month: 2 });
}

test('§6 budget, cooldowns and costs are pinned', () => {
  const world = fresh();
  assert.equal(diploBudget(world.nations['United Kingdom']), 2);
  assert.equal(diploBudget(world.nations.Portugal), 1);
  assert.deepEqual(DIPLO_CD, {
    declare_war: 24,
    propose_alliance: 12,
    sue_for_peace: 6,
    impose_sanction: 6,
    concede_claim: 12,
  });
  assert.ok(Math.abs(costNormalised('declare_war') - 0.04) < 1e-12);
  assert.ok(Math.abs(costNormalised('impose_sanction') - 0.01) < 1e-12);
  assert.equal(DIPLO_THRESHOLD, 0.5);
});

test('§6.4 diplomacy tokens and bloc preference', () => {
  assert.equal(DIPLO_SECONDARY.landed, 'security');
  assert.equal(DIPLO_SECONDARY.capital, 'trade_access');
  assert.deepEqual(DIPLO_TOKENS.declare_war, ['security', 'prestige']);
  assert.equal(alignDiplomacy('landed', 'declare_war'), 0.5);
  assert.equal(alignDiplomacy('military', 'declare_war'), 0.5);
  assert.equal(alignDiplomacy('peasantry', 'sue_for_peace'), 0.5);
  assert.equal(alignDiplomacy('capital', 'impose_sanction'), 0.5);
  assert.equal(alignDiplomacy('clergy', 'declare_war'), 0);
  const world = fresh();
  assert.ok(blocPreference(world.nations.France, 'declare_war') > 0);
  assert.ok(blocPreference(world.nations.France, 'propose_alliance') > 0);
});

test('§7 casus belli kinds and the 0.4 declaration floor', () => {
  const world = fresh();
  const ukFrance = casusBelliFor(world, 'United Kingdom', 'France');
  assert.ok(ukFrance.some((cause) => cause.kind === 'rivalry'));
  assert.ok(ukFrance.some((cause) => cause.kind === 'trade_dispute'));
  assert.ok(casusWeight(ukFrance) >= 0.4);

  const allied = casusBelliFor(world, 'France', 'Spain');
  assert.ok(allied.some((cause) => cause.kind === 'treaty_violation' && cause.from === 'Spain'));
  assert.equal(claimantOf(world, 'Electorate of Hanover', 'Prussia'), 'Electorate of Hanover');
  const claim = casusBelliFor(world, 'Prussia', 'Electorate of Hanover');
  assert.ok(claim.some((cause) => cause.kind === 'claim' && cause.from === 'Electorate of Hanover'));
  assert.equal(CASUS_WEIGHTS.claim, 1.0);
  assert.equal(CASUS_WEIGHTS.rivalry, 0.9);
});

test('§6.1 preconditions: war, alliance, sanction and claim concession', () => {
  const world = fresh();
  assert.equal(actionLegal(world, 'United Kingdom', 'declare_war', 'France', {}), false); // already at war
  assert.equal(actionLegal(world, 'Russian Empire', 'declare_war', 'Ottoman Empire', {}), true);
  assert.equal(actionLegal(world, 'France', 'declare_war', 'Spain', {}), false); // allied
  assert.equal(actionLegal(world, 'France', 'impose_sanction', 'Spain', {}), false); // allied
  assert.equal(actionLegal(world, 'France', 'impose_sanction', 'Habsburg Monarchy', {}), true);
  assert.equal(actionLegal(world, 'Electorate of Hanover', 'concede_claim', 'Prussia', {}), true);

  const ctx = buildContext(world);
  assert.equal(actionLegal(world, 'France', 'propose_alliance', 'Spain', ctx), false); // already allied
  assert.equal(actionLegal(world, 'Portugal', 'propose_alliance', 'France', ctx), false); // stance < 0
});

test('§6.5 alliance and peace acceptance', () => {
  const world = fresh();
  assert.ok(trustOf(world, 'Spain', 'France') >= 55);
  assert.equal(acceptAlliance(world, 'Spain', 'France'), true);
  const relation = findRelation(world, 'Spain', 'France');
  relation[1] = 0;
  relation[2] = 0;
  assert.equal(acceptAlliance(world, 'Spain', 'France'), false);

  const war = world.wars[0];
  assert.equal(acceptPeace(world, war, 'United Kingdom'), false);
  war.exhaustion['United Kingdom'] = 70;
  war.score = -5;
  assert.equal(acceptPeace(world, war, 'United Kingdom'), true);
});

test('§8.4 call-up joins a willing ally and breaks a refusing one', () => {
  const world = fresh();
  const war = world.wars[0];
  const events = [];
  assert.deepEqual(callUpAllies(world, war, events), ['Spain']);
  assert.ok(war.sides.B.includes('Spain'));
  assert.ok(flagsOf(world, 'Spain', 'United Kingdom') & FLAGS.atWar);
  assert.equal(events[0].kind, 'callup');
  assert.equal(assertInvariants(world), true);

  const refusing = fresh();
  const refusedWar = refusing.wars[0];
  findRelation(refusing, 'Spain', 'France')[2] = 20;
  const refused = [];
  assert.deepEqual(callUpAllies(refusing, refusedWar, refused), []);
  assert.ok(!refusedWar.sides.B.includes('Spain'));
  assert.equal(flagsOf(refusing, 'Spain', 'France') & FLAGS.alliance, 0);
  assert.equal(trustOf(refusing, 'Spain', 'France'), 5);
});

test('§8.4 call-up skips an ally already at war with a member of the war', () => {
  const world = fresh();
  const war = world.wars[0];
  assert.deepEqual(callUpAllies(world, war), ['Spain']);
  assert.ok(flagsOf(world, 'Spain', 'United Kingdom') & FLAGS.atWar);

  // Spain (now at war with the UK) is allied to Portugal, which the UK attacks in a second war.
  setStance(world, 'Spain', 'Portugal', 30, 60);
  setFlags(world, 'Spain', 'Portugal', FLAGS.alliance);
  const second = createWar(world, {
    attacker: 'United Kingdom',
    defender: 'Portugal',
    casusBelli: [{ kind: 'rivalry', from: 'United Kingdom', target: 'Portugal' }],
  });

  const joiners = callUpAllies(world, second, []);
  assert.deepEqual(joiners, []);
  assert.ok(!second.sides.B.includes('Spain'));
  assert.equal(assertInvariants(world), true);

  const { ids } = pairOrder();
  for (const entry of world.relations) {
    if (!(entry[3] & FLAGS.atWar)) continue;
    const i = Math.floor(entry[0] / 333);
    const j = entry[0] - i * 333;
    const a = ids[i];
    const b = ids[j];
    const count = world.wars.filter(
      (candidate) =>
        (candidate.sides.A.includes(a) && candidate.sides.B.includes(b)) ||
        (candidate.sides.B.includes(a) && candidate.sides.A.includes(b)),
    ).length;
    assert.equal(count, 1, `atWar pair ${a}/${b} belongs to ${count} wars`);
  }
});

test('§6.1/§7 declaration effects and invariants', () => {
  const world = fresh();
  const events = [];
  const war = declareWar(world, 'Russian Empire', 'Ottoman Empire', events);
  assert.equal(world.wars.length, 2);
  assert.equal(war.id, 'war:2');
  assert.deepEqual(war.sides.A[0], 'Russian Empire');
  assert.ok(casusWeight(war.casusBelli) >= 0.4);
  assert.ok(war.theatres.length === 0);
  assert.ok(flagsOf(world, 'Russian Empire', 'Ottoman Empire') & FLAGS.atWar);
  assert.equal(world.nations['Russian Empire'].warStatus, 'war');
  assert.ok(stanceOf(world, 'Russian Empire', 'Ottoman Empire') <= -30);
  assert.equal(world.records.worldLog[world.records.worldLog.length - 1].kind, 'declaration');
  assert.equal(events[0].kind, 'declaration');
  assert.equal(assertInvariants(world), true);
});

test('G2: diplomacy is deterministic for the same seed', () => {
  const run = () => {
    const world = fresh();
    for (let i = 0; i < 24; i++) tickMonth(world);
    return world;
  };
  const a = run();
  const b = run();
  assert.deepEqual(a.relations, b.relations);
  assert.deepEqual(a.wars, b.wars);
  assert.deepEqual(a.records.worldLog, b.records.worldLog);
});

test('G4: every war in the live ring resolves within 24 months', () => {
  const world = fresh();
  const rng = createRng(world.clock.rngState);
  let guard = 0;
  while (world.wars.length > 0 && guard < 26) {
    for (const war of [...world.wars]) advanceWar(world, war, rng);
    guard += 1;
  }
  assert.equal(world.wars.length, 0);
  assert.ok(guard <= 24);
  const seeded = world.records.worldLog.find((entry) => entry.warId === 'war:1' && entry.kind === 'peace');
  assert.ok(seeded, 'seeded war must log a peace entry');
});
