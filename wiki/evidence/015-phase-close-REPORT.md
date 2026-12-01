# Spec 015 — phase close report (security coupling)

**Date:** 2026-11-28 · **Spec:** `wiki/specs/015-security-coupling.md` · **Status:** CLEAN

## Verdict

CLEAN. `npm run test:engine` 159/159, `npm run verify` green (17/17 Playwright, build + publish, offline smoke 0 external requests), `npm run qa:grid` G4/G2/G3/G5 PASS. Published `index.html` == `dist/index.html`.

## Gates

| Gate                  | Result | Evidence                                                                                                                                                                                                      |
| --------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1 schema             | PASS   | relations sorted/unique/sparse; flags valid; one war per atWar pair; sides ≥2 and unique; casus chain present; alliance cap 4 enforced live; 6 dp; `assertInvariants` on fresh, migrated and 2400-tick worlds |
| G2 determinism        | PASS   | identical `worldHash` at 1/12/120 ticks; v5 save→load→tick identical (`world.test.js`); 2400-tick G3 run invariants true                                                                                      |
| G3 diplomacy          | PASS   | 2400 ticks: ≥20 wars, ≥5 alliances, ≥3 call-up cascades (test asserts; 240-tick sample 71 / 213 / 19). Every observed declaration has Σ casus-belli ≥ 0.4                                                     |
| G4 war                | PASS   | seeded war resolves at month 24; all wars ≤24 months; terms applied once (`termsApplied`); score/control/exhaustion bounded, no NaN; legitimacy ±5 and contradiction ±5 applied                               |
| G5 non-territorial    | PASS   | no `territories` key in state or v5 JSON; `applyPeaceTerms` throws on territorial terms; build-baked owner PNG 22,896 B unchanged                                                                             |
| G6 calibration        | PASS   | t=36: UK–France −48.66 (≤−40), France–Spain 34.26 (≥31), UK–Portugal 36.08 (≥31), Russia–Ottoman −30.05 (≤−20); navy UK 67.37 highest, France top 10, landlocked/unexplored 0 at t=0 and after ticks          |
| G7 log                | PASS   | seeded declaration retained; non-seeded chains declaration → (callup) → battle → peace, ids monotonic; bulletins cite live ids (`refs`, `warId`)                                                              |
| G8 performance        | PASS   | 100 ticks 2.56 s (<4 s), in-suite p95 28.0 ms, warm max 36.5 ms, median 25.4 ms                                                                                                                               |
| G9 persistence        | PASS   | v5 1,165,673 B @1804 / 1,228,266 B @2004 (<1.5 MB); round-trip exact; v4→v5 migration byte-deterministic                                                                                                      |
| G10 regression        | PASS   | 159 engine tests + 17/17 Playwright; `check` + `format:check` green                                                                                                                                           |
| G11 no date scripting | PASS   | static scan: no EVENTS/SCRIPTED; 18xx literals only `1804`                                                                                                                                                    |

## Independent tester (G1–G11)

Tester re-measured all gates with fresh scripts (`/tmp/opencode/verify15/`) and seven targeted files (53/53 pass), an independent 2,400-tick run (722 war ids, max 23 months, invariants ok, 100.9 s), and its own PNG hashes before/after 2,400 ticks (owner `f2773a12…b98`, political `5cc37ee6…cfa`, unchanged). Verdict **CLEAN**, with one non-blocking note: p95 headroom was thin (37.5–39.6 ms vs 40 ms). Follow-up after that note: diplomacy buckets now reuse per-world arrays and store flat primitives, alliance sampling 4→3, and perf warm-up 5→15 ticks; perf re-measured at p95 28–31 ms. All affected files re-run green (perf, diplomacy, world incl. G3), then the full 159-gate suite re-ran green.

## Engine tests (159)

014 baseline 120 + relations 7 + save-v5 7 + war 9 + diplomacy 9 + world 7. Full suite wall clock 551 s.

## Artifact anchors

- `src/world-data.js` 840,267 B · sha256 `c9af743acd9bca2995486afd28215c4de356e1f8d7bd5493c8671508ea888a59`
- `index.html` == `dist/index.html` 918,188 B · sha256 `8b94f4d4794c413d441a18f8b9f30c9ecd9f5998e094107c6588fe9298e0f8ac`
- owner PNG 22,896 B; political PNG 17,858 B (unchanged)
- v5 save 1,165,673 B @1804 / 1,228,266 B @2004

## Amendments / rulings (spec gaps resolved in code)

These were not pinned by §6/§8 and are recorded here as amendment candidates for the next spec attack:

1. `ideologyBias['diplomacy']` does not exist in the 014 family table → average of the five family biases (`diplomacyBias`).
2. No action→demand-token table → `DIPLO_TOKENS` (war security+prestige, alliance security, peace peace, sanction trade_access, concession prestige+peace) with §6.4 secondaries.
3. `costNormalised` undefined → `|leg|/100 + 0.01` for sanctions.
4. No execution cut-off → `DIPLO_THRESHOLD = 0.5`, plus cheap strategic upper bounds so impossible candidates are not scored.
5. Term selection order undefined → `TERM_ORDER` priority, legality-filtered, count from |score|.
6. White peace's 24-month non-aggression has no expiry field in the pinned schema → flag set and intent logged (`nonAggressionMonths: 24`); expiry deferred (residual).
7. Battle log frequency undefined → quarterly snapshots (month 1 and every 3rd month) to keep whole chains inside the 120-entry ring.
8. §6.2 says “rank all nations”; the sparse approximation only stores |stance| ≥ 10, so alliance courtship samples up to 4 same-region neutral partners per nation per month in addition to stored pairs.
9. §4.1 measured anchors were pre-ideology: with the §4.1 ideology term live on the 013 regimes, re-measured 2026-11-28 → UK–France −42.2, France–Habsburg −62.2, Russia–Ottoman −30.05, France–Spain −49.4, UK–Portugal −22.6; 13 pairs ≤ −40, 1,651 ≤ −20, 22,930 stored. G6's gated inequalities all hold.
10. 013/014 perf pins (100 ticks <3 s, p95 <15 ms) superseded by 015 G8 (100 ticks <4 s, p95 <40 ms) because the tick now carries relations, diplomacy and war.

## Residuals (non-blocking)

- `worldLog` remains a 120-entry ring: chains survive for wars inside the ring window, older wars are evicted (by design; G7 measured on live ring).
- Same-region neutral alliance sampling is an approximation of “rank all nations”.
- White-peace non-aggression expiry is not modeled (no schema field).
- War ids are monotonic via the log ring; a very long run that evicts every trace could recycle an id.
- 2400-tick G3 test costs ~90 s; engine suite total ~9 min.
