import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { assertInvariants, createWorld, worldHash } from '../../src/engine/state.js';
import { decodeV6, decodeV7, encodeV6, encodeV7 } from '../../src/engine/save.js';
import { tickMonth } from '../../src/engine/tick.js';
import { stanceOf } from '../../src/engine/relations.js';
import { navySide } from '../../src/engine/war.js';
import { techNavyFactor } from '../../src/engine/technology.js';
import { CASUS_WEIGHTS } from '../../src/engine/diplomacy.js';

function fresh() {
  return createWorld({ seed: 1804, year: 1804, month: 2 });
}

function casusSum(entry) {
  let total = 0;
  for (const cause of entry.casusBelli ?? []) total += CASUS_WEIGHTS[cause.kind] ?? 0;
  return total;
}

test('G2: 12 ticks are deterministic and include the world step', () => {
  const a = fresh();
  const b = fresh();
  for (let i = 0; i < 12; i++) {
    tickMonth(a);
    tickMonth(b);
  }
  assert.equal(worldHash(a), worldHash(b));
  assert.ok(a.records.worldLog.length > 0);
});

test('G2: save → load → tick reproduces the direct tick', () => {
  const direct = fresh();
  for (let i = 0; i < 12; i++) tickMonth(direct);
  const loaded = decodeV7(encodeV7(direct));
  tickMonth(direct);
  tickMonth(loaded);
  assert.equal(worldHash(loaded), worldHash(direct));
});

test('G4: the seeded war resolves within 24 months and keeps its chain', () => {
  const world = fresh();
  for (let i = 0; i < 24; i++) tickMonth(world);
  const entries = world.records.worldLog.filter((entry) => entry.warId === 'war:1');
  assert.equal(entries[0].kind, 'declaration');
  assert.ok(entries.some((entry) => entry.kind === 'battle'));
  assert.equal(entries[entries.length - 1].kind, 'peace');
  for (const entry of entries) {
    assert.equal(typeof entry.tick, 'number');
    if (entry.kind === 'peace') {
      assert.ok(Array.isArray(entry.terms));
      assert.ok(entry.terms.every((term) => term !== 'territory'));
    }
  }
});

test('G6: t=36 stance anchors and navy anchors', () => {
  const world = fresh();
  for (let i = 0; i < 36; i++) tickMonth(world);
  assert.ok(stanceOf(world, 'United Kingdom', 'France') <= -40);
  assert.ok(stanceOf(world, 'France', 'Spain') >= 31);
  assert.ok(stanceOf(world, 'United Kingdom', 'Portugal') >= 31);
  assert.ok(stanceOf(world, 'Russian Empire', 'Ottoman Empire') <= -20);
  // §3.4: navy is compared on the effective (technology-scaled) value; stored navy is unchanged.
  const navies = Object.values(world.nations)
    .filter((nation) => nation.pop > 0 && nation.kind !== 'unexplored')
    .map((nation) => nation.navy * techNavyFactor(world, nation));
  assert.equal(navySide(world, ['United Kingdom']), Math.max(...navies));
  assert.equal(world.nations.Antarctica.navy, 0);
  for (const nation of Object.values(world.nations)) {
    if (nation.kind === 'unexplored') assert.equal(nation.navy, 0);
  }
});

test('G3: 2400 ticks produce wars, alliances and call-up cascades', () => {
  const world = fresh();
  const seen = new Set();
  const counts = { declaration: 0, callup: 0, alliance: 0, peace: 0, battle: 0, sanction: 0 };
  for (let i = 1; i <= 2400; i++) {
    tickMonth(world);
    for (const entry of world.records.worldLog) {
      if (counts[entry.kind] === undefined) continue;
      const key = [entry.kind, entry.tick, entry.actor, entry.target, entry.warId, entry.month].join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      counts[entry.kind] += 1;
      if (entry.kind === 'declaration') {
        assert.ok(casusSum(entry) >= 0.4, `declaration without casus belli at tick ${entry.tick}`);
      }
      if (entry.kind === 'declaration' || entry.kind === 'peace' || entry.kind === 'battle') {
        assert.ok(typeof entry.actor === 'string' && typeof entry.target === 'string');
      }
      if (entry.kind === 'peace') {
        assert.ok(Array.isArray(entry.terms));
        assert.ok(entry.terms.every((term) => term !== 'territory'));
      }
    }
  }
  assert.ok(counts.declaration >= 20, `wars ${counts.declaration}`);
  assert.ok(counts.alliance >= 5, `alliances ${counts.alliance}`);
  assert.ok(counts.callup >= 3, `callups ${counts.callup}`);
  assert.equal(counts.peace > 0, true);
  assert.equal(assertInvariants(world), true);
  assert.equal(world.nations.Antarctica.navy, 0);
  assert.equal(Object.hasOwn(world, 'territories'), false);
  const json = encodeV6(world);
  assert.equal(json.includes('"territories"'), false);
  assert.equal(/"score":(null|NaN)/.test(json), false);
});

test('§11: world bulletins and log entries cite live ids', () => {
  const world = fresh();
  tickMonth(world);
  const bulletins = world.records.bulletins.filter((bulletin) => bulletin.source === 'world');
  assert.ok(bulletins.length > 0, 'no world bulletins surfaced for the player');
  for (const bulletin of bulletins) {
    assert.ok(Object.hasOwn(world.nations, bulletin.target));
    for (const ref of bulletin.refs) assert.ok(Object.hasOwn(world.nations, ref));
    assert.ok(['declaration', 'callup', 'battle', 'peace', 'sanction', 'alliance'].includes(bulletin.kind));
  }
  const last = world.records.worldLog[world.records.worldLog.length - 1];
  assert.equal(typeof last.tick, 'number');
  assert.equal(typeof last.kind, 'string');
});

test('G11: no date-keyed events and 18xx literals limited to 1804', () => {
  const directory = fileURLToPath(new URL('../../src/engine/', import.meta.url));
  for (const file of readdirSync(directory).filter((name) => name.endsWith('.js'))) {
    const source = readFileSync(`${directory}${file}`, 'utf8');
    assert.equal(/EVENTS|SCRIPTED/.test(source), false, `${file} has terminal script tables`);
    for (const match of source.matchAll(/\b18\d{2}\b/g)) {
      assert.equal(match[0], '1804', `${file} contains dated literal ${match[0]}`);
    }
  }
});
