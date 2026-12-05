import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, assertInvariants } from '../../src/engine/state.js';
import { tickMonth } from '../../src/engine/tick.js';
import {
  BULLETIN_DEADLINES,
  BULLETIN_KINDS,
  DIGEST_CAP,
  HISTORY_CAP,
  MONTH_INSERTS,
  OUTCOME_CAP,
  PENDING_CAP,
  SURFACE_CAP,
  addMonths,
  appendHistory,
  chooseEviction,
  expirePending,
  generateCandidates,
  insertPending,
  instrumentsFor,
  recordMonth,
  stakesFor,
  severityOf,
  surfaceCandidates,
  trimOutcomes,
} from '../../src/engine/bulletins.js';
import {
  CONTRADICTION_IDS,
  TIER_RANK,
  deriveTier,
  principalContradiction,
} from '../../src/engine/contradictions.js';

function fresh() {
  return createWorld({ seed: 1804, year: 1804, month: 2 });
}

let sequence = 0;
function makeBulletin(nation, kind, contradictions = [], interests = [], nextSeq) {
  const seq = nextSeq ? nextSeq() : ++sequence;
  const deadline = BULLETIN_DEADLINES[kind] ?? null;
  const date = { year: 1804, month: 2 };
  return {
    id: `b:${nation.id}:${seq}`,
    date,
    source: 'nation',
    target: nation.id,
    kind,
    contradictions,
    interests,
    stakes: kind,
    deadline,
    dueAt: deadline === null ? null : addMonths(date, deadline),
    instruments: instrumentsFor(contradictions),
    severity: severityOf(nation, contradictions, interests),
  };
}

test('§6 kinds and deadlines are pinned; deadline_lapsed is terminal', () => {
  assert.deepEqual(BULLETIN_KINDS, [
    'contradiction_tier',
    'rank_shift',
    'demand_petition',
    'material_shortfall',
    'outcome',
    'digest',
    'deadline_lapsed',
    'declaration',
    'callup',
    'battle',
    'peace',
    'sanction',
    'alliance',
    'trade_shock',
    'blockade',
    'idea_shift',
    'tech_adopted',
  ]);
  assert.deepEqual(BULLETIN_DEADLINES, {
    contradiction_tier: 2,
    rank_shift: 6,
    demand_petition: 3,
    material_shortfall: 2,
    outcome: 1,
    digest: 1,
    deadline_lapsed: null,
    declaration: 2,
    callup: 2,
    battle: 1,
    peace: 2,
    sanction: 2,
    alliance: 3,
    trade_shock: 1,
    blockade: 2,
    idea_shift: 1,
    tech_adopted: 2,
  });
  assert.equal(PENDING_CAP, 12);
  assert.equal(HISTORY_CAP, 120);
  assert.equal(OUTCOME_CAP, 240);
  assert.equal(SURFACE_CAP, 4);
  assert.equal(DIGEST_CAP, 1);
  assert.equal(MONTH_INSERTS, 5);
});

test('§6 dueAt arithmetic rolls the year', () => {
  assert.deepEqual(addMonths({ year: 1804, month: 2 }, 6), { year: 1804, month: 8 });
  assert.deepEqual(addMonths({ year: 1804, month: 8 }, 6), { year: 1805, month: 2 });
  assert.deepEqual(addMonths({ year: 1804, month: 11 }, 1), { year: 1805, month: 0 });
});

test('§6 severity = maxTierRank(cited) + principal bonus + maxOrganisation/100', () => {
  const world = fresh();
  const nation = world.nations['France'];
  const principal = 'surplus-tenure';
  for (const id of Object.keys(nation.contradictions)) {
    nation.contradictions[id].intensity = 20;
    nation.contradictions[id].organisation = 10;
  }
  nation.contradictions[principal].intensity = 80;
  nation.contradictions[principal].organisation = 60;
  assert.equal(severityOf(nation, [principal], []), TIER_RANK.antagonistic + 1 + 0.6);
  nation.contradictions[principal].intensity = 20;
  nation.contradictions[principal].organisation = 10;
  assert.equal(severityOf(nation, [principal], []), TIER_RANK.latent + 1 + 0.1);
  assert.equal(severityOf(nation, [], []), 0);
  const interestSeverity = severityOf(nation, [], ['landed']);
  assert.equal(interestSeverity, Math.round((nation.interests.landed.organisation / 100) * 1e6) / 1e6);
});

test("§5/§6 stakes template: '{kind}: {principalId} ({nation})' and digest situations", () => {
  const world = fresh();
  const nation = world.nations['France'];
  const principal = principalContradiction(nation.contradictions);
  assert.equal(stakesFor(nation, 'contradiction_tier'), `contradiction_tier: ${principal} (France)`);
  assert.equal(stakesFor(nation, 'outcome'), `outcome: ${principal} (France)`);
});

test('§6 instruments[] lists the §5 instruments naming a cited contradiction', () => {
  assert.deepEqual(instrumentsFor(['surplus-tenure']), ['spend_relief', 'land_reform']);
  assert.deepEqual(instrumentsFor(['centre-periphery']), ['offices', 'build_canals']);
  assert.ok(instrumentsFor(['coercion-freedom']).includes('abolition_act'));
  assert.deepEqual(instrumentsFor([]), []);
});

test('G8: at most 4 bulletins + 1 digest are surfaced per month; the digest takes the max severity', () => {
  const world = fresh();
  const nation = world.nations['France'];
  for (const id of Object.keys(nation.contradictions)) {
    nation.contradictions[id].intensity = 80;
    nation.contradictions[id].organisation = 60;
  }
  let seq = 0;
  const nextSeq = () => ++seq;
  const candidates = Object.keys(nation.contradictions)
    .slice(0, 6)
    .map((id) => makeBulletin(nation, 'contradiction_tier', [id], [], nextSeq));
  const surfaced = surfaceCandidates(world, nation, candidates, nextSeq);
  assert.equal(surfaced.length, SURFACE_CAP);
  assert.equal(world.records.bulletins.length, SURFACE_CAP + DIGEST_CAP);
  const digest = world.records.bulletins.at(-1);
  assert.equal(digest.kind, 'digest');
  const surfacedIds = new Set(surfaced.map((b) => b.id));
  const rest = candidates.filter((b) => !surfacedIds.has(b.id));
  assert.equal(rest.length, 2);
  assert.equal(digest.severity, Math.max(...rest.map((b) => b.severity)));
  assert.ok(digest.contradictions.length >= 2, 'digest cites its constituents');
  assert.equal(new Set(world.records.bulletins.map((b) => b.id)).size, 5);
});

test('G8: pending cap is 12 and eviction drops the lowest severity, sparing principal citations', () => {
  const world = fresh();
  const nation = world.nations['France'];
  const principal = 'surplus-tenure';
  for (const id of Object.keys(nation.contradictions)) {
    nation.contradictions[id].intensity = 20;
    nation.contradictions[id].organisation = 10;
  }
  nation.contradictions[principal].intensity = 80;
  nation.contradictions[principal].organisation = 60;
  let seq = 0;
  const nextSeq = () => ++seq;
  for (let i = 0; i < PENDING_CAP; i++) {
    const cited = i === 0 ? ['rights-dependence'] : [principal];
    insertPending(world, nation, makeBulletin(nation, 'contradiction_tier', cited, [], nextSeq));
  }
  assert.equal(world.records.bulletins.length, PENDING_CAP);
  const weakest = world.records.bulletins.find((b) => b.contradictions.includes('rights-dependence'));
  assert.equal(chooseEviction(world, nation), weakest, 'principal citations must be spared last');
  insertPending(world, nation, makeBulletin(nation, 'contradiction_tier', [principal], [], nextSeq));
  assert.equal(world.records.bulletins.length, PENDING_CAP);
  assert.equal(world.records.bulletins.includes(weakest), false);
});

test('G8: expiry removes the bulletin, emits deadline_lapsed and adds +4 intensity', () => {
  const world = fresh();
  const nation = world.nations[world.player];
  const principal = principalContradiction(nation.contradictions);
  nation.contradictions[principal].intensity = 40;
  const bulletin = makeBulletin(nation, 'outcome', [principal], [], () => 1);
  insertPending(world, nation, bulletin);
  world.clock.month = 3;
  world.clock.tick = 1;

  const lapsed = expirePending(world, nation);
  assert.equal(lapsed.length, 1);
  assert.equal(lapsed[0].kind, 'deadline_lapsed');
  assert.equal(lapsed[0].deadline, null);
  assert.equal(lapsed[0].dueAt, null);
  assert.equal(lapsed[0].contradictions[0], principal);
  assert.equal(nation.contradictions[principal].intensity, 44);
  assert.equal(world.records.bulletins.includes(bulletin), false);

  // the same expiry happens inside a full tick, and lands in the month's history
  const world2 = fresh();
  const nation2 = world2.nations[world2.player];
  const second = makeBulletin(
    nation2,
    'outcome',
    [principalContradiction(nation2.contradictions)],
    [],
    () => 1,
  );
  insertPending(world2, nation2, second);
  tickMonth(world2);
  assert.equal(world2.records.bulletins.includes(second), false);
  assert.ok(world2.records.history.at(-1).bulletins.some((entry) => entry.kind === 'deadline_lapsed'));
});

test('G8: history ring holds 120 months and outcomes ring holds 240 entries', () => {
  const world = fresh();
  for (let i = 0; i < HISTORY_CAP + 10; i++) appendHistory(world, []);
  assert.equal(world.records.history.length, HISTORY_CAP);
  for (let i = 0; i < OUTCOME_CAP + 10; i++) {
    world.records.outcomes.push({ nation: 'France', contradiction: 'surplus-tenure', kind: 'concession' });
  }
  trimOutcomes(world);
  assert.equal(world.records.outcomes.length, OUTCOME_CAP);
});

test('§6 citations: every generated bulletin cites an existing contradiction or interest', () => {
  const world = fresh();
  const nation = world.nations[world.player];
  for (const id of Object.keys(nation.interests)) nation.interests[id].loyalty = 10;
  nation.shortfallMonths = 3;
  const before = {
    tiers: Object.fromEntries(
      Object.entries(nation.contradictions).map(([id, e]) => [id, deriveTier(e.intensity)]),
    ),
    // loyalty crossing 30 downward during this month is what files a petition
    loyalties: Object.fromEntries(Object.keys(nation.interests).map(([id]) => [id, 50])),
    principal: Object.keys(nation.contradictions).sort()[0],
    debtRatio: 0.5,
  };
  for (const id of Object.keys(nation.contradictions)) {
    nation.contradictions[id].intensity = 90;
  }
  const candidates = generateCandidates(world, nation, { before, outcomes: [] }, () => ++sequence);
  assert.ok(candidates.length > 0);
  for (const bulletin of candidates) {
    assert.ok(bulletin.contradictions.length + bulletin.interests.length >= 1, bulletin.kind);
    for (const id of bulletin.contradictions) assert.ok(Object.hasOwn(nation.contradictions, id), id);
    for (const id of bulletin.interests) assert.ok(Object.hasOwn(nation.interests, id), id);
  }
  assert.ok(candidates.some((b) => b.kind === 'material_shortfall'));
  assert.ok(candidates.some((b) => b.kind === 'demand_petition'));
  assert.ok(candidates.some((b) => b.kind === 'contradiction_tier'));
});

test('§6 recordMonth: surfacing stays inside the monthly cap and records history', () => {
  const world = fresh();
  const nation = world.nations[world.player];
  for (const id of Object.keys(nation.interests)) nation.interests[id].loyalty = 1;
  nation.shortfallMonths = 5;
  for (const id of Object.keys(nation.contradictions)) nation.contradictions[id].intensity = 95;
  const before = {
    tiers: Object.fromEntries(
      Object.entries(nation.contradictions).map(([id, e]) => [id, deriveTier(e.intensity)]),
    ),
    loyalties: {},
    principal: 'church-state',
    debtRatio: 0,
  };
  const entries = recordMonth(world, { before, outcomes: [] });
  const nonLapsed = entries.filter((entry) => entry.kind !== 'deadline_lapsed');
  assert.ok(nonLapsed.length <= MONTH_INSERTS, `${nonLapsed.length} inserts`);
  assert.ok(nonLapsed.filter((entry) => entry.kind === 'digest').length <= DIGEST_CAP);
  assert.equal(world.records.history.length, 1);
  assert.deepEqual(world.records.history[0].date, { year: world.clock.year, month: world.clock.month });
  assert.equal(assertInvariants(world), true);
});

test('G8: a 240-tick run keeps every cap and every bulletin well formed', () => {
  const world = fresh();
  let maxInserts = 0;
  let maxPending = 0;
  for (let i = 0; i < 240; i++) {
    tickMonth(world);
    const entries = world.records.history.at(-1).bulletins;
    const surfaced = entries.filter((entry) => entry.kind !== 'deadline_lapsed');
    maxInserts = Math.max(maxInserts, surfaced.length);
    maxPending = Math.max(maxPending, world.records.bulletins.length);
    assert.ok(surfaced.filter((entry) => entry.kind === 'digest').length <= DIGEST_CAP);
  }
  assert.ok(maxInserts <= MONTH_INSERTS, `max inserts ${maxInserts}`);
  assert.ok(maxPending <= PENDING_CAP, `max pending ${maxPending}`);
  assert.ok(world.records.history.length <= HISTORY_CAP);
  assert.ok(world.records.outcomes.length <= OUTCOME_CAP);
  for (const bulletin of world.records.history.flatMap((month) => month.bulletins)) {
    assert.ok(BULLETIN_KINDS.includes(bulletin.kind), bulletin.kind);
    assert.equal(bulletin.id, `b:${bulletin.target}:${Number(bulletin.id.split(':').at(-1))}`);
    if (bulletin.kind === 'digest') continue;
    if (bulletin.source === 'world') {
      // §11: world bulletins cite live nation ids instead of contradictions/interests.
      assert.ok(bulletin.refs.length >= 1, `${bulletin.id} cites no live ids`);
      continue;
    }
    assert.ok(
      bulletin.contradictions.length + bulletin.interests.length >= 1 || bulletin.kind === 'deadline_lapsed',
      `${bulletin.id} cites nothing`,
    );
    assert.ok(bulletin.severity >= 0 && bulletin.severity <= 5, `${bulletin.id}: ${bulletin.severity}`);
  }
});

test('§6 expiry is idempotent and only touches due bulletins', () => {
  const world = fresh();
  const nation = world.nations[world.player];
  const contradiction = Object.keys(nation.contradictions).sort()[0];
  const future = makeBulletin(nation, 'rank_shift', [contradiction], [], () => 900);
  insertPending(world, nation, future);
  assert.deepEqual(expirePending(world, nation), []);
  assert.equal(world.records.bulletins.length, 1);
});
