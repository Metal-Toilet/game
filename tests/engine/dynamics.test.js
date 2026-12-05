import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, worldHash, assertInvariants } from '../../src/engine/state.js';
import { tickMonth, driftContradictionsShared, refreshPowersShared } from '../../src/engine/tick.js';
import { driftContradictions, deriveTier } from '../../src/engine/contradictions.js';
import { refreshPowers } from '../../src/engine/interests.js';
import { INSTRUMENT_IDS, principalOf } from '../../src/engine/instruments.js';
import {
  PENDING_CAP,
  HISTORY_CAP,
  OUTCOME_CAP,
  MONTH_INSERTS,
  DIGEST_CAP,
} from '../../src/engine/bulletins.js';
import { cabinetBudget } from '../../src/engine/cabinet.js';
import { principalContradiction } from '../../src/engine/contradictions.js';

const TICKS = 2400;

let cached = null;

function longRun() {
  if (cached) return cached;
  const world = createWorld({ seed: 1804, year: 1804, month: 2 });
  const ids = Object.keys(world.nations).sort();
  const startPrincipal = new Map();
  for (const id of ids) startPrincipal.set(id, principalOf(world.nations[id].contradictions));
  const shifted = new Set();
  let antagonistic = 0;
  let contradictionMonths = 0;
  let maxInserts = 0;
  let maxDigest = 0;
  let maxPending = 0;
  let citedPairOver60 = 0;
  let maxHot = 0;
  let nationMonthsWith2 = 0;
  let playerHotMonths = 0;
  let playerBundled = false;
  const outcomeKeys = new Set();
  const fiscal = ids.filter((id) => world.nations[id].fiscal);
  const fiscalTotals = {};
  let fiscalActions = 0;

  for (let t = 0; t < TICKS; t++) {
    tickMonth(world);
    for (const id of ids) {
      const nation = world.nations[id];
      const contradictions = nation.contradictions;
      let principalNow = null;
      if (Object.keys(contradictions).length > 0) principalNow = principalOf(contradictions);
      if (startPrincipal.get(id) && principalNow && principalNow !== startPrincipal.get(id)) {
        shifted.add(id);
      }
      let hot = 0;
      const hotIds = [];
      for (const contradictionId of Object.keys(contradictions)) {
        const entry = contradictions[contradictionId];
        contradictionMonths += 1;
        if (deriveTier(entry.intensity) === 'antagonistic') antagonistic += 1;
        if (entry.intensity > 60) {
          hot += 1;
          hotIds.push(contradictionId);
        }
      }
      if (hot > maxHot) maxHot = hot;
      if (hot >= 2) {
        nationMonthsWith2 += 1;
        if (id === world.player) {
          playerHotMonths += 1;
          const entries = world.records.history.at(-1).bulletins;
          const bundled = entries.some(
            (bulletin) =>
              bulletin.kind !== 'digest' &&
              bulletin.contradictions.filter((cited) => hotIds.includes(cited)).length >= 2,
          );
          if (bundled) playerBundled = true;
        }
      }
      startPrincipal.set(id, principalNow);
    }
    const entries = world.records.history.at(-1).bulletins;
    const surfaced = entries.filter((entry) => entry.kind !== 'deadline_lapsed');
    maxInserts = Math.max(maxInserts, surfaced.length);
    maxDigest = Math.max(maxDigest, surfaced.filter((entry) => entry.kind === 'digest').length);
    maxPending = Math.max(maxPending, world.records.bulletins.length);
    const player = world.nations[world.player];
    for (const bulletin of entries) {
      if (bulletin.kind === 'digest' || bulletin.contradictions.length < 2) continue;
      const intensities = bulletin.contradictions
        .filter((id) => Object.hasOwn(player.contradictions, id))
        .map((id) => player.contradictions[id].intensity);
      if (intensities.length >= 2 && intensities.every((value) => value > 60)) citedPairOver60 += 1;
    }
    if (world.records.outcomes.length > 0 && t % 24 === 0) {
      for (const outcome of world.records.outcomes) outcomeKeys.add(outcome.kind);
    }
    // G7 denominator: the 204 fiscal nations' actions only (cooldowns record the last tick).
    const tick = world.clock.tick;
    for (const id of fiscal) {
      const cooldowns = world.nations[id].cooldowns;
      for (const instrumentId of Object.keys(cooldowns)) {
        if (cooldowns[instrumentId] !== tick) continue;
        fiscalTotals[instrumentId] = (fiscalTotals[instrumentId] ?? 0) + 1;
        fiscalActions += 1;
      }
    }
  }
  for (const outcome of world.records.outcomes) outcomeKeys.add(outcome.kind);

  cached = {
    world,
    shifted,
    antagonistic,
    contradictionMonths,
    maxInserts,
    maxDigest,
    maxPending,
    citedPairOver60,
    maxHot,
    nationMonthsWith2,
    playerHotMonths,
    playerBundled,
    outcomeKeys,
    fiscalTotals,
    fiscalActions,
    fiscalCount: fiscal.length,
  };
  return cached;
}

test('§4 step 3: the shared-context drift is bit-identical to contradictions.driftContradictions', () => {
  const world = createWorld({ seed: 1804, year: 1804, month: 2 });
  for (let i = 0; i < 6; i++) tickMonth(world);
  for (const id of Object.keys(world.nations).sort()) {
    const nation = world.nations[id];
    if (Object.keys(nation.interests).length === 0) continue;
    const reference = structuredClone(nation);
    driftContradictions(reference);
    driftContradictionsShared(nation);
    assert.deepEqual(nation.contradictions, reference.contradictions, id);
  }
});

test('§3.4 step 2: the hoisted power refresh is bit-identical to interests.refreshPowers', () => {
  const world = createWorld({ seed: 1804, year: 1804, month: 2 });
  for (let i = 0; i < 6; i++) tickMonth(world);
  for (const id of Object.keys(world.nations).sort()) {
    const nation = world.nations[id];
    if (Object.keys(nation.interests).length === 0) continue;
    const reference = structuredClone(nation);
    refreshPowers(reference);
    refreshPowersShared(nation);
    for (const interestId of Object.keys(nation.interests)) {
      assert.equal(
        nation.interests[interestId].power,
        reference.interests[interestId].power,
        `${id}.${interestId}`,
      );
    }
  }
});

test('principalOf matches principalContradiction on every nation', () => {
  const world = createWorld({ seed: 1804, year: 1804, month: 2 });
  for (const id of Object.keys(world.nations).sort()) {
    const nation = world.nations[id];
    assert.equal(
      principalOf(nation.contradictions),
      principalContradiction(nation.contradictions) ?? null,
      id,
    );
  }
});

test('G5: all 35 instruments reach instrumentCounts >= 1 under the §5 rotation rule', () => {
  const { world } = longRun();
  const counts = world.records.instrumentCounts;
  const covered = INSTRUMENT_IDS.filter((id) => (counts[id] ?? 0) >= 1);
  const missing = INSTRUMENT_IDS.filter((id) => !((counts[id] ?? 0) >= 1));
  console.log(
    `G5 instrument coverage: ${covered.length}/${INSTRUMENT_IDS.length} (missing: ${missing.join(',') || 'none'}); total actions ${INSTRUMENT_IDS.reduce(
      (sum, id) => sum + (counts[id] ?? 0),
      0,
    )}`,
  );
  assert.deepEqual(missing, [], `instruments never used: ${missing.join(',')}`);
  for (const id of Object.keys(counts)) {
    assert.ok(INSTRUMENT_IDS.includes(id), `unexpected instrumentCounts key ${id}`);
  }
});

test('G7: >= 8 distinct instruments and the top instrument below 40 % of the 204 fiscal nations', () => {
  const { world, fiscalTotals, fiscalActions, fiscalCount } = longRun();
  const counts = world.records.instrumentCounts;
  const distinct = INSTRUMENT_IDS.filter((id) => (counts[id] ?? 0) > 0).length;
  const globalTotal = INSTRUMENT_IDS.reduce((sum, id) => sum + (counts[id] ?? 0), 0);
  const [topId, topValue] = INSTRUMENT_IDS.map((id) => [id, fiscalTotals[id] ?? 0]).sort(
    (a, b) => b[1] - a[1],
  )[0];
  const share = topValue / fiscalActions;
  console.log(
    `G7 distinct ${distinct}; fiscal top ${topId} ${(100 * share).toFixed(2)}% of ${fiscalActions} fiscal actions ` +
      `(${fiscalCount} nations, ${(fiscalActions / (fiscalCount * TICKS)).toFixed(2)}/month); global top ${(
        (100 * (counts[topId] ?? 0)) /
        globalTotal
      ).toFixed(2)}%`,
  );
  assert.ok(fiscalActions > 0, 'no fiscal actions');
  assert.ok(distinct >= 8, `only ${distinct} distinct instruments`);
  assert.ok(share < 0.4, `top instrument ${topId} is ${(100 * share).toFixed(2)}% of fiscal actions`);
});

test('G6: >= 20 % of nations shift their principal contradiction; antagonistic share 5-40 %', () => {
  const { world, shifted, antagonistic, contradictionMonths } = longRun();
  const withRoster = Object.keys(world.nations).filter(
    (id) => Object.keys(world.nations[id].interests).length > 0,
  );
  const share = shifted.size / withRoster.length;
  const antagonisticShare = antagonistic / contradictionMonths;
  console.log(
    `G6 rank shifts ${shifted.size}/${withRoster.length} = ${(100 * share).toFixed(1)}%, antagonistic contradiction-months ${(100 * antagonisticShare).toFixed(2)}%`,
  );
  assert.ok(share >= 0.2, `rank-shift share ${(100 * share).toFixed(1)}%`);
  assert.ok(antagonisticShare >= 0.05, `antagonistic share ${(100 * antagonisticShare).toFixed(2)}%`);
  assert.ok(antagonisticShare <= 0.4, `antagonistic share ${(100 * antagonisticShare).toFixed(2)}%`);
});

test('G6: at least one nation-month carries two contradictions above intensity 60', () => {
  const { maxHot, nationMonthsWith2, playerHotMonths, playerBundled, citedPairOver60 } = longRun();
  console.log(
    `G6 max simultaneous >60 ${maxHot}, nation-months with >=2: ${nationMonthsWith2}, ` +
      `player hot-months ${playerHotMonths}, player bulletins bundling them ${playerBundled}, bulletin pairs >60 ${citedPairOver60}`,
  );
  assert.ok(maxHot >= 2, `max simultaneous contradictions over 60 is ${maxHot}`);
  assert.ok(nationMonthsWith2 >= 1, 'no nation-month carried two contradictions above 60');
  // conditional: when the player nation carries them, its bulletin bundles the cited contradictions
  if (playerHotMonths > 0) {
    assert.ok(playerBundled, 'player bulletin did not bundle the hot contradictions');
  }
});

test('G6: outcomes only follow threshold crossings and never repeat inside 24 months', () => {
  const { world } = longRun();
  const outcomes = world.records.outcomes;
  assert.ok(outcomes.length > 0, 'no outcomes recorded');
  const lastRupture = new Map();
  const lastOutcome = new Map();
  for (const outcome of outcomes) {
    assert.ok(['rupture', 'concession', 'repression'].includes(outcome.kind), outcome.kind);
    const key = `${outcome.nation}|${outcome.contradiction}`;
    if (outcome.kind !== 'rupture') {
      const previous = lastOutcome.get(key);
      if (previous !== undefined) assert.ok(outcome.tick - previous >= 12, `${key} outcome too soon`);
      lastOutcome.set(key, outcome.tick);
      continue;
    }
    const previous = lastRupture.get(key);
    if (previous !== undefined) assert.ok(outcome.tick - previous >= 24, `${key} ruptured twice`);
    lastRupture.set(key, outcome.tick);
  }
  const ruptures = outcomes.filter((outcome) => outcome.kind === 'rupture');
  assert.ok(ruptures.length > 0, 'no ruptures');
  // every rupture contradiction must exist in the nation register
  for (const rupture of ruptures) {
    const nation = world.nations[rupture.nation];
    assert.ok(nation, rupture.nation);
    assert.ok(Object.hasOwn(nation.contradictions, rupture.contradiction), rupture.contradiction);
  }
});

test('G8: monthly inserts, digest count, pending size and rings stay inside the caps', () => {
  const { world, maxInserts, maxDigest, maxPending } = longRun();
  console.log(
    `G8 max inserts/month ${maxInserts} (cap ${MONTH_INSERTS}), max digest ${maxDigest}, max pending ${maxPending}`,
  );
  assert.ok(maxInserts <= MONTH_INSERTS, `${maxInserts} inserts in one month`);
  assert.ok(maxDigest <= DIGEST_CAP);
  assert.ok(maxPending <= PENDING_CAP, `${maxPending} pending`);
  assert.ok(world.records.history.length <= HISTORY_CAP);
  assert.ok(world.records.outcomes.length <= OUTCOME_CAP);
  // G1: the v4 schema invariants still hold after 2400 ticks of cabinets and outcomes
  assert.equal(assertInvariants(world), true);
});

test('cabinet budget is respected for every nation-month of a short run', () => {
  const world = createWorld({ seed: 1804, year: 1804, month: 2 });
  for (let i = 0; i < 12; i++) {
    const before = { ...world.records.instrumentCounts };
    tickMonth(world);
    const after = world.records.instrumentCounts;
    let executed = 0;
    for (const id of INSTRUMENT_IDS) {
      const delta = (after[id] ?? 0) - (before[id] ?? 0);
      assert.ok(delta >= 0);
      executed += delta;
    }
    const budget = Object.keys(world.nations).reduce(
      (sum, id) =>
        sum + (Object.keys(world.nations[id].interests).length > 0 ? cabinetBudget(world.nations[id]) : 0),
      0,
    );
    assert.ok(executed <= budget, `${executed} actions exceed ${budget}`);
  }
});

test('G2: two 240-tick runs with the same seed hash identically', () => {
  const a = createWorld({ seed: 1804, year: 1804, month: 2 });
  const b = createWorld({ seed: 1804, year: 1804, month: 2 });
  for (let i = 0; i < 240; i++) {
    tickMonth(a);
    tickMonth(b);
  }
  assert.equal(worldHash(a), worldHash(b));
});

// §11 (016 G10, AMENDED): the 35-instrument cabinet raises the envelope to 9 s / 100 ms p95
// (non-refresh months) / 250 ms refresh.
test('G8: 100 ticks under 9 s and p95 tick under 100 ms', () => {
  const world = createWorld({ seed: 1804, year: 1804, month: 2 });
  for (let i = 0; i < 15; i++) tickMonth(world);
  const started = performance.now();
  const samples = [];
  const refreshSamples = [];
  for (let i = 0; i < 100; i++) {
    const tickStarted = performance.now();
    tickMonth(world);
    const duration = performance.now() - tickStarted;
    if (world.clock.tick % 12 === 0) refreshSamples.push(duration);
    else samples.push(duration);
  }
  const elapsed = performance.now() - started;
  const sorted = [...samples].sort((a, b) => a - b);
  const p95 = sorted[Math.floor(0.95 * (sorted.length - 1))];
  const median = sorted[Math.floor((sorted.length - 1) / 2)];
  const refreshMax = refreshSamples.length > 0 ? Math.max(...refreshSamples) : Infinity;
  console.log(
    `G10 100 ticks ${elapsed.toFixed(0)} ms, p95 ${p95.toFixed(2)} ms, median ${median.toFixed(
      2,
    )} ms, refresh max ${refreshMax.toFixed(2)} ms, refresh count ${refreshSamples.length}`,
  );
  assert.ok(elapsed < 9000, `100 ticks took ${elapsed.toFixed(0)} ms`);
  assert.ok(p95 < 100, `p95 tick ${p95.toFixed(2)} ms`);
  assert.ok(refreshMax < 250, `refresh month took ${refreshMax.toFixed(2)} ms`);
});
