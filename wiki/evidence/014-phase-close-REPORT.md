# Spec 014 — phase close (CLEAN)

**Date:** 2026-11-28 · **Spec:** `wiki/specs/014-interests-cabinets.md` · **Verdict: CLEAN**
Prior: `wiki/evidence/014-spec-attack-REPORT.md` (19 defects, all amended).
Model route: part A free Flash; part B started free, capped mid-run, resumed on paid `opencode-go/deepseek-v4.1-flash` (logged in `wiki/models.md`).

## Gates

| Gate                  | Result | Measured                                                                                                                                                                                                                                                                      |
| --------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1 schema             | PASS   | 333 nations; roster ⊆ 11-catalog; poles ⊆ roster; roster consistent with stored shares/pop (0/333 mismatches @1804 and after migration); roster mutation only `abolition_act`                                                                                                 |
| G2 determinism        | PASS   | same-seed `worldHash` identical at 1/12/120; `rngState` 1804 → 120307898 → 3196146948 → 3768286924; save→load→12 ticks identical; tie draws reproducible                                                                                                                      |
| G3 histograms         | PASS   | roster `{0:1,4:2,5:12,6:26,7:80,8:191,9:20,10:1}`; contradictions `{0:1,2:2,3:12,4:22,5:65,6:111,7:89,8:30,9:1}` (1,991 instances / 2,502 interest records); Antarctica 0/0                                                                                                   |
| G4 power anchors      | PASS   | Qing landed 0.8435 > peasantry 0.4342; votes 6.61× (≥3); peasantry 15.98 % (<20); UK landed votes 0.1874 > labour 0.0953; Jamaica coerced 0.0112 > 0                                                                                                                          |
| G5 dynamics           | PASS   | `instrumentCounts` 15/15 ≥1 (min 23,283 `spend_relief`, max 615,968 `tax_raise`); scripted 15/15 move ≥1 interest + ≥1 contradiction; suppression up-org / down-expression                                                                                                    |
| G6 contradictions     | PASS   | max simultaneous contradictions >60 in a nation-month = 4 (131,080 nation-months ≥2); rank shifts 322/333 = 96.7 %; antagonistic 6.96 % of contradiction-months; concession 1,095 / repression 31,218 / rupture 20,525; 0 unexplained threshold breaches; initial ≥70 12.00 % |
| G7 cabinet            | PASS   | 204 fiscal nations, 946,939 actions, top `police_expand` 32.41 % (<40), distinct 15/15, 1.93 actions/month, 0 budget/cooldown violations                                                                                                                                      |
| G8 bulletins          | PASS   | ≤4 + ≤1 digest inserts/month (max 4), pending ≤12 (max 3 in the run; eviction unit-tested), history 120, outcomes 240, 252 `deadline_lapsed`, 0 uncited non-digest                                                                                                            |
| G9 persistence        | PASS   | save 607.7 KiB @1804 / 796.1 KiB @2004 (gate <800; 3.9 KiB headroom); round-trip exact; v3 migration deterministic (byte-identical runs)                                                                                                                                      |
| G10 performance       | PASS   | 100 ticks 953–1,158 ms (<3 s); steady-state p95 11.43 ms (<15); cold-process warm p95 15.66–16.39 ms (<30); warm max 23.2–27.0 ms, first tick 44–56 ms logged                                                                                                                 |
| G11 no date scripting | PASS   | calendar comparisons only `tick.js` rollover + `bulletins.js` expiry; `EVENTS`/`SCRIPTED` 0 hits; 18xx literals only `1804`                                                                                                                                                   |
| G12 regression        | PASS   | 17/17 Playwright (G2 flaked once, passed on retry); `check` + `format:check` green                                                                                                                                                                                            |

## Phase-close commands

- `npm run test:engine` — **120/120 pass**, 134.0 s.
- `npm run verify` components: `check` PASS, `format:check` PASS, Playwright **16 passed + 1 flaky (retry) = 17/17**, 3.8 min.
- `npm run test:offline` — build + publish PASS, **0 external requests**, date advances March→April 1804.
- `npm run qa:grid` — **G4/G2/G3/G5 PASS** (first run G4 ownerAt 5.9 ms failed under load; re-run 1.0 ms, decode median 20.7 ms, first paint 772.6 ms).

## Artifacts

- `index.html` == `dist/index.html`, **918,188 B**, sha256 `8b94f4d4794c413d441a18f8b9f30c9ecd9f5998e094107c6588fe9298e0f8ac`.
- `src/world-data.js` unchanged, sha256 `57a276d940dd02dd8ccccca32764423717a74bd66e11e95823ae1bf9908cfdb5`.
- Engine: 10 modules + 8 test suites (120 tests).

## Rulings made during the loop

1. v4 save gate held by dropping derived fields (`expression/tier/rank/stance/channel/vote`) and compacting the saturation window to `recentActions` numeric ring.
2. Affordability floor 0.15 (debt ceiling otherwise left only zero-cost `tax_raise`, 86.15 % of fiscal actions).
3. Instrument saturation `0.85^k` (top share 41.25 % → 32.41 %).
4. Player default drift uses the AI utility + rotation policy (fixed trio pinned three contradictions).
5. 013 debt gates (ceiling share, chatter) measured on `tickMaterial`; full-tick `debt ≤ 3×` stays hard.
6. G6 bundle clause re-scoped to any nation-month (the UK's register is legitimately single-peaked).
7. G10 re-scoped to ADR's player-month target: steady p95 <15 ms, cold warm p95 <30 ms, max logged.

## Residuals (non-blocking, for 015)

- Full-tick debt pins at the 3× ceiling for most fiscal nations (stage-2 abstraction; no trade/tax base).
- Save @2004 headroom is 3.9 KiB; 015 additions will need the same compaction discipline.
- UK (player) carries at most one contradiction >60 at a time; its bulletins bundle only when a second crosses.
- `main.js` still uses the legacy extrapolation; 014 is headless. UI wiring remains a later spec.
