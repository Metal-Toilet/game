import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../../src/engine/state.js';
import { tickMonth } from '../../src/engine/tick.js';
import { profileAt } from '../../src/engine/profiles.js';
import { round6 } from '../../src/engine/util.js';
import { ANCHORS, entryOf, fixture, fiscalIds, revenuePerHead } from './helpers.js';

const profiles = fixture().profiles;
const world = createWorld({ seed: 1804, year: 1804, month: 2 });

function n(id) {
  return world.nations[id];
}

function percentile(values, q) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(q * (sorted.length - 1))];
}

test('G6: fixture records the pre-move main.js hash and all 15 anchors', () => {
  const meta = fixture().meta;
  assert.equal(meta.year, 1804);
  assert.match(meta.mainJsSha256, /^[0-9a-f]{64}$/);
  assert.deepEqual(Object.keys(profiles), ANCHORS);
});

test('G6: golden 1804 profile table matches the pre-move fixture exactly', () => {
  for (const name of ANCHORS) {
    const expected = profiles[name];
    const profile = profileAt(name, entryOf(name), 1804);
    for (const field of ['pop', 'dev', 'urban', 'literacy', 'gdp', 'capacity', 'legitimacy']) {
      assert.equal(round6(profile[field]), expected[field], `${name}.${field}`);
    }
    assert.equal(profile.archetype, expected.archetype, `${name}.archetype`);
    for (const key of Object.keys(expected.classes)) {
      assert.equal(round6(profile.classes[key]), expected.classes[key], `${name}.classes.${key}`);
    }
  }
});

test('G6: checks 1-3 (population and development ordinals at t=0)', () => {
  assert.ok(n('Qing Empire').pop > n('Russian Empire').pop);
  assert.ok(n('Russian Empire').pop > n('France').pop);
  assert.ok(n('France').pop > n('United Kingdom').pop);
  assert.ok(n('United Kingdom').pop > n('United States').pop);
  assert.ok(n('United States').pop > n('Haiti').pop);

  assert.ok(n('Qing Empire').pop > n('Tokugawa Japan').pop);
  assert.ok(n('Tokugawa Japan').pop > n('Ottoman Empire').pop);
  assert.ok(n('Ottoman Empire').pop > n('Brazil').pop);

  assert.ok(n('United Kingdom').dev > n('France').dev);
  assert.ok(n('France').dev > n('Russian Empire').dev);
  assert.ok(n('Russian Empire').dev > n('Qing Empire').dev);
});

test('G6: checks 4-7 (development, urban, literacy, coerced share)', () => {
  assert.ok(n('United Kingdom').dev > n('United States').dev);
  assert.ok(n('United States').dev > n('Haiti').dev);

  assert.ok(n('United Kingdom').urban > n('France').urban);
  assert.ok(n('France').urban > n('Qing Empire').urban);

  assert.ok(n('United Kingdom').literacy > n('France').literacy);
  assert.ok(n('France').literacy > n('Qing Empire').literacy);
  assert.ok(n('Qing Empire').literacy > n('Russian Empire').literacy);

  assert.ok(n('Brazil').classes.coerced > n('United States').classes.coerced);
  assert.ok(n('United States').classes.coerced > n('United Kingdom').classes.coerced);
});

test('G6: check 8 (revenue per head after 1 tick)', () => {
  const ticked = createWorld({ seed: 1804, year: 1804, month: 2 });
  tickMonth(ticked);
  assert.ok(revenuePerHead(ticked.nations['United Kingdom']) > revenuePerHead(ticked.nations['Qing Empire']));
  assert.ok(
    revenuePerHead(ticked.nations['United Kingdom']) > revenuePerHead(ticked.nations['Russian Empire']),
  );
});

test('G6: check 9 (urban, literacy and output rise over 12 ticks)', () => {
  const ticked = createWorld({ seed: 1804, year: 1804, month: 2 });
  for (let i = 0; i < 12; i++) tickMonth(ticked);
  for (const id of Object.keys(world.nations)) {
    const before = world.nations[id];
    const after = ticked.nations[id];
    if (before.kind === 'unexplored' || before.pop <= 0) continue;
    if (before.urban < before.dev) assert.ok(after.urban > before.urban, `${id} urban did not rise`);
    if (before.literacy < 100 && before.capacity > 0) {
      assert.ok(after.literacy > before.literacy, `${id} literacy did not rise`);
    }
    assert.ok(after.output > before.output, `${id} output did not rise`);
  }
});

test('G6: soft band - fiscal legitimacy p10-p90 range at 2400 ticks', () => {
  const ticked = createWorld({ seed: 1804, year: 1804, month: 2 });
  for (let i = 0; i < 2400; i++) tickMonth(ticked);
  const values = fiscalIds(ticked).map((id) => ticked.nations[id].legitimacy);
  const p10 = percentile(values, 0.1);
  const p90 = percentile(values, 0.9);
  const range = p90 - p10;
  console.log(
    `soft band: fiscal legitimacy p10 ${p10.toFixed(2)} p90 ${p90.toFixed(2)} range ${range.toFixed(2)}`,
  );
  // Soft plausibility band (spec 013 §5.2): logged, not auto-failed.
  console.log(`soft band: legitimacy range ${range.toFixed(2)} ${range >= 10 ? 'within' : 'below'} 10`);
});
