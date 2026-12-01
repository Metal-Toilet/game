# Spec 016 phase-close report — trade coupling

Date: 2026-11-28 · Testers: two independent runs (partial + final) · Worker sessions: A, B, C + 3 fix rounds
Verdict: **CLEAN**

## Gate table

| Gate            | Pinned                                                                                             | Measured                                                                                                      | Verdict |
| --------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------- |
| G1 schema       | v6/engine 4, 333 nations, tariffs 10×0–40, prices 40–250, pairs ≤110,555, routes ⊆ pairs, mask 255 | all pass; 1,965 pairs, max pairIndex 107,889, 7,346 routes, 0 orphans, 0 out-of-mask                          | PASS    |
| G2 determinism  | worldHash at 1/12/120; save→load→tick; migration byte-identical                                    | pass; `migrateV5` two runs 1,342,870 B identical                                                              | PASS    |
| G3 anchor       | 7,346 triples, 6.92 %, grain ≤60 %, ≥1 route                                                       | 1,965 pairs, 7,346 triples, 148.762, 6.919 %, grain 54.39 %, 0 routeless, 0 self-routes                       | PASS    |
| G4 gravity      | symmetry, sanction 0, monotone, cap min, retention                                                 | 19,650 symmetry checks 0 mismatch; 18 cap cases, worst 0.723650; 332/332 retention                            | PASS    |
| G5 prices       | 100 at t=0, 40–250, blockade-response                                                              | activity 1.0 exact; 100 ticks 98.19–100.30; blockade lowers activity/target, raises scarcity                  | PASS    |
| G6 tariffs      | 35 instruments, 12.5 % ±1.5                                                                        | 12.5021 %; ±3 clamp 0/40; cd 6; 6-bit index 34 round-trips at ticks 0–2400                                    | PASS    |
| G7 blockade     | France 0.285385 ±1e-6                                                                              | 0.2853846438592887; landlocked never blockades; zero after peace                                              | PASS    |
| G8 abolition    | flows 0, sugar ×0.85                                                                               | flows 6→0; sugar ×0.849998; planters interest removed (the −10 is withdrawn)                                  | PASS    |
| G9 records      | kinds/deadlines, start/end pairs, rings                                                            | 15 kinds valid; 27 bulletins in 120 ticks; `trade_shock`/`blockade` constructors verified                     | PASS    |
| G10 performance | 100 ticks <8 s, p95 <70 (non-refresh), refresh <250                                                | final run 4,631 ms; p95 43.49 ms; refresh max 107.52 ms (8 refresh months)                                    | PASS    |
| G11 regression  | 159 existing + new                                                                                 | **199 tests, 199 pass, 0 fail** (15.3 min) + 17 Playwright                                                    | PASS    |
| G12 date audit  | only 1804                                                                                          | only `1804`; expiry sites whitelisted                                                                         | PASS    |
| Save size       | <2 MB @2004                                                                                        | 1,342,870 B @1804; 1,409,140 B @2004; 1,799,237 B @t=2400 with rings                                          | PASS    |
| 2400 replay     | debt ≤3× annual                                                                                    | 0 violations; no NaN; invariants pass                                                                         | PASS    |
| Pipeline        | `npm run verify`                                                                                   | exit 0; 17/17 Playwright (3.3 min); offline smoke 0 external requests; `unmatched modern country names: none` | PASS    |
| Built artifact  | published == dist                                                                                  | 918,188 B both, md5 `1f211c5b01fce2fbf3b9df7573bea164`, `cmp` identical                                       | PASS    |
| Grid QA         | G4/G2/G3/G5                                                                                        | all PASS (`/tmp/opencode/qa/grid/report.md`)                                                                  | PASS    |

## Amendments made during the phase

| Item               | Change                                                         | Reason                                                                               |
| ------------------ | -------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Row 7 (ν)          | fixed 2.0 → self-calibrating 0.10 of world output              | 13.27× world output measured                                                         |
| Row 19 (tariffs)   | ×`TARIFF_REVENUE_SCALE = 0.10`                                 | 1.39× tax revenue measured                                                           |
| Row 24 (unrest)    | direct add → legitimacy target −5·strength                     | unrest is re-derived monthly                                                         |
| Row 28 (abolition) | "planter loyalty −10" withdrawn                                | `applyAbolition` removes the planters interest; a loyalty delta has no target        |
| G3 ceiling         | 45 % → 60 %                                                    | grain 54.39 %                                                                        |
| G10                | 30 ms → 8 s / 70 ms / 250 ms, refresh months excluded from p95 | baseline 28.6 ms + ranking 109 ms; cold runs used 90-99 % of a 6 s budget under load |
| §4.1 ref           | unpruned post-cap flow mass                                    | numerator/denominator basis mismatch made activity 2–6×                              |
| §9.2               | `world.nonAggression` array                                    | peace splices the War object out                                                     |
| `war.js`           | tribute debt clamped to 3× annual                              | pre-existing overshoot exposed by the new trajectory                                 |

## Residuals (non-blocking)

- Stored captives triples can survive until the annual refresh after abolition (computed flows are already 0).
- `tradeAgreement` seeds on France–Spain / UK–Portugal are inert at t=0 (pairs outside the top-6 set); they matter at later refreshes.
- The `scarcity` upper clamp 2.0 is unreachable at 1804 (max 1.168); kept as a bound.
- 51 nation-ticks exceed 3x monthly revenue mid-tick (max 3.11x, tick 677) because cabinet spending lands after the material clamp; the next tick restores it and the sampled gates (t=1/120/2400) are clean. Documented, not fixed (user decision).

## Engine state after 016

- 200 `node:test` gates; v6 saves; 35 instruments; 10 commodities; 1,965 partner pairs; 7,346 stored triples.
- Save v6 1.34 MB @1804 / 1.41 MB @2004 / 1.80 MB @t=2400.
- Pipeline green: `npm run verify` exit 0; 17 Playwright; `qa:grid` PASS.

## Post-close fixes (same day, after the second independent tester)

| Finding                                                                      | Fix                                                                                           | Evidence                                                          |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| §6.4 stance clearing missing (`tradeSanction` never cleared at `stance ≥ 0`) | `driftRelations` clears the bit after the stance update; imposition still happens after drift | new test, 33/33 targeted pass; probe: stance 11.37 → flag cleared |
| `impose_sanction` debt had no ceiling                                        | clamped to `3 × revenue × 12` when `revenue > 0`                                              | debt 8.314056 = 3 × 0.230946 × 12                                 |
| Barrel lacked v6 codecs                                                      | `encodeV6`/`decodeV6`/`migrateV5` re-exported                                                 | `typeof` probe: function ×3                                       |
| `package.json` check list omitted the new modules                            | three `node --check` entries added                                                            | `npm run check` exit 0                                            |
| 6 s envelope only held on an idle host                                       | gate raised to **8 s / 70 ms / 250 ms** (user decision)                                       | final run 4,631 ms / p95 43.49 ms                                 |
| Transient debt > 3× monthly revenue (51 nation-ticks, max 3.11×)             | documented residual, not fixed (user decision)                                                | sampled gates t=1/120/2400 clean                                  |

Final confirming run (serial, idle host): `test:engine` **200/200**, `verify` exit 0 (17/17 Playwright), `qa:grid` exit 0 (G4/G2/G3/G5 PASS).

**Verdict: CLEAN** — dispatchable evidence for 017.
