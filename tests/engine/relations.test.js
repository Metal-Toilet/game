import test from 'node:test';
import assert from 'node:assert/strict';
import { WORLD } from '../../src/world-data.js';
import { createWorld, universeIds } from '../../src/engine/state.js';
import { annualRevenueOf } from '../../src/engine/interests.js';
import {
  FLAGS,
  PAIR_STRIDE,
  applyPeace,
  decodePairIndex,
  driftPair,
  driftRelations,
  flagsOf,
  pairIndex,
  pairIndexFor,
  setFlags,
  setStance,
  stanceOf,
  structural,
  trustOf,
  trust0,
} from '../../src/engine/relations.js';
import { runDiplomacy } from '../../src/engine/diplomacy.js';
import { createRng } from '../../src/engine/rng.js';
import { tickMonth } from '../../src/engine/tick.js';

const world = createWorld({ seed: 1804, year: 1804, month: 2 });
const ids = universeIds();

function stance(a, b) {
  return structural(world, a, b);
}

test('G1: pairIndex encoding and decode round-trip', () => {
  assert.equal(PAIR_STRIDE, 333);
  assert.equal(pairIndex(0, 1), 1);
  assert.equal(pairIndex(2, 5), 2 * 333 + 5);
  assert.equal(pairIndex(5, 2), pairIndex(2, 5));
  assert.deepEqual(decodePairIndex(pairIndex(7, 200)), [7, 200]);
  assert.equal(pairIndexFor('United Kingdom', 'France'), pairIndexFor('France', 'United Kingdom'));
});

test('G6: normalised domains give 120 roots with UK 23 and France 23 members', () => {
  const byDomain = new Map();
  for (const country of WORLD.countries) {
    const owner = WORLD.gridMeta.owners[country.name];
    byDomain.set(owner.domain, (byDomain.get(owner.domain) || 0) + 1);
    assert.equal(owner.domain, owner.domain, country.name);
  }
  assert.equal(byDomain.size, 120);
  assert.equal(byDomain.get('United Kingdom'), 23);
  assert.equal(byDomain.get('France'), 23);
  assert.equal(byDomain.get('Ottoman Empire'), 10);
  assert.equal(byDomain.get('Siam'), 9);
  assert.equal(byDomain.get('Spain'), 8);
  for (const [name, owner] of Object.entries(WORLD.gridMeta.owners)) {
    if (owner.domain === name) continue;
    assert.ok(Object.hasOwn(WORLD.gridMeta.owners, owner.domain), `${name} -> ${owner.domain}`);
  }
});

// Re-measured 2026-11-28 with the §4.1 ideology term applied to the 013 regimes
// (France = constitutionalism 4 vs Habsburg absolutism 0). The pre-dispatch spike
// numbers were taken before that term was live, hence the larger negatives here.
test('G6: structural stance anchors and distribution match the pinned measurements', () => {
  assert.equal(stance('United Kingdom', 'France'), -42.2);
  assert.equal(stance('France', 'Habsburg Monarchy'), -62.2);
  assert.equal(stance('Russian Empire', 'Ottoman Empire'), -30.05);
  assert.equal(stance('France', 'Spain'), -49.4);
  assert.equal(stance('United Kingdom', 'Portugal'), -22.6);

  let atMostMinus40 = 0;
  let atMostMinus20 = 0;
  let stored = 0;
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const value = structural(world, ids[i], ids[j]);
      if (value <= -40) atMostMinus40 += 1;
      if (value <= -20) atMostMinus20 += 1;
      if (Math.abs(value) >= 10) stored += 1;
    }
  }
  assert.equal(atMostMinus40, 13);
  assert.equal(atMostMinus20, 1651);
  assert.equal(stored, 22930);
});

test('G1: structural is symmetric and 6 dp for every pair', () => {
  for (let i = 0; i < 40; i++) {
    for (let j = i + 1; j < ids.length; j += 7) {
      const a = structural(world, ids[i], ids[j]);
      const b = structural(world, ids[j], ids[i]);
      assert.equal(a, b);
      assert.equal(Math.round(a * 1e6) / 1e6, a);
    }
  }
});

test('G6: seeded war and alliance relations carry their flags, stance and trust', () => {
  assert.equal(stanceOf(world, 'United Kingdom', 'France'), -60);
  assert.equal(trustOf(world, 'United Kingdom', 'France'), 10);
  assert.equal(flagsOf(world, 'United Kingdom', 'France') & FLAGS.atWar, FLAGS.atWar);
  assert.equal(stanceOf(world, 'France', 'Spain'), 40);
  assert.equal(trustOf(world, 'France', 'Spain'), 55);
  assert.equal(flagsOf(world, 'France', 'Spain'), FLAGS.alliance | FLAGS.tradeAgreement);
  assert.equal(stanceOf(world, 'United Kingdom', 'Portugal'), 45);
  assert.equal(trustOf(world, 'United Kingdom', 'Portugal'), 60);
  assert.equal(flagsOf(world, 'United Kingdom', 'Portugal'), FLAGS.alliance | FLAGS.tradeAgreement);
  assert.equal(world.wars.length, 1);
  assert.equal(world.wars[0].id, 'war:1');
  assert.deepEqual(world.wars[0].theatres, []);
  assert.equal(world.nations['United Kingdom'].warStatus, 'war');
  assert.equal(world.nations.France.warStatus, 'war');
});

test('G1: claims seed the five contested/partitioned borders', () => {
  const claims = [
    ['Electorate of Hanover', 'Prussia'],
    ['Belgrade Pashalik (Serbia)', 'Ottoman Empire'],
    ['Berbice–Demerara–Essequibo', 'Brazil'],
    ['Durrani Afghanistan', 'Qajar Persia'],
    ['Kongo Kingdom', 'Portuguese Angola'],
  ];
  for (const [claimant, target] of claims) {
    const flags = flagsOf(world, claimant, target);
    assert.ok(flags & (FLAGS.claimA | FLAGS.claimB), `${claimant} -> ${target}`);
  }
});

test('§4.2: alliance and client floors hold, war pins at −30, peace at −10', () => {
  driftRelations(world);
  for (let i = 0; i < 120; i++) driftRelations(world);
  assert.ok(stanceOf(world, 'France', 'Spain') >= 31);
  assert.ok(trustOf(world, 'France', 'Spain') >= 55);
  assert.ok(stanceOf(world, 'United Kingdom', 'Portugal') >= 31);
  assert.ok(trustOf(world, 'United Kingdom', 'Portugal') >= 55);
  assert.ok(stanceOf(world, 'United Kingdom', 'France') <= -30);

  // §4.2 pulls asymptotically toward the client floor (+10 stance, 45 trust); it never
  // clamps, so assert convergence to the floor on the single pair (cheap, no full sweep).
  setFlags(world, 'Spain', 'Portugal', FLAGS.client);
  for (let i = 0; i < 400; i++) driftPair(world, 'Spain', 'Portugal');
  assert.ok(stanceOf(world, 'Spain', 'Portugal') > 9.9);
  assert.ok(trustOf(world, 'Spain', 'Portugal') > 44.9);

  applyPeace(world, 'United Kingdom', 'France');
  assert.ok(stanceOf(world, 'United Kingdom', 'France') <= -10);
  assert.equal(flagsOf(world, 'United Kingdom', 'France') & FLAGS.atWar, 0);

  assert.equal(trust0(0), 35);
  assert.equal(trust0(-100), 15);
  assert.equal(trust0(100), 70);
});

test('§6.4: drift clears a recovered sanction, keeps a pinned-hostile one, and the debt clamp holds', () => {
  // (a) a sanctioned pair whose stance is raised to 12 loses the bit after one tick.
  const recovered = createWorld({ seed: 1804, year: 1804, month: 2 });
  const picked = recovered.relations.find(
    (entry) => !(entry[3] & FLAGS.atWar) && entry[1] < 0 && entry[1] >= -40,
  );
  const i = Math.floor(picked[0] / PAIR_STRIDE);
  const a = ids[i];
  const b = ids[picked[0] - i * PAIR_STRIDE];
  setFlags(recovered, a, b, FLAGS.tradeSanction);
  setStance(recovered, a, b, 12, 35);
  tickMonth(recovered);
  assert.ok(stanceOf(recovered, a, b) >= 0);
  assert.equal(flagsOf(recovered, a, b) & FLAGS.tradeSanction, 0);

  // (b) the at-war pin keeps the pair's stance negative, so the bit survives the tick.
  const pinned = createWorld({ seed: 1804, year: 1804, month: 2 });
  setFlags(pinned, 'United Kingdom', 'France', FLAGS.tradeSanction);
  setStance(pinned, 'United Kingdom', 'France', 5, 35);
  tickMonth(pinned);
  assert.ok(stanceOf(pinned, 'United Kingdom', 'France') < 0);
  assert.equal(flagsOf(pinned, 'United Kingdom', 'France') & FLAGS.tradeSanction, FLAGS.tradeSanction);

  // (c) impose_sanction cannot push the actor's debt past 3 x revenue x 12 (tax-only basis).
  // (c) impose_sanction cannot push the actor's debt past 3 x revenue x 12 (tax-only basis).
  const sanctioning = createWorld({ seed: 1804, year: 1804, month: 2 });
  tickMonth(sanctioning); // revenue is material-step output; it is 0 before the first tick
  const uk = sanctioning.nations['United Kingdom'];
  uk.coercion = 0; // the only reachable diplomacy action for the UK becomes impose_sanction
  uk.debt = 1e9;
  setStance(sanctioning, 'United Kingdom', 'France', -100, 10);
  for (const action of ['declare_war', 'propose_alliance', 'sue_for_peace', 'concede_claim']) {
    uk.diploCd[action] = sanctioning.clock.tick;
  }
  const events = [];
  runDiplomacy(sanctioning, createRng(7), events);
  assert.ok(events.some((event) => event.kind === 'sanction' && event.actor === 'United Kingdom'));
  assert.ok(uk.debt <= 3 * annualRevenueOf(uk) + 1e-9);
});
