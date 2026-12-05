# World Atlas — handoff

**Date:** 2026-11-28 · **Repo:** `/home/henry/sheets` · **Next agent:** start a fresh session and read this file + auto-loaded `AGENTS.md`.

## 0. TL;DR

- Map, UI shell, borders, grid ownership (011), workflow (012), **engine core (013)**, **interests/cabinets (014)**, **security coupling (015)** and **trade coupling (016)** and **ideas/technology (017) are CLEAN**.
- **333 entities**; **240 engine + 17 Playwright tests**; `npm run verify` + `npm run qa:grid` green; published == dist (918,188 B).
- **Engine is headless**: `src/engine/` ticks material + interests + contradictions + cabinets + bulletins + relations/diplomacy/alliances/war + trade/prices/tariffs/blockade/ideas/technology (stage 3 complete), but the UI still uses the legacy extrapolation and never calls it.
- **Next:** the stage-4 player layer (UI wiring + save/advance, save v7 consumers) and 018 regime transitions. 017 is CLEAN; its residuals are in `wiki/evidence/017-phase-close-REPORT.md`.
- **Phase close:** `npm run test:engine` + `npm run verify` + `npm run qa:grid`.

## 1. What the project is

A self-contained, offline historical simulation starting **March 1804**, intended to run through **2004** (endpoint discussion deferred). The map is an Imago/AuthaGraph-style world with 1804 political geometry, de facto nations, shaded relief, seamless rotated-tile panning, and a UI shell (atlas base, split workbench+dossier). The **headless engine stages 1–3 are built** (013 material state, 014 interests/cabinets, 015 relations/diplomacy/war); the UI is not wired to it yet, so the app still uses structural profiles + preview-only orders.

## 2. Current verified state

- **Map data:** 204 polities + 129 de facto nations = **333 entities**; 8 map modes; Antarctica present; 147-feature shaded relief.
- **Grid ownership (spec 011 CLEAN):** build-baked owner-id + political palette PNGs (1500×760) sampled per pixel; raster owners = the 204 polities only (nations stay SVG overlays); sea vs unowned land distinguished; `AtlasDebug.ownerAt/getGrid/gridStats` hooks; separate grid cache.
- **Engine core (spec 013 CLEAN):** `src/engine/` pure ESM; 333 entities (204 fiscal / 129 non-fiscal); deterministic monthly material tick; persistent state; seeded RNG; 34 original `node:test` gates. Headless only.
- **Interests/cabinets (spec 014 CLEAN):** variable 4–10 interest roster (11-entry catalog, share+absolute+institution predicates); positional power `pop^0.40 × share^0.85 × position × org`; cabinet votes filtered by institutional access; 10-entry contradiction register (2–9 per nation); 15 instruments with cooldowns/saturation; player default drift; player-only bulletins (pending 12, history 120); save v4 + v3 migration; **120 `node:test` gates**; G1–G12 green.
- **Security coupling (spec 015 CLEAN):** sparse relations (`|stance| ≥ 10`, 22,930 pairs at t=0), seeded rivalries/claims, drift + alliance/client floors, navy/recognition, separate diplomacy budget (5 actions, cooldowns, target scoring, acceptance), casus-belli chains, theatre derivation, monthly war resolution, non-territorial terms, call-up cascades, world log/bulletins, save v5 (1.17 MB @1804 / 1.23 MB @2004); **159 `node:test` gates**; G1–G11 green.
- **Trade coupling (spec 016 CLEAN):** 10 commodities; gravity routes (1,965 pairs, 7,346 stored triples, ν self-calibrated to a 6.92 % realised share); global price index + import-cover scarcity; 10 per-nation tariffs (35 instruments total, 6-bit `recentActions`); navy-ratio blockade (France 0.285385) and `tradeSanction` bit 128; abolition hook; `world.nonAggression` expiry; save v6 + v5 migration; **200 engine tests**; G1–G12 green.
- **Ideas & technology (spec 017 CLEAN):** 4 ideas × 4 routes, per-interest presence, B-prime relative state shares, regime weights, reaction suppression exemption, condition reproduction; 8 technologies with absolute metals gates and capped effects; national question; save v7 + `migrateV6`; v7 1.61 MB @2004; G1–G15 green.
- **Map interaction:** full-plane AuthaGraph tiling via 180°-rotated parity lattice (period 2W×2H); wrap-stable zoom/pan; dynamic tile window.
- **Labels:** static oceans + continents only; everything else on hover; collapsible legend (persists).
- **UI shell:** Atlas is the base layer; menu click opens **workbench | atlas | dossier** split by default; collapse → focus; close → base. Chronicle spans full width. Dossier is reference-only (5 tabs, Orders removed); workbench has decision queue + chronicle Open-desk.
- **Borders:** border-ink mesh removed; land clip; authored 1804 geometry for Russia/Qing/Denmark–Schleswig/Spanish viceroyalties; Poland overlay removed; Central European seams + Moldavia closed; North African regencies organic; Balkans/Anatolia overlay gaps closed; France metropolitan-only; French Guiana watertight against Brazil/Suriname.
- **Historical references:** Cliopatria v0.2.2 (CC BY 4.0) + OHM 1804 (CC0) vendored in `scripts/reference/`, used for IoU audit/adjudication only — never blind adoption.
- **Workflow:** static relief cache (~38 s → **0.66 s**), separate grid cache (cold 2.15–2.49 s; warm `npm run world` 0.95 s), reusable `scripts/qa/` harness, Playwright split 4 map / 8 shell / 3 state / 2 grid, fast fix loop + one-time phase close.
- **Pipeline:** 17/17 Playwright tests (4 map / 8 shell / 3 state / 2 grid) + 159/159 engine tests, `npm run verify` green, `npm run qa:grid` green (G4/G2/G3/G5), offline smoke 0 external requests, published `index.html` == `dist/index.html`.
- **Verification anchors:** 333 entities; 17 tests (4/8/3/2) + **240 engine tests**; 8 modes; 18 groups (17 used); `world-data.js` sha256 `c9af743acd9bca2995486afd28215c4de356e1f8d7bd5493c8671508ea888a59`, **840,267 B**; `index.html` == `dist` md5 `1f211c5b01fce2fbf3b9df7573bea164`, **918,188 B**; owner PNG **22,896 B**, political PNG **17,858 B**; engine save **v7 1,652,309 B @2004** (v6 1,409,140; v5 1,228,266); 100 ticks **8.95 s**, p95 **< 100 ms**, refresh max **141 ms** (gate 9 s / 100 ms); 1,965 trade pairs / 7,346 stored triples / 35 instruments / 8 technologies.

## 3. Next action — stage 3 second half or stage 4

015 and 016 are CLEAN. Choose one:

1. **017 ideas/technology** (ADR-006 stage 3 remainder): write the draft from `wiki/specs/017-ideas-technology.md` §0 (4 ideas × 4 routes, adoption effects, suppression floor 10, 8 technologies, save v7), then the mandatory spec-attack. Consumes the 016 seams: `routeShare`, `colonialExportShare`, `commodityOutput`, `scarcity`.
2. **Stage 4 player layer:** wire `src/engine/` state/save/advance into the UI (the app still uses the legacy extrapolation), player orders, save/load UI. The barrel now exports `encodeV6`/`decodeV6`/`migrateV5`.

Operational note: the engine suite is heavy (tick ≈ 9.7 min, world/dynamics ≈ 3.7 min each). Run heavy files one at a time with `NODE_OPTIONS=--max-old-space-size=768`; save tests compare encoded bytes, not whole worlds. The repeated session restarts in this phase were kernel OOM kills caused by whole-world `deepStrictEqual` diffs (4.1 GB RSS), not code failures. Keep one heavy process at a time and the browser closed.

## 4. Engine design reference (stage 3 complete)

Stage 1 (built): one monthly tick for all 333 entities; persistent v3 state; material equations; 6-dp save; seeded RNG; 15 anchors; G1–G9. Stage 2 (built, spec 014): variable interests (power/access/legal/organisation/demand/loyalty/stance), contradiction state machines (rank shifts, overdetermined crises, emergent outcomes), cabinet AI (vote-weighted + ideology bias + rotation/saturation), 15 instruments, bulletins. Stage 3 security half (built, spec 015): sparse relations/drift, diplomacy budget, alliances/call-up cascades, casus belli, theatres, war resolution, non-territorial terms, world log. Stage 3 trade half (built, spec 016): 10 commodities, gravity routes, prices + import-cover scarcity, 10 tariffs (35 instruments), navy-ratio blockade, sanctions, abolition hook, 24-month non-aggression expiry. Next: ideas/technology (017), then the player layer (UI). Contradiction outcomes are emergent, never menu choices; no ideologies/events scripted by date; no terminal player loss.

## 5. Commands

```bash
npx playwright install chromium   # one-time build prerequisite: world/grid rasterize in headless Chromium
npm run dev          # cached world generation + Vite
npm run world        # dynamic rebuild (relief + grid cache hits; warm ~0.95 s)
npm run world:force  # force relief + grid rebuild (~38 s relief)
npm run check        # syntax checks (includes build-grid.cjs, grid QA scripts)
npm run format:check # formatting
npm run build        # bundle + publish (verify already does this)
npm run qa -- <config.json>   # reusable built-artifact QA
npm run test:map     # 4 tests
npm run test:shell   # 8 tests
npm run test:state   # 3 tests
npm run test:grid    # 2 tests (ownership, rendering, performance, regressions)
npm run test:engine  # 159 node:test gates (determinism, save v4/v5, perf, anchors, interests, contradictions, cabinet, bulletins, relations, war, diplomacy, world)
npm run test:fresh   # refuse a reused stale server
npm run qa:grid      # built-artifact G4→G2→G3→G5 on dist/, writes /tmp/opencode/qa/grid/
npm run verify       # full pipeline once at phase close (includes build+publish)
```

**Phase close = `npm run test:engine` + `npm run verify` + `npm run qa:grid`** (159 engine + 17/17 Playwright; G4/G2/G3/G5 on the built artifact).

## 6. Process rules (see AGENTS.md)

- **Fast fix loop:** worker implements + syntax/prettier + one targeted check; tester re-measures only pinned gates (QA harness or one targeted Playwright file); findings loop verbatim.
- **Phase close once:** `npm run test:engine` + `npm run verify` (already builds) + `npm run qa:grid` (159 engine + 17 tests; built G4/G2/G3/G5) + assert `unmatched modern country names: none`.
- Spec-attack mandatory for geometry/algorithms/data/build/cache; optional for trivial UI/CSS.
- No out-of-scope scan widening; residuals get one line.
- Fresh orchestration session per spec; last verdict path `wiki/evidence/NNN-<round>-REPORT.md`.

## 7. Model policy

- Default: DeepSeek V4.1 Flash. The free endpoint hit its cap again in the 2026-11-28 session (a tester dispatch failed on it); paid `opencode-go/deepseek-v4.1-flash` did the implementation, tester re-run and phase close. **Re-check the free endpoint at session start** and announce any model switch; the latest `wiki/models.md` routing log is authoritative.
- HungerG passed the micro-trial and did the border core correctly but repeatedly hit step caps before verification; use paid Flash for multi-file work unless re-tested.
- Escalation (DeepSeek Pro / full GLM) requires user approval. Session-start catalog check; record routing changes in `wiki/models.md`.

## 8. Known residuals (non-blocking)

- Small unfilled Bosnia notch just outside the border gate boxes (19.74–19.87E/43.58–43.72N and ≥43.8N).
- Fezzan's south/west desert edges remain straight (no neighbouring polity; outside fixed seam target).
- Sakhalin unfilled (explicitly out of scope).
- Reference GIS has known defects (e.g. Cliopatria's Cape Colony at 13°W/8°N); adjudicate, never auto-adopt.
- Antarctica's dossier still shows a full state ledger (optional cleanup).
- The 20th-century simulation content (mass politics, socialism, decolonisation, world wars) must emerge from conditions, not dates; mechanics are not built yet.
- Engine is headless: the UI still uses the legacy extrapolation until a player-layer spec wires state, save and advance.
- 014 residuals: full-tick debt pins at the 3× ceiling for most fiscal nations (stage-2 abstraction — no tax base or trade yet); UK (player) carries at most one contradiction >60 at a time.
- 015 residuals: worldLog is a 120-entry ring (older war chains evicted); white-peace 24-month non-aggression now lives in `world.nonAggression` (016); alliance courtship samples up to 3 same-region neutral partners per nation/month because sparse storage omits most near-zero pairs; war ids are monotonic via the ring; the 2400-tick G3 test costs ~3 min (engine suite ~24 min); diplomacy scoring gaps/amendments are listed in `wiki/evidence/015-phase-close-REPORT.md`.
- `WORLD.borders` is still generated (~9.8 KB) but referenced by zero tile paths (spec 007 requires zero); dead payload, documented.
- Pitcairn is sub-pixel at this map scale (named grid-coverage exception).
- Nine polities have no owned grid pixel (overdraw/sub-pixel); their ids stay reserved. Six top-row owner transitions are legitimate political-colour changes, not seams. High-zoom grid pixelation is accepted; the dev-server `ownerAt` timing test now uses a warmed median (strict <5 ms gate remains on the built artifact).
- 1-px seam hairlines remain at some tile edges (continuity verified at ±2 px).
- Specs 003, 005–010 have no separate archived verdict files; their verdicts live in spec status headers. New phases should archive `wiki/evidence/NNN-<round>-REPORT.md`.

## 9. Evidence / key docs

- `wiki/decisions/ADR-001…006` — tiling, truthful legend/priors, cheap-agent system, UI shell, simulation theory, world-engine architecture.
- `wiki/specs/007…010` — border campaign (CLEAN); `011` — grid ownership layer (CLEAN); `012` — workflow speedups (CLEAN); `013` — engine core stage 1 (CLEAN); `014` — interests/cabinets stage 2 (CLEAN); `015` — security coupling stage 3 (CLEAN).
- `wiki/evidence/011-spec-attack-REPORT.md` + `011-phase-close-REPORT.md` — grid SOUND history and CLEAN phase close.
- `wiki/evidence/012-phase-close-REPORT.md` — workflow timings/gates.
- `wiki/evidence/013-spec-attack-REPORT.md` + `013-phase-close-REPORT.md` — engine SOUND history, G1–G9, timings and artifact anchors.
- `wiki/evidence/014-spec-attack-REPORT.md` + `014-phase-close-REPORT.md` — 19 defects amended, G1–G12, 120 tests, v4 save sizes, rulings.
- `wiki/evidence/015-spike-REPORT.md` + `015-phase-close-REPORT.md` — adjacency artifact, calibration amendments, G1–G11, 159 tests, v5 sizes, residuals.
- `wiki/evidence/004-border-comparison.{json,md}` — IoU audit + adjudications.
- `wiki/evidence/INDEX.md` — spec↔evidence mapping; specs 003, 005–010 verdicts are in spec headers only.
- `wiki/lessons.md` — hard-won invariants (verify math numerically; validate geometry rings; measure built artifact; cache static work).
- `scripts/qa/` — reusable harness; `scripts/lib/geo.cjs` — shared projection; `scripts/build-relief.cjs` + cache — static generation.

## 10. Do not

- Do not hand-edit `src/world-data.js`, `dist/`, or root `index.html` (generated).
- Do not run the full pipeline in every fix round.
- Do not reuse stale spike/reference arrays or trust dataset shapes without validation.
- Do not ship the rejected runtime-projection grid (485 ms centres / 1,940 ms corners); use spec 011's build-baked PNGs.
- Do not collapse sea and unowned land into one id; do not treat nations as area owners without an explicit decision.
- Do not turn contradiction outcomes into menu choices; do not script ideologies/events by date.
- Do not use REA (disabled; not relevant to this web app).
