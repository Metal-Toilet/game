# Spec 012 — Workflow speedups: cache, fast loop, QA harness, test split

Status: draft → **attacked (28 defects corrected)** → dispatched → **clean** (phase close G1–G7 PASS; focused cleanup verified)
Goal: cut repeated verification time without weakening phase-close rigor.

## 1. Build cache + static/dynamic split (attack-corrected)

- New `scripts/lib/geo.cjs` exports the single shared projection setup: `{ projection, geoPath, project, roundPath, tileWidth }`. Both build scripts require it; **never duplicate projection constants**.
- New `scripts/build-relief.cjs` exports `buildRelief(topology)` and owns the static outputs: `land, coast, graticule, relief, crest, ice` + `stats:{cells,buckets}`. It receives the already-parsed topology (no second file read).
- New `scripts/data/ridges.js` holds the topography array **verbatim and in the same order** (float summation order is part of the contract).
- `scripts/build-world.cjs` keeps all political data + `borders` (the only topology layer depending on polities). Keep a stable `// Topography:` end marker; update `scripts/compare-borders.cjs` to use it so the audit still works.
- Cache path: `node_modules/.cache/world-atlas-relief.json`. Payload: `{schema:1, key, land, coast, graticule, relief, crest, ice, stats}`.
- Cache key = sha256 of: `world-atlas/countries-110m.json` bytes, `scripts/build-relief.cjs`, `scripts/data/ridges.js`, `scripts/lib/geo.cjs`, `package-lock.json`, and `CACHE_SCHEMA=1`. Do NOT hash `build-world.cjs` (political edits must not invalidate relief).
- Validation: missing, truncated, valid-JSON wrong key, or valid-JSON missing required fields → warn and recompute. Any cache I/O failure (e.g. read-only node_modules) warns and recomputes, never fails the build.
- Atomic writes: `mkdirSync(recursive)`, unique `.<pid>.tmp` temp + rename, for BOTH the cache and `src/world-data.js` (prevents torn modules during concurrent dev/test).
- `--force`: recompute AND rewrite the cache.
- Diagnostics: `relief: cache hit|miss`, cells/buckets/features on both paths (stats come from the payload on hit; TOPO length from ridges.js).
- Byte-identity gate: `--force` → copy output → normal run → `cmp`; anchor for this refactor: md5 `b2b81a418b306044c7cdabfaf61456f2`, 755,482 B (if the current pre-refactor output differs, record the new anchor before editing and require that instead).
- Timing gates: political edit → `relief: cache hit`, wall <2 s; ridge edit → `relief: cache miss`, wall >30 s. Cache-hit target has ~4× margin (measured 0.47–0.49 s).

## 2. Reusable QA harness (attack-corrected)

New `scripts/qa/` (Playwright already installed; no new deps):

- `qa-run.mjs <config.json> [--reuse] [--headed]`; default artifact URL is `file://<repo>/dist/index.html` (no server/port). Optional HTTP uses `node:http` on port 0. Exit codes: 0 pass, 1 gate fail, 2 config/runtime error (including missing dist).
- Config: `{ baseURL?, viewport?:[1600,900], timeout?, maxPoints?, modes?:['political'], boxes?:[{name,bbox:[w,s,e,n],step:0.2,allowDouble?:['Ottoman Empire|Belgrade Pashalik (Serbia)'],maxUnfilled?:0,maxDouble?:0}], probes?:[{name,lon,lat,expect:[...]|not:[...]}], screenshots?:[{name,mode?,region?:[w,s,e,n],zoom?:factor,hide?:['.relief-overlay',...]}], checks?:['pageErrors','modeCount','countryCount'] }`.
- Geometry layers pinned: land = `.land-base`, owners = `.country`, overlays = `.nation`; exclude graticule/coast/crest/relief/ice/routes/status-overlay. `step` is degrees. Use the shared Node projection to map lon/lat into ONE even-parity reference tile (no rotate); test local coordinates with `isPointInFill` (nonzero). This avoids 16× counting and root-CTM rotation errors.
- Probes use the same reference-tile local coordinates and report owner/overlay sets; `expect` is an allowed set, `not` a forbidden set.
- One Chromium/page reused. Before each check: `goto(baseURL)`, `localStorage.clear()`, restore hidden nodes, reset the page-error buffer. Checks run in `political`; screenshots run in listed order. CLI flags override config.
- Screenshot region/zoom requires a minimal debug API: add `AtlasDebug.setView({x,y,w,h})` (clamp + wrap via existing `applyViewBox`; `zoom` is a factor about the region centre). Owner B may touch `src/main.js` + `src/debug.js` for this only.
- `report.mjs`: JSON + Markdown under `/tmp/opencode/qa/<run-id>/`, timings, server/browser cleanup status, nonzero exit on failures.
- `examples/smoke.json`: one box, two probes, two screenshots, two mode switches; must run end-to-end.

## 3. Playwright split (attack-corrected)

Keep all 15 tests; **no data suite** (it would be empty):

- `tests/map.spec.js` (4): shell+plates; foreign capital; plates/tooltips; legend.
- `tests/shell.spec.js` (8): production workbench; nation ledger; base/split/focus; <1280; chronicle width; dossier tabs; queue; chronicle desk.
- `tests/state.spec.js` (3): time controls; debug console; save/load split.
- `tests/helpers.js`: shared `captureErrors`.
- Each file: `test.use({ viewport: { width:1600, height:900 } })`.
- `playwright.config.js`: `workers = Number(process.env.PW_WORKERS || 1)` (2 measured only 1.04× faster and strains memory), `timeout:180_000`, `retries:1`, `reuseExistingServer: !process.env.CI && !process.env.PW_FRESH`. Add `test:fresh` (`PW_FRESH=1`) to refuse a stale reused server.

## 4. Fast-loop protocol (docs)

- Fix loop: worker implements + syntax/prettier + one targeted check (no full suite/build unless explicitly asked); tester re-measures only pinned gates with the QA harness **where applicable, else one targeted Playwright file**; findings loop verbatim.
- Phase close (once): `npm run verify` (already ends in build+publish) + one built-artifact QA run + assert the build log contains `unmatched modern country names: none`. Do NOT run `npm run build` a second time.
- No out-of-scope scan widening; residuals get one line.
- Spec-attack mandatory for geometry/algorithms/data/build/cache changes; optional for trivial UI/CSS.
- Fresh orchestration session per spec; last verdict path = `wiki/evidence/NNN-<round>-REPORT.md`.
- Update stale doc counts: 15 tests, 204 polities.

## 5. Integration / ownership

- A (first, alone): `scripts/build-world.cjs`, `scripts/build-relief.cjs`, `scripts/data/ridges.js`, `scripts/lib/geo.cjs`, `scripts/compare-borders.cjs`.
- B (after A gate): `scripts/qa/**`, `src/main.js`, `src/debug.js` (setView only).
- C (parallel with B): `tests/*.spec.js`, `tests/helpers.js`, `playwright.config.js`.
- D (after A–C): `package.json`, `README.md`; extend `check` to syntax-check all new scripts.
- Orchestrator: AGENTS.md, agent prompts, wiki guidelines/playbooks/lessons.

## Gates

- G1 Cache: force vs hit byte-identical; hit <2 s; miss >30 s; four corruption cases recompute; `--force` rewrites; atomic output; anchor md5.
- G2 Split: political edit = cache hit; ridge edit = cache miss; compare-borders still reports 204/129.
- G3 Harness: smoke config passes; deliberate failing config exits 1; missing dist exits 2; browser/server cleanup; correct box/probe/screenshot outputs.
- G4 Tests: all 15 pass; map/shell/state suites run independently; `test:fresh` works; no lost coverage.
- G5 Protocol: AGENTS + worker/tester + playbooks encode fast loop, phase close, scope discipline, risk-based attack, fresh-session rule.
- G6 Pipeline: check, format:check, test, test:offline all green; published == dist; no page errors; build log unmatched names none.
- G7 Timing: report world-gen hit, targeted suite, QA smoke timings.
