import test from 'node:test';
import assert from 'node:assert/strict';
import { assertInvariants, createWorld } from '../../src/engine/state.js';
import { createRng } from '../../src/engine/rng.js';
import { FLAGS, findRelation, flagsOf, pairOrder } from '../../src/engine/relations.js';
import {
  HOME_BONUS_THRESHOLD,
  THEATRE_KINDS,
  WAR_CAP_MONTHS,
  advanceWar,
  applyPeaceTerms,
  armisticeDue,
  buildSides,
  canFight,
  createWar,
  deriveTheatres,
  navySide,
  resolveWarMonth,
  sideStrength,
  strength,
  termLegal,
  termsAllowed,
} from '../../src/engine/war.js';
import { tickMonth } from '../../src/engine/tick.js';

function fresh() {
  return createWorld({ seed: 1804, year: 1804, month: 2 });
}

function runToPeace(world, seed = 1804) {
  const rng = createRng(seed);
  const months = [];
  let guard = 0;
  while (world.wars.length > 0 && guard < 60) {
    const war = world.wars[0];
    months.push(advanceWar(world, war, rng));
    guard += 1;
  }
  return { months, rng };
}

test('§8.3 strength and §5 navy anchors', () => {
  const world = fresh();
  assert.ok(Math.abs(strength(world.nations['United Kingdom']) - 20.326625) < 1e-6);
  assert.ok(Math.abs(strength(world.nations.France) - 15.694058) < 1e-6);
  assert.equal(navySide(world, ['United Kingdom']), 67.370128);
  assert.equal(navySide(world, ['France']), 51.39596);
  assert.ok(sideStrength(world, ['United Kingdom']) > sideStrength(world, ['France']));
  assert.equal(canFight(world.nations.Antarctica), false);
  assert.equal(canFight(world.nations['France']), true);
});

test('§8.2 seeded UK–France war derives one naval home theatre plus a naval expedition', () => {
  const world = fresh();
  const war = world.wars[0];
  assert.deepEqual(war.theatres, []);
  const theatres = deriveTheatres(world, war);

  assert.equal(theatres.length, 2);
  assert.equal(theatres.length <= 3, true);
  assert.deepEqual(
    theatres.map((entry) => [entry.id, entry.kind, entry.home, entry.region, entry.weight]),
    [
      ['theatre:1', 'naval', true, 'europe', 1.5],
      ['theatre:2', 'naval', false, 'latin-america', 0.5],
    ],
  );
  for (const entry of theatres) {
    assert.ok(THEATRE_KINDS.includes(entry.kind));
    assert.ok(entry.control === 0 && Number.isFinite(entry.distance) && entry.distance >= 0);
  }
  const regions = theatres.map((entry) => entry.region);
  assert.equal(new Set(regions).size, regions.length, 'theatre regions must be distinct');
  assert.equal(theatres.filter((entry) => entry.home).length, 1);
  assert.equal(theatres[0].region, 'europe');

  // Idempotent: a second derivation does not add theatres.
  const again = deriveTheatres(world, war);
  assert.equal(again.length, 2);
});

test('§8.3 monthly resolution is deterministic and draws one RNG value per live theatre', () => {
  const replay = () => {
    const world = fresh();
    const war = world.wars[0];
    const rng = createRng(world.clock.rngState);
    const states = [];
    for (let month = 0; month < 12; month++) {
      const result = resolveWarMonth(world, war, rng);
      states.push({
        score: result.score,
        exhaustion: { ...war.exhaustion },
        control: war.theatres.map((entry) => entry.control),
      });
    }
    return states;
  };
  assert.deepEqual(replay(), replay());

  const world = fresh();
  const war = world.wars[0];
  deriveTheatres(world, war);
  const base = createRng(1804);
  let draws = 0;
  const counted = {
    nextFloat() {
      draws += 1;
      return base.nextFloat();
    },
  };
  resolveWarMonth(world, war, counted);
  assert.equal(draws, war.theatres.length);
});

test('§8.3 score, control and exhaustion stay bounded with no NaN', () => {
  const world = fresh();
  const war = world.wars[0];
  const rng = createRng(1804);
  let months = 0;
  while (world.wars.length > 0 && months < 40) {
    const result = resolveWarMonth(world, war, rng);
    months += 1;
    assert.ok(Number.isFinite(result.score), 'score is NaN');
    assert.ok(result.score >= -100 && result.score <= 100, `score ${result.score}`);
    for (const entry of war.theatres) {
      assert.ok(Number.isFinite(entry.control), 'control is NaN');
      assert.ok(entry.control >= -100 && entry.control <= 100, `control ${entry.control}`);
    }
    for (const value of Object.values(war.exhaustion)) {
      assert.ok(Number.isFinite(value), 'exhaustion is NaN');
      assert.ok(value >= 0 && value <= 100, `exhaustion ${value}`);
    }
    if (armisticeDue(war)) break;
  }
  assert.ok(months <= WAR_CAP_MONTHS, `war ran ${months} months`);
});

test('G4: seeded war terminates by 24 months, terms apply once, log chain is complete', () => {
  const world = fresh();
  const uk = world.nations['United Kingdom'];
  const france = world.nations.France;
  const legitimacyBefore = { uk: uk.legitimacy, france: france.legitimacy };
  const recognitionBefore = { france: france.recognition };
  const warId = world.wars[0].id;

  const { months } = runToPeace(world);
  assert.equal(world.wars.length, 0);
  assert.ok(months.length <= WAR_CAP_MONTHS + 1, `ran ${months.length} months`);
  const final = months[months.length - 1];

  assert.ok(final.concluded, 'war ended without terms result');
  assert.equal(final.concluded.winner, 'United Kingdom');
  assert.equal(final.concluded.loser, 'France');
  assert.deepEqual(final.concluded.terms, ['recognition']);
  assert.equal(france.recognition, 'limited');
  assert.ok(france.recognition !== recognitionBefore.france);
  assert.equal(uk.legitimacy, legitimacyBefore.uk + 5);
  assert.equal(france.legitimacy, legitimacyBefore.france - 5);
  assert.equal(uk.warStatus, 'peace');
  assert.equal(france.warStatus, 'peace');

  const relation = findRelation(world, 'United Kingdom', 'France');
  assert.ok(relation, 'the war pair must stay stored after peace');
  assert.equal(relation[3] & FLAGS.atWar, 0);
  assert.ok(relation[1] <= -10);
  assert.equal(relation[2], 20);

  const kinds = world.records.worldLog.filter((entry) => entry.warId === warId).map((entry) => entry.kind);
  assert.equal(kinds[0], 'declaration');
  assert.ok(kinds.filter((kind) => kind === 'battle').length >= 1);
  assert.equal(kinds[kinds.length - 1], 'peace');
  assert.equal(assertInvariants(world), true);
});

test('§8.5 term selection, territorial rejection and idempotence', () => {
  const world = fresh();
  const war = world.wars[0];

  assert.deepEqual(termsAllowed(world, war, 'United Kingdom', 'France', 0), []);
  assert.deepEqual(termsAllowed(world, war, 'United Kingdom', 'France', 1), ['recognition']);
  assert.deepEqual(termsAllowed(world, war, 'United Kingdom', 'France', 2), ['recognition', 'tribute']);
  assert.equal(termLegal(world, war, 'United Kingdom', 'France', 'client'), true);
  world.nations.France.clientOf = 'Spain';
  assert.equal(termLegal(world, war, 'United Kingdom', 'France', 'client'), false);
  world.nations.France.clientOf = null;

  assert.throws(() => applyPeaceTerms(world, war, 'United Kingdom', 'France', ['territory']), /territorial/);
  assert.ok(!war.termsApplied);

  const legitimacy = world.nations['United Kingdom'].legitimacy;
  const applied = applyPeaceTerms(world, war, 'United Kingdom', 'France', ['recognition', 'tribute']);
  assert.deepEqual(applied, ['recognition', 'tribute']);
  const debt = world.nations.France.debt;
  assert.ok(debt >= 0.5 * world.nations.France.output);
  assert.equal(world.nations['United Kingdom'].legitimacy, legitimacy + 5);
  assert.deepEqual(applyPeaceTerms(world, war, 'United Kingdom', 'France', ['recognition']), []);
  assert.equal(world.nations['United Kingdom'].legitimacy, legitimacy + 5);
});

test('§8.5 indemnity saturates the loser at 3x annual revenue after a tick', () => {
  const world = fresh();
  tickMonth(world);
  const war = world.wars[0];
  const loser = world.nations.France;
  const winner = world.nations['United Kingdom'];
  const winnerLegitimacy = winner.legitimacy;
  applyPeaceTerms(world, war, 'United Kingdom', 'France', ['indemnity']);
  assert.ok(
    Math.abs(loser.debt - 3 * loser.revenue * 12) < 1e-9,
    `${loser.debt} vs ${3 * loser.revenue * 12}`,
  );
  assert.equal(winner.legitimacy, winnerLegitimacy + 10);
});

test('§8.2 declaration sides include client/domain dependents and flag every cross pair', () => {
  const world = fresh();
  const sides = buildSides(world, 'Russian Empire', 'Ottoman Empire');
  assert.equal(sides.A.length, 5);
  assert.equal(sides.B.length, 10);
  assert.ok(sides.A.includes('Russian Transcaucasia'));
  assert.ok(sides.B.includes('Ottoman Egypt'));
  assert.ok(!sides.A.includes('Ottoman Empire') && !sides.B.includes('Russian Empire'));

  const war = createWar(world, {
    attacker: 'Russian Empire',
    defender: 'Ottoman Empire',
    casusBelli: [{ kind: 'rivalry', from: 'Russian Empire', target: 'Ottoman Empire' }],
  });
  assert.equal(war.id, 'war:2');
  assert.deepEqual(war.sides, sides);
  assert.deepEqual(war.exhaustion, Object.fromEntries([...sides.A, ...sides.B].map((id) => [id, 0])));
  for (const a of sides.A) {
    for (const b of sides.B) {
      assert.ok(flagsOf(world, a, b) & FLAGS.atWar, `${a}/${b}`);
      assert.equal(world.nations[a].warStatus, 'war');
    }
  }
  assert.equal(assertInvariants(world), true);
});

test('§8.2 sides drop a dependent already at war with the opposite side', () => {
  const world = fresh();
  // A prior war between two dependents flags the pair atWar before the parents fight.
  createWar(world, {
    attacker: 'Regency of Tunis',
    defender: 'Martinique',
    casusBelli: [{ kind: 'colonial_rivalry', from: 'Regency of Tunis', target: 'Martinique' }],
  });

  const sides = buildSides(world, 'Ottoman Empire', 'France');
  assert.ok(sides.A.includes('Ottoman Empire'));
  assert.ok(sides.B.includes('France'));
  assert.ok(!sides.A.includes('Regency of Tunis'), 'conflicting A dependent must be dropped');
  assert.ok(sides.B.includes('Martinique'), 'the explicit belligerent side keeps its dependent');

  const war = createWar(world, {
    attacker: 'Ottoman Empire',
    defender: 'France',
    casusBelli: [{ kind: 'rivalry', from: 'Ottoman Empire', target: 'France' }],
  });
  assert.deepEqual(war.sides, sides);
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

test('§8.5 white peace sets the non-aggression intent and records 24 months', () => {
  const world = fresh();
  tickMonth(world);
  const war = world.wars[0];
  war.score = 5; // below the 10 threshold: draw
  war.months = WAR_CAP_MONTHS;
  const rng = createRng(1804);
  const result = advanceWar(world, war, rng);
  assert.ok(result.concluded, 'the armistice must conclude the war');
  assert.equal(result.concluded.winner, null);
  assert.equal(result.concluded.loser, null);
  assert.deepEqual(result.concluded.terms, []);
  const log = world.records.worldLog[world.records.worldLog.length - 1];
  assert.equal(log.kind, 'peace');
  assert.equal(log.winner, null);
  assert.equal(log.nonAggressionMonths, 24);
  const relation = findRelation(world, 'United Kingdom', 'France');
  assert.ok(relation[3] & FLAGS.nonAggression);
  assert.equal(HOME_BONUS_THRESHOLD, 60);
});
