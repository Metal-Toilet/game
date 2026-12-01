import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../../src/engine/state.js';
import { initialNation } from '../../src/engine/state.js';
import { tickMonth } from '../../src/engine/tick.js';
import { encodeV3, decodeV3, migrateV2, SaveError } from '../../src/engine/save.js';
import { entryOf, toV3 } from './helpers.js';

function fresh(year = 1804) {
  return createWorld({ seed: 1804, year, month: 2 });
}

test('G9: encodeV3/decodeV3 round-trip is exact at t=0 and after 12 ticks', () => {
  const t0 = toV3(fresh());
  assert.deepStrictEqual(decodeV3(encodeV3(t0)), t0);

  const t12 = fresh();
  for (let i = 0; i < 12; i++) tickMonth(t12);
  const v3 = toV3(t12);
  assert.deepStrictEqual(decodeV3(encodeV3(v3)), v3);
});

test('G9: canonical v3 JSON is sorted and all numbers are 6-decimal', () => {
  const json = encodeV3(toV3(fresh()));
  assert.deepStrictEqual(decodeV3(json), toV3(fresh()));
  const parsed = JSON.parse(json);
  assert.deepEqual(Object.keys(parsed.nations), Object.keys(parsed.nations).sort());
  assert.equal(/[0-9]e[-+]/i.test(json), false, 'scientific notation leaked into the save');
});

test('G9: v3 save size stays under 250 KB for 333 entities at 1804 and 2004', () => {
  for (const year of [1804, 2004]) {
    const bytes = Buffer.byteLength(encodeV3(toV3(fresh(year))), 'utf8');
    assert.ok(bytes < 250 * 1024, `${year} save is ${(bytes / 1024).toFixed(1)} KB`);
  }
});

test('decodeV3 rejects unknown version, unknown engine and wrong entity sets', () => {
  const parsed = toV3(fresh());

  const v4 = structuredClone(parsed);
  v4.version = 4;
  assert.throws(() => decodeV3(JSON.stringify(v4)), SaveError);

  const v2 = structuredClone(parsed);
  v2.version = 2;
  assert.throws(() => decodeV3(JSON.stringify(v2)), SaveError);

  const engine = structuredClone(parsed);
  engine.engine = 2;
  assert.throws(() => decodeV3(JSON.stringify(engine)), SaveError);

  const missing = structuredClone(parsed);
  delete missing.nations['France'];
  assert.throws(() => decodeV3(JSON.stringify(missing)), SaveError);

  assert.throws(() => decodeV3('not json'), SaveError);
});

test('encodeV3 refuses a v4 world', () => {
  assert.throws(() => encodeV3(fresh()), SaveError);
});

test('G9: migrateV2 preserves clock and UI fields, resets tick and provenance', () => {
  const v2 = {
    version: 2,
    year: 1900,
    month: 5,
    selected: 'Qing Empire',
    mode: 'classes',
    events: [{ text: 'Legacy event', year: 1899, month: 11 }],
    panel: 'wide',
    split: false,
    legendCollapsed: true,
    visibleModules: { ledger: false, classes: true, contradiction: false, world: true },
  };
  const world = migrateV2(v2);
  assert.equal(world.version, 4);
  assert.equal(world.engine, 2);
  assert.equal(world.player, 'United Kingdom');
  assert.deepEqual(
    { year: world.clock.year, month: world.clock.month, tick: world.clock.tick, seed: world.clock.seed },
    { year: 1900, month: 5, tick: 0, seed: 1804 },
  );
  assert.deepEqual(world.meta.legacyUi, {
    selected: v2.selected,
    mode: v2.mode,
    events: v2.events,
    panel: v2.panel,
    split: v2.split,
    legendCollapsed: v2.legendCollapsed,
    visibleModules: v2.visibleModules,
  });
  assert.deepEqual(world.meta.provenanceCounts, { curated: 0, prior: 333, assumption: 0 });
  for (const id of Object.keys(world.nations)) {
    const nation = world.nations[id];
    assert.equal(nation.provenance, 'prior', id);
    assert.equal(nation.confidence, 0.4, id);
    assert.equal(nation.revenue, 0, id);
    assert.equal(nation.expense, 0, id);
    if (nation.fiscal) assert.ok(nation.debt > 0 || nation.kind === 'unexplored', id);
    else assert.equal(nation.debt, 0, id);
    assert.ok(Number.isFinite(nation.coercion), id);
    assert.ok(Object.keys(nation.interests).length > 0 || nation.kind === 'unexplored', id);
  }
  assert.deepStrictEqual(decodeV3(encodeV3(toV3(world))), toV3(world));
});

test('G9: migrateV2 uses priors at the saved year (no fast-forward)', () => {
  const world = migrateV2({ version: 2, year: 2004, month: 0 });
  const expected = initialNation('Qing Empire', entryOf('Qing Empire'), 2004);
  assert.equal(world.nations['Qing Empire'].pop, expected.pop);
  assert.equal(world.nations['Qing Empire'].dev, expected.dev);
  assert.notEqual(world.nations['Qing Empire'].pop, fresh(1804).nations['Qing Empire'].pop);
});
