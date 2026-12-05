import test from 'node:test';
import assert from 'node:assert/strict';
import { assertInvariants, createWorld } from '../../src/engine/state.js';
import {
  decodeV5,
  decodeV6,
  decodeV7,
  encodeV5,
  encodeV6,
  encodeV7,
  migrateV4,
  migrateV6,
  projectV4,
} from '../../src/engine/save.js';
import { IDEA_IDS } from '../../src/engine/ideas.js';
import { TECH_IDS } from '../../src/engine/technology.js';

function fresh(year = 1804) {
  return createWorld({ seed: 1804, year, month: 2 });
}

test('G14: v7 round-trip is exact at 1804 and 2004', () => {
  for (const year of [1804, 2004]) {
    const json = encodeV7(fresh(year));
    assert.equal(encodeV7(decodeV7(json)), json);
  }
});

test('G1/G14: v7 carries tech, sparse interest ideas and nationalQuestion', () => {
  const parsed = JSON.parse(encodeV7(fresh()));
  assert.equal(parsed.version, 7);
  assert.equal(parsed.engine, 5);
  for (const nation of Object.values(parsed.nations)) {
    assert.equal(nation.tech.length, TECH_IDS.length);
    assert.ok(nation.tech.every((level) => level >= 0 && level <= 1));
    assert.equal(typeof nation.nationalQuestion, 'boolean');
    for (const entry of Object.values(nation.interests)) {
      for (const idea of Object.keys(entry.ideas)) {
        assert.ok(IDEA_IDS.includes(idea));
        assert.ok(entry.ideas[idea] === 0 || (entry.ideas[idea] >= 10 && entry.ideas[idea] <= 100));
      }
    }
  }
});

test('G14: migrateV6 is deterministic and seeds v7 state', () => {
  const v6 = decodeV6(encodeV6(fresh()));
  const first = migrateV6(structuredClone(v6));
  const second = migrateV6(structuredClone(v6));
  assert.equal(encodeV7(first), encodeV7(second));
  assert.equal(first.version, 7);
  assert.equal(first.engine, 5);
  assert.equal(assertInvariants(first), true);
  for (const nation of Object.values(first.nations)) {
    assert.equal(nation.tech.length, TECH_IDS.length);
    assert.equal(typeof nation.nationalQuestion, 'boolean');
  }
});

test('G14: v7 save stays under 2 MB at 2004', () => {
  const bytes = Buffer.byteLength(encodeV7(fresh(2004)), 'utf8');
  console.log(`v7 save 2004: ${bytes} B (${(bytes / 1024).toFixed(1)} KB)`);
  assert.ok(bytes < 2 * 1024 * 1024, `2004 save is ${(bytes / 1024).toFixed(1)} KB`);
});

test('G14: v7 projects to v6 and v5 and both decode with their own profiles', () => {
  const world = fresh();
  const v6 = decodeV6(encodeV6(world));
  assert.equal(v6.version, 6);
  assert.equal(v6.engine, 4);
  const v5 = migrateV4(projectV4(world));
  assert.equal(decodeV5(encodeV5(v5)).version, 5);
  assert.equal(decodeV5(encodeV5(v5)).engine, 3);
});

test('G14: decodeV7 rejects wrong versions and engines', () => {
  const parsed = JSON.parse(encodeV7(fresh()));
  const badVersion = structuredClone(parsed);
  badVersion.version = 6;
  assert.throws(() => decodeV7(JSON.stringify(badVersion)));
  const badEngine = structuredClone(parsed);
  badEngine.engine = 4;
  assert.throws(() => decodeV7(JSON.stringify(badEngine)));
  assert.throws(() => decodeV7('not json'));
});
