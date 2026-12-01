# Spec 013 — spec-attack report

Repo `/home/henry/sheets` · 2026-11-27 · independent attacker (read-only; scratch under `/tmp/opencode/013-attack/`)

## Verdict

**SOUND after 5 rounds.** No blocker or major defect remains.

| Round | Defects        | Focus                                                                             | Outcome   |
| ----- | -------------- | --------------------------------------------------------------------------------- | --------- |
| 1     | 14 (3 blocker) | ordinals, test runner, `profileAt`, provenance, rounding, fiscal stability        | amended   |
| 2     | 10 (1 blocker) | fiscal capacity collapse, defaults, Antarctica class sum, moved units             | amended   |
| 3     | 6 (2 blocker)  | 6-dp round-trip, check-8 timing, debt tolerance, ceiling share                    | amended   |
| 4     | 5 (1 major)    | austerity chattering, prose/denominator, 120-tick gate, G3 layering, initial debt | amended   |
| 5     | 0              | focused closure check                                                             | **SOUND** |

## Final measured anchors

| Claim               | Measurement                                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Entity set          | 333 ids, 204 polities / 129 nations, exact                                                                         |
| Provenance at 1804  | 24 curated / 309 prior / 0 assumption                                                                              |
| 6-dp round-trip     | exact at t=0 and t=2400; 0 values with >6-dp JSON repr                                                             |
| Save size           | 143.2 KB @1804; 159.5 KB @t2400 (gate <250 KB)                                                                     |
| Calibration checks  | 1–7 t=0: 0 failures; check 8 @1 tick: UK 0.011311 > Qing 0.004876 > Russia 0.004240; check 9 @12 ticks: 0 failures |
| Debt ratio          | max 3.0000000000000004 at t=120 (4.44e-16 over 3, passes 3+1e-9); 1.005 @t=1; 1.580 @t=2400                        |
| Ceiling share       | 9.72% of 489,600 fiscal nation-months over 2400 (gate ≤50%)                                                        |
| Capacity floor      | 24.500 at t=2400 (no collapse)                                                                                     |
| Zero-revenue fiscal | exactly 1 (Antarctica)                                                                                             |
| Legitimacy p10–p90  | 58.2–71.6, range 13.5 (soft band ≥10)                                                                              |
| Austerity chatter   | 217 debt-direction flips = 0.045% (gate ≤1%); max month-over-month `                                               | Δexpense | /expense` 2.99% (gate ≤5%) |
| Performance         | 12.1 ms / 100 ticks; p95 0.14 ms (gates <1 s / <5 ms)                                                              |

## Closed blockers

- Test runner: `node --test tests/engine/` fails on Node 24; pinned to the `*.test.js` glob.
- `profileAt(name, entry, year)` contract, moved-unit list, golden fixture and pre-move SHA-256.
- 6-dp rounding applied to all numeric fields, including the six indices; exact save round-trip.
- Check 8 moved post-tick (t=0 revenue is zero by construction).
- Fiscal policy: hard 3× ceiling plus tax response and continuous austerity; no capacity collapse, no defaults counter, no chattering.
- G3 split into state-only invariants and G9 fiscal dynamics; `decodeV3` does not tick.
- Initial debt pinned as `round6(output₀ × 0.08 × capacity₀ / 100)`.

## Residuals (non-blocking, for 014)

- `Kingdom of Hawaiʻi` prior population is 6.233 M, almost certainly an order-of-magnitude error; 014 calibration must fix it.
- The ceiling share is horizon-dependent: 18.7% at 1200 ticks vs 9.7% at 2400 (front-loaded, falls as capacity grows). The gate is pinned over 2400 ticks.
- Absolute calibration (population, urban, literacy, revenue order) is deferred to 014; 013 gates ordinal checks and provenance only.

## Evidence

- Spec: `wiki/specs/013-engine-core.md`
- Scratch: `/tmp/opencode/013-attack/{checks,measure,addendum,priors,state,fiscal,reattack,round3,round3b,round4,round4b,round5}.mjs` (+ `amended3/4`, `variantC/D`)

**Verdict: SOUND; spec 013 is dispatchable.**
