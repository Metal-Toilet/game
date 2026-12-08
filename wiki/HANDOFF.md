# World Atlas — handoff

**Date:** 2026-12-07 · **Repo:** `/home/henry/sheets` · **HEAD:** `c621600` (after `spec-017-clean`) · **Tree:** clean
**Next agent:** read this file + auto-loaded `AGENTS.md`; start with §0, then the detailed section you need.

## 0. Compressed handoff (one screen)

- **What:** offline historical simulation, March 1804 → 2004; Imago/AuthaGraph-style map + UI shell; headless engine stages 1–3 complete.
- **State:** specs 011–017 **CLEAN**. **240 engine tests + 17 Playwright tests**; `npm run verify` exit 0; `npm run qa:grid` G4/G2/G3/G5 PASS.
- **Engine:** deterministic monthly tick for 333 entities: material → interests → contradictions → cabinets → outcomes → world (relations/diplomacy/trade/ideas/war/technology) → records. Pure ESM, no DOM/Node builtins, seeded RNG, 6 dp.
- **017 (newest CLEAN):** 4 ideas × 4 routes, per-interest presence, B-prime relative state shares, regime weights, 50 % adoption, reaction suppression exemption, condition reproduction; 8 technologies with absolute metals/dev/capacity/literacy gates; national question; save **v7** + `migrateV6`.
- **018 (spec PASS, not implemented):** 9 regimes / 7 doctrines; material-project score; Part C calibration (reaction weight 1.2/1.25, incumbent-only suppression, +10 conversion); **6/6 durable ruptures**; idea mean 69.43, reaction adopted 233, 99 non-reaction by idea; save v8 planned.
- **Anchors:** v7 save **1,652,309 B @2004**; 100 ticks **8.95 s**, p95 **< 100 ms**, refresh max 141 ms; 1,965 trade pairs / 7,346 stored triples / 35 instruments / 8 technologies.
- **2400 log:** reaction 86.8 % mean state share, liberal 6.6 %, nationalism 5.6 %, labour 1.0 %; 0 NaN, 0 debt violations. This is a **reactionary equilibrium** because regimes never change in 017.
- **Next:** **018 regime transitions** (spec attacked + calibrated spike PASS; implementation not started: Part A vocabulary/state/save v8/idea calibration, Part B transitions). Then **019 player layer**.
- **Memory rule:** run one heavy process at a time, browser closed, `NODE_OPTIONS=--max-old-space-size=768`; save tests compare encoded bytes, not whole worlds. Full engine suite ≈ 22 min; `tick` ≈ 9.7 min, `world`/`dynamics` ≈ 3.7 min each.
- **Residuals:** reactionary equilibrium; national question rare; technology industrial-only in practice; UI still uses the legacy extrapolation.

## 1. Detailed handoff — current verified state

- **Map data:** 204 polities + 129 de facto nations = **333 entities**; 8 map modes; Antarctica present; 147-feature shaded relief.
- **Grid ownership (011 CLEAN):** build-baked owner-id + political palette PNGs (1500×760); raster owners = 204 polities only; sea vs unowned land distinct; `AtlasDebug.ownerAt/getGrid/gridStats`; separate grid cache.
- **Engine core (013 CLEAN):** `src/engine/` pure ESM; 333 entities (204 fiscal / 129 non-fiscal); deterministic monthly material tick; persistent state; seeded RNG; 15 anchors; G1–G9.
- **Interests/cabinets (014 CLEAN):** variable 4–10 interest roster (11-entry catalog); positional power `pop^0.40 × share^0.85 × position × org`; cabinet votes filtered by access; 10-entry contradiction register; 15 instruments; cooldowns/saturation; player default drift; bulletins (pending 12, history 120); save v4 + v3 migration; G1–G12.
- **Security coupling (015 CLEAN):** sparse relations (22,930 pairs at t=0), drift + alliance/client floors, navy/recognition, diplomacy budget, casus-belli chains, theatres, monthly war resolution, non-territorial terms, call-up cascades, world log; save v5; G1–G11.
- **Trade coupling (016 CLEAN):** 10 commodities; gravity routes (1,965 pairs, 7,346 triples, ν self-calibrated to 6.92 % realised share); price index + import-cover scarcity; 10 tariffs (35 instruments, 6-bit `recentActions`); navy-ratio blockade (France 0.285385), `tradeSanction` bit 128; abolition hook; `world.nonAggression`; save v6 + v5 migration; G1–G12.
- **Ideas & technology (017 CLEAN):** 4 ideas × 4 routes; per-interest presence; social prevalence; B-prime relative state shares; regime `IDEOLOGY_WEIGHT`; 50 % adoption; reaction suppression exemption; condition reproduction; national question; 8 technologies; save v7 + `migrateV6`; G1–G15.
- **Map interaction:** full-plane AuthaGraph tiling via 180°-rotated parity lattice (period 2W×2H); wrap-stable zoom/pan; dynamic tile window.
- **Labels:** static oceans + continents only; everything else on hover; collapsible legend (persists).
- **UI shell:** Atlas base layer; menu opens **workbench | atlas | dossier** split; collapse → focus; close → base; chronicle full width; dossier reference-only (5 tabs); workbench decision queue + chronicle Open-desk.
- **Borders:** border-ink mesh removed; land clip; authored 1804 geometry for Russia/Qing/Denmark–Schleswig/Spanish viceroyalties; Poland overlay removed; Central European seams + Moldavia closed; North African regencies organic; Balkans/Anatolia gaps closed; France metropolitan-only; French Guiana watertight.
- **Historical references:** Cliopatria v0.2.2 (CC BY 4.0) + OHM 1804 (CC0) vendored in `scripts/reference/` for IoU audit/adjudication only.
- **Workflow:** static relief cache (~38 s → 0.66 s), separate grid cache (cold 2.15–2.49 s; warm `npm run world` 0.95 s), reusable `scripts/qa/` harness, Playwright split 4 map / 8 shell / 3 state / 2 grid.
- **Pipeline:** 17/17 Playwright (4/8/3/2) + 240/240 engine; `npm run verify` exit 0; `npm run qa:grid` PASS; offline smoke 0 external requests; published `index.html` == `dist/index.html`, **918,188 B**.
- **Verification anchors:** 333 entities; 17 + 240 tests; 8 modes; 18 groups (17 used); `world-data.js` sha256 `c9af743acd9bca2995486afd28215c4de356e1f8d7bd5493c8671508ea888a59`, **840,267 B**; `index.html` == `dist` md5 `1f211c5b01fce2fbf3b9df7573bea164`; owner PNG **22,896 B**, political PNG **17,858 B**; engine save **v7 1,652,309 B @2004** (v6 1,409,140; v5 1,228,266); 100 ticks **8.95 s**, p95 **< 100 ms**, refresh max **141 ms** (gate 9 s / 100 ms); 1,965 trade pairs / 7,346 triples / 35 instruments / 8 technologies.

## 2. Detailed handoff — what spec 017 added

### 2.1 Modules and wiring

- **New** `src/engine/ideas.js`: catalog, conditions, susceptibility, per-interest presence, social/raw/share/dominant, spread, suppression, reproduction, national-question input, demand delta, instrument bias, `seedIdeas`, `runIdeas`, `primeShareCache`.
- **New** `src/engine/technology.js`: `TECH_IDS`, gates, `seedTech`, `runTechnology`, output/trade/navy/war/growth/print factors; every factor returns 1 at tick 0 and with `world == null`.
- **Changed** `interests.js` (`voteFor` reads stored access; `demandTargetFor` delta; `driftInterests` callback), `state.js` (v7/engine 5, idea/tech fields, invariants, seeding), `contradictions.js` (`national-question` + reducer + derived input), `tick.js` (idea demand callback, national-question legitimacy target, tech material factors, `tickNation(world, …)`), `world.js` (ideas after trade, technology after war), `trade.js`/`war.js`/`blockade.js`/`diplomacy.js` (tech factors), `instruments.js` (per-context idea bias), `bulletins.js` (`idea_shift`, `tech_adopted`, national-question mapping), `save.js` (v7 codecs, `migrateV6`, v6 profile, projections), `index.js`, `package.json`.

### 2.2 Idea model (B-prime)

- Per-interest sparse `ideas` map, 0–100, floor 10; no seed floor (`100 · condition · susceptibility`).
- `social` = population-share-weighted effective presence.
- `raw` = ruling-bloc consent-weighted conviction (`vote = power · (0.25 + 0.75 · stored access)`, `consent = clamp((loyalty−30)/50) · (1 − 0.5 · coercion)`).
- `weight = raw · IDEOLOGY_WEIGHT[ideology][idea]`; `share = 100 · weight / Σweight`; dominant = argmax; adopted at **share ≥ 50**.
- `IDEOLOGY_WEIGHT`: constitutional 1.0/1.5/1.0/0.5; absolutist 1.0/0.5/0.5/1.5; mercantile 1.0/1.5/0.5/1.0; theocratic 0.75/0.5/0.5/1.5; customary 1.0/0.5/0.5/1.5 (nationalism/liberalism/labour/reaction).
- Suppression = `clamp(0.5·coercion/100 + regime bonus)`, **reaction exempt**; hides effects and decays stored presence toward 10.
- Spread weights: trade 0.35, war 0.25, print 0.20, prestige 0.20; `IDEA_RATE 1.0`; reproduction 0.5 with `IDEOLOGY_WEIGHT` target.
- Demand deltas per interest; instrument affinity cap 1.5; conditional abolition bias only (`lib 0.5`, `labour 0.25`, floor 40).
- National question: appended after `centre-periphery`, created only in the ideas step when social nationalism ≥40 and gate holds; input `0.60·gap/100 + 0.20·exportShare + 0.20·(1−capacity/100)`; target legitimacy −2/−5; `representation_expand` reducer −4; no territory/kind change.

### 2.3 Technology model

- Gates: rail dev≥70/cap≥60/metals≥2.0; steamship dev≥65/cap≥60/urban≥15; telegraph cap≥70/literacy≥60; mass press literacy≥50/cap≥50; steel dev≥82/cap≥65/metals≥4.0; chemicals dev≥74/literacy≥48/cap≥60; electrification dev≥85/cap≥70/urban≥20; oil dev≥88/cap≥72/urban≥20.
- Seed 0.2 where gate holds; 1804 set: rail UK; steamship FR/UK; mass press UK/US; chemicals UK.
- Diffusion 1/120 · (1−tech) · contact · demandFactor; contact cap 2.0; `scarcity` demand factor 1+0.1·(scarcity−1).
- Effects: growth multipliers (dev/capacity/literacy/pop), output/trade/navy/war multipliers; caps output 1.10, trade 1.05, navy/war 1.10, growth 1.25, pop 1.05, print 1.20.

### 2.4 Save v7

- `version 7`, `engine 5`; `nation.tech[8]`, `nation.nationalQuestion`, `nation.nationalQuestionInput` (persisted for determinism), sparse `interest.ideas`.
- `encodeV7`/`decodeV7`; `migrateV6` validates v6, seeds tech before `seedTrade`, ideas after, adds national question; v7→v6/v5 projections drop v7 fields; v5 mask 127.
- v7 size **1,652,309 B @2004**; migration deterministic.

### 2.5 Gates and measured anchors

- G1 schema, G2 determinism, G3 1804 idea anchor, G4 spread, G5 social/state, G6 adoption, G7 tech gates/seed, G8 tech effects, G9 national question, G10 records, G11 perf, G12 regression, G13 no dates, G14 save v7, G15 git.
- 1804: reaction adopted 314 / mean 71.384504; liberalism 9 / 12.255317; nationalism mean 15.503966 / social 3; labour 0.856214; floor 10.
- 2400: reaction 323 / 86.81; liberal 7 / 6.59; nationalism 5.59; labour 1.01; 0 NaN, 0 debt violations.
- 3C stored access: 42/42 targeted tests; `representation_expand` raises labour/peasant/artisan votes 0.009855/0.004879/0.008560.
- Duplicate `atWar`: `callUpAllies` guard `9f46c61`; `buildSides` dependent filter `ba0398e`; plain 2400-tick invariant run completes.

## 3. Next action — 018 implementation, then stage 4 player layer

1. **018 regime transitions (spec PASS):** implement Part A (vocabulary, state, save v8, idea calibration) then Part B (transitions, counterrevolution, autonomy, capture event). The scratch overlay is 4.26 ms/tick; cache and skip ineligible nations to keep 100 ticks under 9 s. See `wiki/specs/018-regime-transitions.md` and `wiki/evidence/018-spike-REPORT.md`.
2. **Stage 4 player layer (019):** wire `src/engine/` state/save/advance into the UI; save/load UI, advance controls, player orders, bulletin/workbench integration; 8C-full side-switch; independence/recognition.
3. **Optional calibration:** national question is rare; technology is industrial-only in practice; `military`/`one_party` do not appear in the natural 018 run. Tune only with evidence.
4. **Grid residuals:** nine zero-owned-land polities; Pitcairn raw-coverage exception; high-zoom pixelation; six legitimate top-row owner transitions.

## 4. Engine design reference (stage 3 complete)

Stage 1 (013): monthly material tick, persistent v3 state, 6-dp save, seeded RNG, 15 anchors.
Stage 2 (014): variable interests, contradiction state machines, cabinet AI, 15 instruments, bulletins.
Stage 3 security (015): sparse relations, diplomacy budget, alliances/call-up, casus belli, theatres, war resolution, non-territorial terms, world log.
Stage 3 trade (016): 10 commodities, gravity routes, prices/scarcity, 10 tariffs (35 instruments), blockade, sanctions, abolition, non-aggression expiry.
Stage 3 ideas/technology (017): per-interest ideas, B-prime state shares, suppression/reproduction, national question, 8 technologies, save v7.
Next: player layer (UI), then regime transitions (018). Outcomes are emergent, never menu choices; no ideologies/events scripted by date; no terminal player loss.

## 5. Commands

```bash
npx playwright install chromium   # one-time build prerequisite
npm run dev          # cached world generation + Vite
npm run world        # dynamic rebuild (relief + grid cache; warm ~0.95 s)
npm run world:force  # force relief + grid rebuild (~38 s relief)
npm run check        # syntax checks (includes ideas/technology)
npm run format:check # formatting
npm run build        # bundle + publish
npm run qa -- <config.json>
npm run test:map     # 4 tests
npm run test:shell   # 8 tests
npm run test:state   # 3 tests
npm run test:grid    # 2 tests
NODE_OPTIONS=--max-old-space-size=768 npm run test:engine  # 240 tests, ≈22 min
npm run test:fresh   # refuse a reused stale server
npm run qa:grid      # built-artifact G4→G2→G3→G5
npm run verify       # check + format + Playwright (PW_WORKERS=1) + build + smoke
```

**Phase close = `npm run test:engine` + `npm run verify` + `npm run qa:grid`.** Current evidence: 240/240 engine, 17/17 Playwright, verify exit 0, qa:grid PASS.

**Memory-safe test protocol:** one heavy process at a time; browser closed; `NODE_OPTIONS=--max-old-space-size=768`; run `tick`/`world`/`dynamics` individually or in small groups; save tests compare encoded bytes, not whole worlds. The 2026-12-05 restarts were kernel OOM kills from a 4.1 GB `deepStrictEqual` diff, not code failures.

## 6. Process rules (see AGENTS.md)

- Fast fix loop: worker implements + syntax/prettier + one targeted check; tester re-measures pinned gates; findings loop verbatim.
- Phase close once: `test:engine` + `verify` + `qa:grid`; assert `unmatched modern country names: none`.
- Spec-attack mandatory for geometry/algorithms/data/build/cache; optional for trivial UI/CSS.
- No out-of-scope scan widening; residuals get one line.
- Fresh orchestration session per spec; last verdict path `wiki/evidence/NNN-<round>-REPORT.md`.
- Primary session plans/orchestrates; it does not edit repo source outside a crisis (the 2026-12-05 memory incident was one).

## 7. Model policy

- Default DeepSeek V4.1 Flash: free endpoint first, paid `opencode-go/deepseek-v4.1-flash` fallback.
- 017: attacks and workers A/B ran paid; worker C hit the free cap and continued paid. Record routing changes in `wiki/models.md`.
- Escalation (DeepSeek Pro / full GLM) requires user approval; session-start catalog check.

## 8. Known residuals (non-blocking)

- **017:** reactionary equilibrium at 2004 (86.8 % mean state share); regime change is 018.
- **017:** national question rare in the natural run (3 nations at t=0, 0 later); mechanism tested/logged, not forced.
- **017:** technology is industrial-only in practice (rail 28, steel 2 by 2004).
- **017:** v7 save 1.61 MB @2004; UI remains headless.
- **016:** stored captives triples persist until the annual refresh after abolition; two `tradeAgreement` seeds inert at t=0; scarcity clamp 2.0 unreachable at 1804.
- **015:** worldLog is a 120-entry ring; alliance courtship samples up to 3 same-region neutral partners/month; war ids monotonic via the ring; 2400-tick G3 ≈ 3 min; see `wiki/evidence/015-phase-close-REPORT.md`.
- **014:** full-tick debt pins at the 3× ceiling for most fiscal nations (stage-2 abstraction); UK player carries at most one contradiction >60 at a time.
- Small unfilled Bosnia notch; Fezzan straight desert edges; Sakhalin unfilled; reference GIS defects; Antarctica dossier full ledger; 20th-century content not built; UI legacy; `WORLD.borders` dead payload; Pitcairn sub-pixel; nine zero-owned polities; six legitimate top-row transitions; high-zoom pixelation; 1-px seam hairlines.
- Specs 003, 005–010 have no separate verdict files; verdicts live in spec headers.

## 9. Evidence / key docs

- `wiki/decisions/ADR-001…006` — tiling, legend/priors, agent system, UI shell, theory, engine architecture.
- `wiki/specs/007…017` — borders, grid, workflow, engine stages; 017 is CLEAN.
- `wiki/evidence/013-*`, `014-*`, `015-*`, `016-*` — attack/phase-close history.
- `wiki/evidence/017-spike-REPORT.md` — B-prime anchors, 2400 equilibrium, 3C, save size.
- `wiki/evidence/018-spec-attack-REPORT.md`, `wiki/evidence/018-spike-REPORT.md` — 018 attack (25 + 19 defects resolved) and calibrated spike PASS (idea mean 69.43, 6/6 durable ruptures).
- `wiki/evidence/017-spec-attack-REPORT.md` — two rounds, 7 + 6 blockers, 15 + 16 non-blocking.
- `wiki/evidence/017-phase-close-REPORT.md` — G1–G15, final run, memory incident, residuals.
- `wiki/evidence/INDEX.md` — spec↔evidence mapping.
- `wiki/lessons.md` — hard-won invariants.
- `scripts/qa/` — reusable harness; `scripts/lib/geo.cjs`; `scripts/build-relief.cjs` + cache.

## 10. Do not

- Do not hand-edit `src/world-data.js`, `dist/`, or root `index.html` (generated).
- Do not run the full pipeline in every fix round.
- Do not reuse stale spike/reference arrays or trust dataset shapes without validation.
- Do not run heavy engine files concurrently or with the browser open; the OOM incident is documented above.
- Do not deep-compare whole 333-nation worlds in tests; compare encoded bytes/hashes.

## 11. One-paragraph handoff

Spec 017 is CLEAN at tag `spec-017-clean`: 240/240 engine tests, 17/17 Playwright, `verify` and `qa:grid` green, v7 save 1.61 MB @2004, 100 ticks 8.95 s with p95 under 100 ms. **018 regime transitions is spec-PASS but not implemented:** 9 regimes / 7 doctrines, material-project score, Part C calibration, idea mean 69.43, 233 reaction adopted, 99 non-reaction by idea, 6/6 durable ruptures; the scratch overlay is 4.26 ms/tick, so cache/skip before the 9 s gate. Next: 018 Part A then Part B, then the **019 player layer** (UI wiring, save/advance, player orders, 8C-full side-switch). Run heavy tests one at a time with the browser closed and a 768 MB Node heap; save tests must compare bytes, not whole worlds.
