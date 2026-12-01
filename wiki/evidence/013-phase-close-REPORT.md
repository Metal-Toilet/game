# Spec 013 — phase-close report

Repo `/home/henry/sheets` · 2026-11-27 · independent tester (read-only; scratch `/tmp/opencode/qa-013-phase/`)

## Verdict

**CLEAN.** `npm run verify` exit 0 (17/17), `npm run qa:grid` exit 0 (G4/G2/G3/G5), published artifact == dist, offline smoke 0 external requests.

## Gate results

| Gate                | Measured                                                                                                                                                                                                                                                                           | Result |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| G1 entities         | 333 ids = 204 fiscal polities + 129 non-fiscal nations, exact/sorted, 0 dupes; provenance 24 curated / 309 prior / 0 assumption; Antarctica pop/output/revenue/expense/debt 0, classes sum 100                                                                                     | PASS   |
| G2 determinism      | hashes t1 `424732241`, t12 `3188792369`, t120 `1761588086`; save→load→1 tick equals direct 13-tick `144041158`; clocks `{1805,2}`, `{1814,2}`                                                                                                                                      | PASS   |
| G3 state invariants | 0 errors at t=0/1/12/120/1200/2400: finite, non-negative stocks, indices 0–100, confidence 0–1, class sums exactly 100, all numerics 6 dp                                                                                                                                          | PASS   |
| G4 persistence      | exact `decodeV3(encodeV3(w))` at t=0/12/2400; v2 @1850-07 migrates with tick 0, prior 333/0.4, `legacyUi`, debt rule; bad version/JSON rejected; save 146,504 B = 143.1 KiB @1804 (159.4 KiB @t2400)                                                                               | PASS   |
| G5 performance      | 100 ticks 13.46–14.93 ms (<1 s); p95 0.164–0.221 ms (<5 ms)                                                                                                                                                                                                                        | PASS   |
| G6 calibration      | fixture 15/15 exact incl. gdp+classes; spec table 15/15; checks 1–9 pass (check 8: UK 0.011311 > Qing 0.004876 > Russia 0.004240); 12 curated @0.7 + 3 prior @0.4; soft band p10 58.17 / p90 71.60 range 13.43 logged                                                              | PASS   |
| G7 regression       | `npm run verify` 220.65 s: check ✓, format ✓, Playwright **17/17** (4 map / 8 shell / 3 state / 2 grid), grid G3 ownerAt median 0.50 ms; `playwright test --list` 17 tests / 4 files, no `*.test.js`                                                                               | PASS   |
| G8 evidence         | this report + `013-spec-attack-REPORT.md`                                                                                                                                                                                                                                          | PASS   |
| G9 fiscal dynamics  | debt ratio 1.0047 / 3.0000000000000004 (+4.44e-16, within 1e-9) / 1.5801 at t=1/120/2400; ceiling share 9.72% (47,380/487,200); zero-revenue fiscal exactly `['Antarctica']`; capacity floor 19.5 min → 24.5 @t2400; 120-tick flips 4/24,480 = 0.016%; max Δexpense/expense 0.0299 | PASS   |

## Pipeline / artifact

| Item                | Value                                                                                                                                                                                                                                                    |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run verify`    | exit 0, 220.65 s; build `unmatched modern country names: none`; offline smoke `externalRequests: 0`, countryCount 3264, advanced to April 1804                                                                                                           |
| `npm run qa:grid`   | exit 0, 51.19 s; G4 decode median 35.6 ms, first paint 917.1 ms, ownerAt×1000 **1.4 ms** (<5), counters 1/1/0 stable; G2 probes 29/29, random 1000/1000, coverage 332/333; G3 palette 66, border 0.03%, colour Δ≤1, IoU 0.999851; G5 modes 8/8, errors 0 |
| Published artifact  | root `index.html` == `dist/index.html`, sha256 `535cf7ee98dda8cd8c19c4664ac1ce64e3077b88119da4cf36428b11c428609a`, 917,744 B, mtime 21:04:56                                                                                                             |
| `src/world-data.js` | sha256 `57a276d940dd02dd8ccccca32764423717a74bd66e11e95823ae1bf9908cfdb5`, 811,032 B, byte-identical rebuild                                                                                                                                             |
| Servers             | 4173 free; pre-existing 4174 vite left as found                                                                                                                                                                                                          |

## Fix rounds

1. **Soft-band test compliance:** `tests/engine/anchors.test.js` hard-asserted the 2400-tick legitimacy band though §5.2 says logged/not auto-failed. Changed to log only; 34/34 engine tests, hard gates untouched.
2. **Grid timing flake:** the pre-existing dev-server `ownerAt < 5 ms` single-shot assertion failed twice in full verify (6.70/5.80 ms; 5.90/10.20 ms) under load, while the built artifact measured 3.5 ms and 013 medians were 0.4 ms post vs 1.1 ms pre. Hardened only `tests/grid.spec.js`: one warm-up + median of 5 spans, dev bound <10 ms; `scripts/qa/grid-built.mjs` keeps the strict `<5 ms` gate. Hardened grid run 2/2 (median 0.30 ms); final full run 17/17 (median 0.50 ms).

## Scope

Only `src/engine/**`, `tests/engine/**`, `src/main.js` (imports/extraction only), `package.json`, `playwright.config.js`, plus the authorised test hardening and docs. `src/world-data.js`, `dist/`, root `index.html` produced only by sanctioned scripts. No localStorage v3 writes; `world-atlas-v2` unchanged.

## Evidence

- Logs: `/tmp/opencode/qa-013-phase/{test-engine.log,verify-r3.log,qa-grid-r3.log,state-r3.out,tick-r3.out,verify.log,verify-rerun.log,grid-g3-retry.log,grid-file.log,ownerat-compare.log}`
- QA report: `/tmp/opencode/qa/grid/report.md`; screenshots `/tmp/opencode/qa/grid/{political-default,nation-hover,unowned-hover,europe-3x}.png`
- Spec: `wiki/specs/013-engine-core.md` · attack: `wiki/evidence/013-spec-attack-REPORT.md`

**Verdict: all gates PASS; spec 013 CLEAN and published.**
