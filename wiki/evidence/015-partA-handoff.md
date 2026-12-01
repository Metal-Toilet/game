# Spec 015 — part A handoff (interrupted)

> **Superseded 2026-11-28:** parts A/B/C are complete and 015 is CLEAN. See `wiki/evidence/015-phase-close-REPORT.md`.

**Date:** 2026-11-28 · **Spec:** `wiki/specs/015-security-coupling.md` (status: attacked, dispatchable) · **Stage:** part A implemented, tests partially migrated.

## Done

| Area                      | State                                                                                                                                                                                 |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/build-grid.cjs`  | cache schema 2; emits `GRID_META` (owners `{centroid, areaPx, coastalPx, region, domain}` + sparse `adjacency`, ≥ 8 px); embedded as `WORLD.gridMeta` (world-data now 840,267 B)      |
| `src/engine/relations.js` | pairIndex codec, flags, sparse store, `structural()` **with the ideology term restored**, drift (allied floor 31/55, client 10/45, war pin −30), claim seeding, seeded 1804 relations |
| `src/engine/state.js`     | v5 / engine 3: `relations`, `wars`, `records.worldLog`, nation `navy/recognition/warStatus/clientOf/diploCd`; seeded UK–France war (`theatres: []`) + worldLog declaration            |
| `src/engine/save.js`      | `encodeV5`/`decodeV5`, `projectV4`, deterministic `migrateV4`                                                                                                                         |
| Tests                     | `relations.test.js`, `save-v5.test.js` added; `index.js`/`package.json` updated                                                                                                       |

Measured: 120 domain roots (UK 23, France 23); 121 adjacency pairs; GRID_META 29,223 B; anchors UK–France −42.2, France–Habsburg −42.2, Russia–Ottoman −30.05, France–Spain −29.4 (seed 40), UK–Portugal −2.6 (seed 45); 3 pairs ≤ −40, 614 ≤ −20, 1,088 stored (|stance| ≥ 10); navy UK 67.37 (rank 1), France 51.40 (rank 4), landlocked 0, Antarctica 0; v5 675,922 B @1804 / 739,207 B @2004; migration byte-deterministic.

## Not done

1. `tests/engine/save.test.js` still calls `encodeV3` (9 refs) — migrate to v5 or `projectV4`.
2. `tests/engine/relations.test.js` has **1 failing assertion** (exact test not captured before the crash loop; run the file).
3. `tick.test.js`, `cabinet.test.js`, `state.test.js` may still assert v4/engine 2.
4. Full `npm run test:engine` has not been re-run green since the ideology term was restored.
5. Part B (`war.js` + `war.test.js`) and part C (`diplomacy.js`, `world.js`, `tick.js` step 6, `bulletins.js`, `index.js`, tests) not started.
6. Playwright / build / `qa:grid` not run for 015.

## Next session, in order

1. `node --test tests/engine/relations.test.js` → fix the failing assertion without weakening the pinned anchors.
2. Migrate the v4-era tests to v5/engine 3 (`save.test.js`, `tick.test.js`, `cabinet.test.js`, `state.test.js`).
3. `npm run test:engine && npm run check && npm run format:check` → green.
4. Dispatch B: `war.js` (lazy theatre derivation, fronts, termination, terms), `war.test.js` (spec §8).
5. Dispatch C: `diplomacy.js` (budget/scoring/acceptance/call-up), `world.js` step 6, `tick.js`, `bulletins.js` world kinds, `index.js`, `diplomacy.test.js`, `world.test.js`.
6. Tester G1–G11; phase close = `npm run test:engine` + `npm run verify` + `npm run qa:grid`; archive `015-phase-close-REPORT.md`.

## Pins that must not drift

- 333 ids; 332 can fight (`pop > 0`, not `unexplored`).
- Sparse relations `|stance| ≥ 10`; absent default `{stance:0, trust:35, flags:0}`.
- Seed: UK–France war (`rivalry + trade_dispute`), France–Spain and UK–Portugal alliances.
- No territorial term; G5 asserts owner/political PNG hashes unchanged.
- G6: UK–France ≤ −40 at t=0 and t=36; France–Spain and UK–Portugal ≥ 31; Russia–Ottoman ≤ −20; navy anchors.
- G7: seeded war's log entry is seeded, not cleared.

## Operational note

The session crashed several times under long full-suite runs + multiple large subagents. Use targeted test files while iterating; run the full engine suite once per milestone. The free Flash endpoint was capped twice; use paid `opencode-go/deepseek-v4.1-flash` for multi-file dispatches.
