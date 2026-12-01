import test from 'node:test';
import assert from 'node:assert/strict';
import { WORLD } from '../../src/world-data.js';
import { assertInvariants, createWorld, universeIds, navyTarget } from '../../src/engine/state.js';
import { tickMonth } from '../../src/engine/tick.js';
import { decodeV4, decodeV5, encodeV4, encodeV5, migrateV4, projectV4 } from '../../src/engine/save.js';
import { FLAGS, decodePairIndex, stanceOf, trustOf } from '../../src/engine/relations.js';

function fresh(year = 1804) {
  return createWorld({ seed: 1804, year, month: 2 });
}

function ticked(months) {
  const world = fresh();
  for (let i = 0; i < months; i++) tickMonth(world);
  return world;
}

test('G9: v5 round-trip is exact at t=0 and after 12 ticks', () => {
  const t0 = fresh();
  assert.deepStrictEqual(decodeV5(encodeV5(t0)), t0);
  const t12 = ticked(12);
  assert.deepStrictEqual(decodeV5(encodeV5(t12)), t12);
});

test('G9: v5 canonical JSON is sorted, 6 dp and free of scientific notation', () => {
  const json = encodeV5(fresh());
  const parsed = JSON.parse(json);
  assert.equal(parsed.version, 5);
  assert.equal(parsed.engine, 3);
  assert.equal(parsed.player, 'United Kingdom');
  assert.deepEqual(Object.keys(parsed.nations), Object.keys(parsed.nations).sort());
  assert.equal(/[0-9]e[-+]/i.test(json), false);
  let previous = -1;
  for (const entry of parsed.relations) {
    assert.equal(entry.length, 4);
    assert.ok(entry[0] > previous);
    previous = entry[0];
    assert.equal(Math.round(entry[1] * 1e6) / 1e6, entry[1]);
    assert.equal(Math.round(entry[2] * 1e6) / 1e6, entry[2]);
  }
  assert.equal(parsed.wars.length, 1);
  assert.equal(parsed.records.worldLog[0].kind, 'declaration');
});

test('G1: v5 invariants hold and the seeded war pairs its atWar flag', () => {
  const world = fresh();
  assertInvariants(world);
  const { index } = { index: new Map(universeIds().map((id, i) => [id, i])) };
  const atWar = world.relations.filter((entry) => entry[3] & FLAGS.atWar);
  assert.equal(atWar.length, 1);
  const [i, j] = decodePairIndex(atWar[0][0]);
  const ids = universeIds();
  assert.deepEqual([ids[i], ids[j]].sort(), ['France', 'United Kingdom']);
  assert.equal(stanceOf(world, 'United Kingdom', 'France'), -60);
  assert.equal(trustOf(world, 'United Kingdom', 'France'), 10);
  assert.ok(index.get('France') !== undefined);
});

test('G6: navy anchors — UK 67.4 rank 1, France top 10, landlocked and Antarctica 0', () => {
  const world = fresh();
  const rows = Object.values(world.nations)
    .filter((nation) => nation.fiscal || nation.kind !== 'unexplored')
    .map((nation) => [nation.id, nation.navy])
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  assert.equal(Math.round(rows[0][1] * 10) / 10, 67.4);
  assert.equal(rows[0][0], 'United Kingdom');
  assert.ok(rows.slice(0, 10).some(([id]) => id === 'France'));
  assert.equal(world.nations.Antarctica.navy, 0);
  assert.equal(world.nations.Antarctica.recognition, 'none');
  for (const nation of Object.values(world.nations)) {
    const owner = WORLD.gridMeta.owners[nation.id];
    if (owner && owner.areaPx > 0 && owner.coastalPx === 0) {
      assert.equal(nation.navy, 0, nation.id);
      assert.equal(navyTarget(nation), 0, nation.id);
    }
  }
  assert.equal(navyTarget(world.nations['United Kingdom']), 67.370128);
});

test('G9: v4 decode still works and migration is byte-deterministic', () => {
  const v4 = projectV4(fresh());
  assert.deepStrictEqual(decodeV4(encodeV4(v4)), v4);

  const first = migrateV4(structuredClone(v4));
  const second = migrateV4(structuredClone(v4));
  assert.equal(encodeV5(first), encodeV5(second));
  assert.equal(first.version, 5);
  assert.equal(first.engine, 3);
  assert.equal(first.relations.length, second.relations.length);
  assert.equal(first.records.worldLog[0].kind, 'declaration');
  assert.deepStrictEqual(decodeV5(encodeV5(first)), first);
  assertInvariants(first);
});

test('G9: v5 save size stays under the 1.5 MB gate at 1804 and 2004', () => {
  for (const year of [1804, 2004]) {
    const bytes = Buffer.byteLength(encodeV5(fresh(year)), 'utf8');
    console.log(`v5 save ${year}: ${bytes} B (${(bytes / 1024).toFixed(1)} KB)`);
    assert.ok(bytes < 1.5 * 1024 * 1024, `${year} save is ${(bytes / 1024).toFixed(1)} KB`);
  }
});

test('decodeV5 rejects bad versions, engines and malformed relations', () => {
  const parsed = JSON.parse(encodeV5(fresh()));
  const badVersion = structuredClone(parsed);
  badVersion.version = 4;
  assert.throws(() => decodeV5(JSON.stringify(badVersion)));
  const badEngine = structuredClone(parsed);
  badEngine.engine = 2;
  assert.throws(() => decodeV5(JSON.stringify(badEngine)));
  const unsorted = structuredClone(parsed);
  unsorted.relations.reverse();
  assert.throws(() => decodeV5(JSON.stringify(unsorted)));
  const badFlag = structuredClone(parsed);
  badFlag.relations[0][3] = 128;
  assert.throws(() => decodeV5(JSON.stringify(badFlag)));
  assert.throws(() => decodeV5('not json'));
});
