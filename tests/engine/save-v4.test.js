import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, assertInvariants, universeIds } from '../../src/engine/state.js';
import { tickMonth } from '../../src/engine/tick.js';
import { SaveError, decodeV4, encodeV4, migrateV2, migrateV3, projectV4 } from '../../src/engine/save.js';
import { rosterFor } from '../../src/engine/interests.js';
import { round6 } from '../../src/engine/util.js';
import { toV3 } from './helpers.js';

// The v4 codec only accepts canonical v4 shape: project the v5 world first, otherwise
// decodeV4(encodeV4(world)) differs by the v5-only fields and deepStrictEqual builds a
// multi-hundred-megabyte diff string (session OOM).
function fresh(year = 1804) {
  return projectV4(createWorld({ seed: 1804, year, month: 2 }));
}

function run(world, ticks) {
  for (let i = 0; i < ticks; i++) tickMonth(world);
  return world;
}

test('G9: v4 round-trip is exact at t=0, t=12 and for a migrated legacy UI world', () => {
  const t0 = fresh();
  assert.deepStrictEqual(decodeV4(encodeV4(t0)), t0);

  // Tick the v5 world first, then project to the v4 shape (v4 state has no relations).
  const t12 = projectV4(run(createWorld({ seed: 1804, year: 1804, month: 2 }), 12));
  assert.deepStrictEqual(decodeV4(encodeV4(t12)), t12);

  const legacy = migrateV2({
    version: 2,
    year: 1900,
    month: 5,
    selected: 'Qing Empire',
    mode: 'classes',
    events: [],
    panel: 'wide',
    split: false,
    legendCollapsed: true,
    visibleModules: { ledger: true },
  });
  assert.deepStrictEqual(decodeV4(encodeV4(legacy)), legacy);
  assert.deepEqual(decodeV4(encodeV4(legacy)).meta.legacyUi, legacy.meta.legacyUi);
});

test('G9: v4 canonical JSON sorts keys, stays 6 dp and never uses scientific notation', () => {
  const json = encodeV4(fresh());
  const parsed = JSON.parse(json);
  assert.equal(parsed.version, 4);
  assert.equal(parsed.engine, 2);
  assert.equal(parsed.player, 'United Kingdom');
  assert.deepEqual(Object.keys(parsed.nations), Object.keys(parsed.nations).sort());
  assert.equal(/[0-9]e[-+]/i.test(json), false, 'scientific notation leaked into the save');
  for (const id of Object.keys(parsed.nations)) {
    const nation = parsed.nations[id];
    assert.deepEqual(Object.keys(nation.interests), Object.keys(nation.interests).sort(), id);
    assert.deepEqual(Object.keys(nation.contradictions), Object.keys(nation.contradictions).sort(), id);
    for (const entry of Object.values(nation.interests)) {
      for (const value of Object.values(entry)) assert.equal(round6(value), value, `${id}.interest`);
    }
    for (const entry of Object.values(nation.contradictions)) {
      for (const value of Object.values(entry)) assert.equal(round6(value), value, `${id}.contradiction`);
    }
    for (const key of ['pop', 'output', 'revenue', 'expense', 'debt', 'coercion']) {
      assert.equal(round6(nation[key]), nation[key], `${id}.${key}`);
    }
  }
});

test('G9: v4 save size is under 800 KB at 1804 and 2004', () => {
  for (const year of [1804, 2004]) {
    const bytes = Buffer.byteLength(encodeV4(fresh(year)), 'utf8');
    console.log(`v4 save ${year}: ${bytes} B (${(bytes / 1024).toFixed(1)} KB)`);
    assert.ok(bytes < 800 * 1024, `${year} save is ${(bytes / 1024).toFixed(1)} KB`);
  }
});

test('decodeV4 rejects bad versions, engines, entity sets and roster/register violations', () => {
  const parsed = JSON.parse(encodeV4(fresh()));

  const v3 = structuredClone(parsed);
  v3.version = 3;
  assert.throws(() => decodeV4(JSON.stringify(v3)), SaveError);

  const engine = structuredClone(parsed);
  engine.engine = 1;
  assert.throws(() => decodeV4(JSON.stringify(engine)), SaveError);

  const missing = structuredClone(parsed);
  delete missing.nations['France'];
  assert.throws(() => decodeV4(JSON.stringify(missing)), SaveError);

  const unknown = structuredClone(parsed);
  unknown.nations['France'].interests.yeomen = {
    power: 1,
    access: 0,
    organisation: 0,
    loyalty: 0,
    demandFulfil: 0,
  };
  assert.throws(() => decodeV4(JSON.stringify(unknown)), SaveError);

  const dropped = structuredClone(parsed);
  delete dropped.nations['France'].interests.landed;
  assert.throws(() => decodeV4(JSON.stringify(dropped)), SaveError);

  assert.throws(() => decodeV4('not json'), SaveError);
});

test('G9: migrateV3 is deterministic and preserves clock, provenance and UI fields', () => {
  const source = fresh(1804);
  source.meta.legacyUi = { selected: 'Qing Empire', mode: 'classes' };
  const v3 = toV3(source);
  const first = migrateV3(v3);
  const second = migrateV3(structuredClone(v3));
  assert.deepStrictEqual(first, second);
  assert.equal(encodeV4(first), encodeV4(second));
  assert.equal(first.version, 4);
  assert.equal(first.engine, 2);
  assert.equal(first.player, 'United Kingdom');
  assert.deepEqual(first.clock, source.clock);
  assert.deepEqual(first.meta.provenanceCounts, source.meta.provenanceCounts);
  assert.deepEqual(first.meta.legacyUi, source.meta.legacyUi);
  assert.deepEqual(first.records, { bulletins: [], history: [], outcomes: [], instrumentCounts: {} });
  assert.equal(assertInvariants(first), true);
});

test('G9: migrateV3 reproduces the v4 world when the stored v3 values are full fidelity', () => {
  const world = fresh(2004);
  const migrated = migrateV3(toV3(world));
  assert.deepEqual(migrated.clock, world.clock);
  assert.deepEqual(Object.keys(migrated.nations), universeIds());
  const projected = projectV4(world);
  const migratedV4 = projectV4(migrated);
  for (const id of Object.keys(world.nations)) {
    assert.deepStrictEqual(migratedV4.nations[id], projected.nations[id], id);
  }
});

test('G1: migrateV3 derives the roster from stored values at the save date, not 1804', () => {
  const v3 = toV3(fresh(1804));
  v3.nations['Qing Empire'].pop = 30;
  const migrated = migrateV3(v3);
  const qing = migrated.nations['Qing Empire'];
  assert.equal(qing.pop, 30);
  assert.deepEqual(Object.keys(qing.interests), rosterFor(qing).sort());
  assert.notEqual(qing.interests.landed.power, fresh(1804).nations['Qing Empire'].interests.landed.power);
  for (const id of Object.keys(migrated.nations)) {
    const nation = migrated.nations[id];
    assert.deepEqual(Object.keys(nation.interests), rosterFor(nation).sort(), id);
  }
  assert.equal(assertInvariants(migrated), true);
});
