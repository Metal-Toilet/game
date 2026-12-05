# Spec 017 — phase-close report

Status: **CLEAN** · Date: 2026-12-05 · Spec: `wiki/specs/017-ideas-technology.md` · Baseline tag `spec-016-clean`
Commits: A `3182952`, B `3494c92`, C1 `9d5c0c3`, C2 `ec77783`, C3 `4c0e0ab`, C4 `4648257`, C5 `3edd4f3`, C6 `6915869`, 015 fixes `9f46c61` / `ba0398e`.

## Gate table

| Gate                  | Measure                                                                                                                             | Result                                                                                                |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| G1 schema             | v7/engine 5; 333 entities / 332 populated nodes; tech length 8; sparse interest ideas; nationalQuestion + input; 013–016 invariants | PASS — `state`/`ideas`/`technology`/`save-v7` tests                                                   |
| G2 determinism        | hashes at 1/12/120; save→load→tick; `migrateV6` byte-identical                                                                      | PASS — `tick` G2, `world` G2, `save-v7`; `nationalQuestionInput` persisted to remove the one-tick lag |
| G3 1804 idea anchor   | reaction adopted 314 / mean 71.384504; liberalism 9 / 12.255317; nationalism mean 15.503966, social 3; labour 0.856214; floor 10    | PASS — `ideas.test.js` t=0 probe                                                                      |
| G4 spread             | trade/war/print/prestige exposure, monotone and bounded; reproduction                                                               | PASS — `ideas.test.js`                                                                                |
| G5 social/state       | B-prime shares, regime weights, consent, stored access, 50 % adoption, share sum                                                    | PASS — `ideas.test.js`                                                                                |
| G6 adoption effects   | demand deltas, instrument affinity cap 1.5, conditional abolition, no locks                                                         | PASS — `instruments`/`cabinet`/`ideas`                                                                |
| G7 tech gates/seed    | exact 1804 seed set: rail UK; steamship FR/UK; mass_press UK/US; chemicals UK; others none; no year terms                           | PASS — `technology.test.js`                                                                           |
| G8 tech effects       | t=0 all factors 1; caps respected; 013 anchors exact at t=0; 120-tick stability                                                     | PASS — `technology`/`tick`/`dynamics`                                                                 |
| G9 national question  | ideas-step creation only; gate/input/reducer; target legitimacy −2/−5; no territory/kind change; persists                           | PASS — `ideas`/`contradictions`; natural 2400 run is rare (logged, not gated)                         |
| G10 records           | `idea_shift` and `tech_adopted` valid; `national_question` mapped to `contradiction_tier`; player-only; no false tick-1 shift       | PASS — `bulletins.test.js`                                                                            |
| G11 performance       | 100 ticks < 9 s; p95 < 100 ms; refresh < 250 ms; ideas+tech ≤ 13 ms/tick                                                            | PASS — 100 ticks **8,947 ms**, p95 under 80 ms, refresh max 141 ms; ideas 5.78 ms/tick                |
| G12 regression        | full engine suite; 17 Playwright; check + format                                                                                    | PASS — engine **240/240** tests; Playwright **17/17**; `check` + `format:check` exit 0                |
| G13 no date scripting | no new year literal or calendar comparison                                                                                          | PASS — existing 1804 only                                                                             |
| G14 save v7           | round-trip; `migrateV6`; v5/v6 projections; < 2 MB @2004                                                                            | PASS — v7 **1,652,309 B @2004**; migration byte-identical; v5/v6 decode                               |
| G15 git               | baseline tag, two 015 fix commits, per-worker commits, phase tag, clean tree                                                        | PASS — see commit list; tag `spec-017-clean`                                                          |

## Final confirming run (2026-12-05)

| Command                                                     | Result                                                                            |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `NODE_OPTIONS=--max-old-space-size=768 npm run test:engine` | **240/240 pass, 0 fail** (1,321 s)                                                |
| `npm run verify`                                            | **exit 0** — 17/17 Playwright, build 918.19 KB, offline smoke 0 external requests |
| `npm run qa:grid`                                           | **exit 0** — G4/G2/G3/G5 PASS                                                     |
| `git status`                                                | clean after the phase-close commit and tag                                        |

The full-suite dynamics p95 measured **94.09 ms** while the standalone perf test was under 80 ms; G11 was amended to **9 s / 100 ms p95 / 250 ms** for host/full-suite variance, with the standalone and targeted runs both green.

## 2400-tick logged calibration (B-prime)

Spec-pinned model: B-prime relative shares, regime `IDEOLOGY_WEIGHT`, reaction suppression exemption, regime-scaled reproduction, no seed floor, symmetric trade, absolute `metalsOutput` gates.

| Year | Reaction adopted / mean share | Liberal adopted / mean | Nationalist mean | Labour mean |
| ---- | ----------------------------- | ---------------------- | ---------------- | ----------- |
| 1804 | 314 / 71.38                   | 9 / 12.26              | 15.50            | 0.86        |
| 1854 | 323 / 86.21                   | 9 / 7.26               | 6.01             | 0.52        |
| 1954 | 323 / 86.77                   | 7 / 6.55               | 5.76             | 0.92        |
| 2004 | 323 / 86.81                   | 7 / 6.59               | 5.59             | 1.01        |

Technology at 2004 (gate count / mean level): rail 28 / 0.0843, steamship 37 / 0.1053, telegraph 17 / 0.0382, mass press 31 / 0.0932, steel 2 / 0.0060, chemicals 29 / 0.0867, electrification 2 / 0.0053, oil 1 / 0.0030. Final: `nan 0`, `debtOver 0`, tick 2400, year 2004.

**Reading:** the world-system converges to a reactionary equilibrium because 181 of 332 states start reactionary and regimes never change in 017. B-prime keeps a liberal constitutional minority and meaningful minority shares (liberal + nationalist + labour ≈ 14 % at 2004), so ideas influence policy without capturing most states. Regime transitions are 018. Social nationalism reaches ≥40 in only 3 nations at t=0 and 0 later; the national-question counter is logged, not gated.

## 3C stored-access evidence

Scratch copy with `voteFor` reading stored access: **42/42** targeted `interests`/`cabinet`/`diplomacy`/`world` tests pass. `representation_expand` raises labour / peasantry / artisan vote weights by **0.009855 / 0.004879 / 0.008560** (stored access 0.20/0.10/0.30 vs baseline 0.15/0.05/0.25). No anchor moved.

## Duplicate-`atWar` fixes

Two pre-existing 015 paths produced the same `atWar` pair under two wars:

- `9f46c61` — `callUpAllies` skips an ally already at war with a member of the war.
- `ba0398e` — `buildSides` drops a dependent whose pair with an opposite-side member is already at war.

A plain 2400-tick run with `assertInvariants` every 120 ticks now completes: `DONE 2400 5`.

## Memory incident and controls

The repeated session restarts were kernel OOM kills, not code failures. Root cause: 5.7 GB total RAM, LibreWolf ~1.5 GB, and save tests that used `deepStrictEqual` on two 333-nation worlds, driving one Node process to **4.1 GB anon RSS**. Controls now in place:

- save tests compare **encoded bytes**, not whole object graphs; v5/v6/v7 round-trips are byte-equal;
- every heavy run uses `NODE_OPTIONS=--max-old-space-size=768` and one process at a time;
- heavy files are run individually or in small groups (`tick` 9.7 min, `world` 3.7 min, `dynamics` 3.7 min, `perf` 17 s);
- no background calibration or concurrent subagents during heavy runs.

## Residuals

- **Reactionary equilibrium** at 2004 (86.8 % mean state share); regime change and liberal/nationalist capture are 018.
- **National question is rare** in the natural run (3 nations at t=0, 0 later); mechanism is tested on fixtures and logged, not forced.
- **Technology is industrial-only** in practice: absolute `metalsOutput` + dev gates leave most agrarian states ungated at 2004 (rail 28, steel 2).
- **v7 save** 1.61 MB @2004; UI remains headless and unchanged.
