import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../../src/engine/state.js';
import { tickMonth } from '../../src/engine/tick.js';

// Spec 016 §11 G10 (amends 015 G8): the full tick now also carries the trade network
// (top-of-tick flows, prices, blockade snapshot). Envelope: 9 s / 100 ms p95
// (non-refresh months) / 250 ms refresh (the 332x332 ranking only runs on refresh
// ticks, so it is gated separately).

function percentile(values, q) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(q * (sorted.length - 1))];
}

test('G10: 100 ticks complete in under 9 seconds', () => {
  const world = createWorld({ seed: 1804, year: 1804, month: 2 });
  const started = performance.now();
  for (let i = 0; i < 100; i++) tickMonth(world);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 9000, `100 ticks took ${elapsed.toFixed(1)} ms`);
});

test('G10: warm p95 stays under 100 ms and each refresh month under 250 ms', () => {
  const world = createWorld({ seed: 1804, year: 1804, month: 2 });
  for (let i = 0; i < 15; i++) tickMonth(world);
  const samples = [];
  const refreshSamples = [];
  for (let i = 0; i < 100; i++) {
    const started = performance.now();
    tickMonth(world);
    const elapsed = performance.now() - started;
    if (world.clock.tick % 12 === 0) refreshSamples.push(elapsed);
    else samples.push(elapsed);
  }
  const p95 = percentile(samples, 0.95);
  const warmMax = Math.max(...samples);
  const refreshMax = refreshSamples.length > 0 ? Math.max(...refreshSamples) : 0;
  console.log(
    `first tick ${samples[0].toFixed(1)} ms (JIT, logged only), warm max ${warmMax.toFixed(
      2,
    )} ms, refresh max ${refreshMax.toFixed(1)} ms (logged)`,
  );
  assert.ok(p95 < 100, `warm p95 tick took ${p95.toFixed(3)} ms`);
  assert.ok(refreshSamples.length > 0, 'the 100-tick window must contain a refresh month');
  assert.ok(refreshMax < 250, `refresh month took ${refreshMax.toFixed(1)} ms`);
});
