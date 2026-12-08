# World Atlas

A self-contained historical simulation starting in March 1804 and intended to run through 2004. The shipped `index.html` runs offline and makes no external requests.

**Handoff:** `wiki/HANDOFF.md` is the entry point for a fresh session.

## Wiki map

- `wiki/goals.md` — charter, current state, next work.
- `wiki/specs/INDEX.md` — all specs and statuses; `wiki/evidence/INDEX.md` — verdict/report mapping.
- `wiki/decisions/` — architecture/theory decisions; `wiki/playbooks/` — role prompts and phase-close/orchestration protocol.
- `wiki/models.md` — model routing/trial log; `wiki/lessons.md` — hard-won invariants.

The shell opens in base mode (atlas + dossier + full-width chronicle); a menu tab opens **workbench | atlas | dossier** split view, and the workbench split toggle switches to a focused view.

## The map

The atlas depicts the political world of March 1804: 204 polities (sovereign states, colonies, company presidencies, client states, vassals, tributaries, partitioned and contested territories) plus a de facto layer of 129 nations and peoples shown as dotted, dashed outlines. Antarctica appears as unexplored Terra Australis, first sighted in 1820.

The default plate is **Political control**: empire groups are keyed to `WORLD.groups`, dependencies show a lighter tint of their controlling power plus a hatch, and independent states use deterministic warm tones. Every tile paints a 1500×760 owner-id / political raster behind the vector overlays, so polity areas can be hit-tested and the political plate composites its palette over the real relief gradient. All eight map modes are available from the map toolbar: **Political control** (default) plus formations, production, classes, institutions, contradictions, imperial economy, and infrastructure.

Every legend chip shows the **effective on-map colour** — the fill composited at the opacity the map actually paints — so keys and map agree instead of the old pure-colour chips over a dark land base. Classes and gradient legends are generated from what actually renders: only dominant classes present on the map get chips, and gradient plates use five discrete composited steps. The key's header chevron (or Enter/Space) collapses it to a compact pill, and the collapsed state is stored in the local save.

The Imago (AuthaGraph-style) block **tiles the full plane via a 180°-rotated AuthaGraph lattice**: the copy at (m·W, n·H) is rotated 180° about its own centre when (m+n) is odd, so panning wraps both axes with no seam. Political and physical place names are hidden until hover; only the five oceans and seven continents carry static labels. Shaded relief, ridge crests, and ice sheets give the land visible topography. Click any polity or nation to open its dossier.

Analytical values (development, literacy, capacity, legitimacy, archetype) outside the 24 curated profiles come from deterministic **region priors**, keyed by region and political kind and jittered ±3 by the name hash. This replaces the old name-hash noise that let neighbouring polities differ by 38 development points.

## New device

The lockfile, `src/world-data.js` and the published root `index.html` are all committed, so a fresh clone needs only:

```bash
git clone <remote-url> sheets
cd sheets
npm ci
npx playwright install chromium
npm run dev
```

`npm ci` is the reproducible install; `npm install` also works. Chromium is required for map regeneration and the browser tests.

## Quick commands

```bash
npm ci
npx playwright install chromium  # Chromium prerequisite: grid raster + browser tests
npm run dev          # hot-reload development server on http://127.0.0.1:4173
npm run debug        # development server with the debug console open
npm run world        # regenerate map data (relief + grid cache hits, ~1 s)
npm run world:force  # regenerate map data and rewrite both caches (~41 s)
npm run build        # regenerate map data, bundle, and publish root index.html
npm run preview      # preview the production bundle
npm test             # 17 browser tests across the map, shell, state, and grid suites
npm run test:map     # map suite only (4 tests)
npm run test:shell   # shell suite only (8 tests)
npm run test:state   # state suite only (3 tests)
npm run test:grid    # grid suite only (2 tests)
npm run test:engine  # engine suite only (240 node:test gates; ~22 min)
npm run test:fresh   # browser tests against a freshly started dev server
npm run test:offline # rebuild and validate the published single-file build
npm run qa -- <config.json>  # built-artifact QA harness (add --reuse for HTTP)
npm run qa:grid      # built-artifact grid QA (G2–G5) → /tmp/opencode/qa/grid/
npm run check        # syntax checks for src and every build/QA script
npm run format       # format source files
npm run format:check # verify formatting
npm run verify       # full verification pipeline
```

## Fast loop and phase close

Work in two speeds so routine fixes stay cheap and the phase gate stays strict.

**Fast fix loop** (per finding):

1. Implement the fix against the pinned spec; run only syntax/prettier plus one targeted check.
2. Re-measure only the spec's pinned gates — with the QA harness where applicable, otherwise one targeted Playwright file.
3. Loop findings back verbatim; no full suite or build unless explicitly requested.

**Phase close** (once per spec, after the loop is clean):

1. `npm run test:engine` — 240 deterministic engine gates.
2. `npm run verify` — it already ends in build + publish.
3. One built-artifact QA run: `npm run qa:grid` (writes screenshots and JSON/Markdown to `/tmp/opencode/qa/grid/`).
4. Assert the build log contains `unmatched modern country names: none`.

Do not run `npm run build` a second time during phase close; `verify` already produced the artifact.

Discipline for both speeds: no out-of-scope scan widening (residuals get one line), spec-attack before geometry/algorithm/data/build/cache changes (optional for trivial UI/CSS), and a fresh orchestration session per spec with the last verdict at `wiki/evidence/NNN-<round>-REPORT.md`.

## Source layout

- `src/index.html` — application shell
- `src/styles.css` — interface and atlas styling
- `src/main.js` — simulation state, rendering, menus, and interactions (still uses the legacy extrapolation)
- `src/engine/` — headless engine stages 1–3: persistent state, monthly material tick, interests/cabinets/contradictions/bulletins, relations/diplomacy/alliances/war, save v5, node tests
- `src/world-data.js` — generated map geometry and historical metadata
- `src/debug.js` — debug console and `window.AtlasDebug` API
- `src/debug.css` — debug console styling
- `scripts/build-world.cjs` — regenerates the AuthaGraph-style Imago map data (political layers + borders) and the `src/world-data.js` module
- `scripts/build-grid.cjs` — rasterises the 1500×760 ownership layer with headless Chromium and encodes the owner/political palette PNGs
- `scripts/build-relief.cjs` — builds the static relief layers (land, coast, graticule, relief, crest, ice)
- `scripts/data/ridges.js` — authored ridge/topography data consumed by the relief build
- `scripts/lib/geo.cjs` — shared projection and path helpers used by the build scripts and QA harness
- `scripts/compare-borders.cjs` — Cliopatria/OHM IoU audit tool (reference only)
- `scripts/reference/` — vendored 1804 historical GIS subsets + licences/provenance (never bundled)
- `scripts/qa/` — reusable built-artifact QA harness (`qa-run.mjs`, `report.mjs`) plus the grid harness (`grid-built.mjs`, `png.mjs`, `examples/grid.json`)
- `scripts/publish.mjs` — copies the production bundle to root `index.html`
- `tests/` — Playwright browser tests in `map`, `shell`, `state`, and `grid` suites

Edit `src/main.js` or `src/styles.css` while the development server runs; Vite will hot-reload the changes. If you change `scripts/build-world.cjs`, run `npm run world` or restart `npm run dev`.

Static layers are cached separately under `node_modules/.cache/`. The relief cache (`world-atlas-relief.json`) key covers the country topology bytes and the relief sources, so a political-only edit reuses it (`relief: cache hit`). The grid cache (`world-grid.json`) key covers `scripts/build-grid.cjs`, `scripts/lib/geo.cjs`, the `src/main.js` palette authority, `package-lock.json`, and the projected `WORLD.countries` / `WORLD.land` / `WORLD.groups` payload, so a nation or relief-only edit reuses it while land, palette, or geometry edits recompute it. The grid raster needs Playwright Chromium (`npx playwright install chromium`); the build fails with that instruction if it is missing. `npm run world:force` always recomputes and rewrites both caches.

## Debugging

Open:

```text
http://127.0.0.1:4173/?debug=1
```

Or press **Ctrl+Shift+D** in the running game.

The debug console provides:

- Current date, player, selection, screen, map mode, and panel state
- Browser errors and unhandled rejections
- Action and tick logs
- Last tick computation time
- Buttons to advance time, select nations, switch map modes, and open workbenches
- JSON snapshot export
- Local save clearing

The same tools are available programmatically:

```js
AtlasDebug.getState();
AtlasDebug.getMetrics();
AtlasDebug.getLogs();
AtlasDebug.selectNation('France');
AtlasDebug.setMode('classes');
AtlasDebug.openScreen('production');
AtlasDebug.advanceMonths(12);
AtlasDebug.setDate(1848, 2);
AtlasDebug.refresh();
AtlasDebug.exportSnapshot();
```

Ownership-grid hooks:

```js
await AtlasDebug.gridReady; // owner raster decoded and first paint scheduled
AtlasDebug.getGrid(); // WORLD.grid + groups, country metadata, land, nation paths
AtlasDebug.decodeOwner(dataUrl); // pure {ownerPix, landMask, ms}; never mutates live state
AtlasDebug.ownerAt(x, y); // base-raster projected pixel → {id, name, land} | null
AtlasDebug.gridStats; // {ownerDecodes, politicalDecodes, recolours, decodeMs, firstPaintMs}
```

## Build notes

The final artifact is a single HTML file with inline CSS, JavaScript, and map data. It is suitable for direct offline use. Development dependencies are not required to run the published file.

## Reference data and attribution

Border-comparison audits use two external datasets kept in `scripts/reference/` (reference only — never bundled into the app or published artifact):

- **Cliopatria** v0.2.2, Seshat Global History Databank — `Cliopatria, Bennett et al., doi:10.5281/zenodo.13363121`, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- **OpenHistoricalMap** 1804 extract — © OpenHistoricalMap contributors, dedicated to the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

See `scripts/reference/README.md` for source URLs, selection method, and full terms.
