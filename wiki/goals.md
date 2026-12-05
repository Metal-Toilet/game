# World Atlas — goals

## Charter

Self-contained March 1804 historical world simulation, intended to run through **2004** (endpoint discussion deferred). The shipped root `index.html` runs fully offline (0 external requests).

## Current state (2026-12-05)

- Two map/UI redesign rounds plus the border campaign (007–010), workflow speedups (012), grid ownership layer (011) and engine core (013) COMPLETE; tester verdict **CLEAN** throughout.
- Data: 204 verified March-1804 polities + 129 de facto nations; Antarctica present as unexplored; 147-feature shaded relief (1.25° grid); all entities carry `region`.
- Map: default **Political** mode; truthful effective-color legend; full-plane AuthaGraph tiling (180°-rotation parity lattice, 2W×2H wrap); hover-only labels beyond oceans/continents.
- Grid ownership (spec 011 CLEAN): build-baked 1500×760 owner-id + political palette PNGs; per-pixel ownership for the 204 polities (nations remain SVG overlays); sea vs unowned land distinct; `ownerAt`-backed hover/click and unowned tooltip.
- Engine core (spec 013 CLEAN): deterministic monthly material tick for all 333 entities; persistent v3 state; interest/cabinet layers still pending; 34 node tests; save 143 KiB @1804; 100 ticks ~14 ms. UI still uses the legacy extrapolation until 014.
- UI shell (2026-11-27): Atlas is the base layer (not a tab); menu tabs open **workbench | atlas | dossier** split by default, collapsible to focus; dossier is reference-only (Orders removed, 5 tabs); per-screen decision queue + chronicle `Open desk`; chronicle spans the workspace. Spec 003/004 verified CLEAN. Map key is collapsible (spec 005 CLEAN, persists).
- Pipeline green: `npm run check` / `format:check` / 17 Playwright tests (4 map / 8 shell / 3 state / 2 grid) / **240 engine tests** / `npm run qa` + `npm run qa:grid` built-artifact harness / offline smoke.

## Open / optional

- Antarctica dossier still renders a full state ledger (cosmetic cleanup, unprioritized).
- 1-px seam hairlines at some tile edges (continuity verified at ±2 px; engraving-rule aesthetic).

## Next work

1. **Stage 4 player layer:** wire the engine into the UI (save/advance, orders, save/load); the barrel exports `encodeV7`/`decodeV7`/`migrateV6`.
2. **018 regime transitions:** the 017 calibration shows a reactionary equilibrium because regimes never change; liberal/nationalist/labour state capture needs 018.
3. **Grid residuals (non-blocking):** nine zero-owned-land polities; Pitcairn raw-coverage exception; high-zoom pixelation; six legitimate top-row owner transitions.
4. Full context and invariants: `wiki/HANDOFF.md`.

## Completed border campaign (specs 007–010)

- No inherited border ink; land clipping; authored 1804 Russia/Qing/Denmark–Schleswig/viceroyalties; Poland overlay removed.
- Central European seams + Moldavia closed (0/0 at 0.1°); North African regencies organic (no modern straight lines); Fezzan seam meanders.
- Ottoman–vassal Balkan/Anatolia gaps closed; France restricted to metropolitan geometry; French Guiana watertight against Brazil/Suriname.
- Cliopatria/OHM 1804 references vendored with licences + IoU audit (used for adjudication, not blind adoption).

## Workflow speedups (spec 012)

- Static relief cached separately from political data: world generation after a political edit ~38 s → **0.66 s**; forced rebuild remains ~38 s; output byte-identical.
- Reusable `scripts/qa/` harness (file:// by default, one browser, geometry/probes/screenshots, exit codes 0/1/2).
- Playwright split 4 map / 8 shell / 3 state / 2 grid; historical spec-012 phase close ~141 s once (targeted map suite ~51 s); current phase close **~4.6 min** (spec 011: 17 tests 4.0 min + built QA 34.3 s).
- Fast fix loop (worker targeted check → tester pinned gates) + one-time phase close; spec-attack risk-based; fresh orchestration session per spec.

## Grid ownership layer (spec 011)

- Build-baked 1500×760 palettes: owner-id PNG 22,896 B (197 entries) + political PNG 17,858 B (66 entries); combined base64 53 KB; `world-data.js` 811,032 B.
- Raster owners = 204 polities (+ sea/unowned); nations stay SVG overlays; `ownerAt` hit-testing with capital/nation precedence and unowned tooltip.
- Chromium build prerequisite (`npx playwright install chromium`); separate grid cache (cold 2.15–2.49 s, warm 0.95 s); 17 tests (4/8/3/2); phase close `npm run verify` + `npm run qa:grid`.

## Engine core (spec 013)

- Deterministic monthly material tick for all 333 entities (204 fiscal polities, 129 non-fiscal nations); persistent v3 state; seeded RNG; save v3 + v2 migration.
- 34 `node:test` gates (determinism, invariants, save/migration, performance, anchors); 100 ticks 13.5–14.9 ms, p95 0.16–0.22 ms; save 146,504 B @1804.
- Fiscal: 8→12% tax response, continuous austerity, 3× annual-revenue ceiling (9.72% of fiscal nation-months); zero-revenue fiscal = Antarctica only.
- 15 global anchors (12 curated, 3 prior); calibration is ordinal/provenance, absolute ranges deferred to 014.
- UI still uses the legacy extrapolation; engine is headless and not wired to save/advance.

## Trade coupling (spec 016)

- 10 commodities; gravity routes over 332 nodes, 1,965 pairs, 7,346 stored triples; ν self-calibrated so realised trade is 6.92 % of world output at 1804.
- Global price index per commodity + per-nation import-cover scarcity; blockade deflates global prices and raises local scarcity.
- 10 per-nation tariffs (35 instruments total, 6-bit `recentActions`); tariff revenue 12.5 % of fiscal revenue.
- Navy-ratio blockade (France 0.285385 at t=0), `tradeSanction` bit 128, abolition hook, 24-month non-aggression expiry.
- Save v6 1.34 MB @1804 / 1.41 MB @2004; 40 new engine gates (200 total); G1–G12 CLEAN.

## Ideas & technology (spec 017)

- 4 ideas (nationalism, liberalism, labour organisation, reaction) × 4 routes (trade, war, print, prestige); per-interest presence, social prevalence and B-prime relative state shares.
- Regime `IDEOLOGY_WEIGHT` (constitutional/absolutist/mercantile/theocratic/customary); 50 % state adoption; reaction exempt from suppression; condition reproduction.
- National question contradiction; demand shifts; soft instrument bias; conditional abolition bias.
- 8 technologies with absolute metals/dev/capacity/literacy gates and capped growth/output/trade/navy/war effects.
- Save v7 1.61 MB @2004; `migrateV6`; 2400 log shows a reactionary equilibrium (86.8 % mean share) with a liberal minority; 018 owns regime change.

## Working agreements

- All work follows `~/.config/opencode/AGENTS.md`. Specs live in `wiki/specs/`; evidence archived in `wiki/evidence/`; routing log in `wiki/models.md`.
