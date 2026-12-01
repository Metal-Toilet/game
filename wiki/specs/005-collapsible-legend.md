# Spec 005 — Collapsible map key

Status: draft → dispatched → **clean** (tester verified G1–G5 against the built artifact; 15/15 tests)
Supersedes nothing; appends the legend to the UI shell work.

## Pinned design

- `index.html` `#mapLegend` becomes a static shell:
  `<div class="map-legend" id="mapLegend"><div class="legend-header"><div class="legend-plate" id="legendPlate"></div><button id="legendToggle" class="legend-toggle" type="button" aria-expanded="true" aria-controls="legendBody" title="Collapse key">▾</button></div><div class="legend-body" id="legendBody"></div></div>`
- `renderLegend()` writes ONLY `#legendBody` (header/state survive re-renders and mode switches). `updateMap()` still sets `#legendPlate`.
- Toggle: `.collapsed` class on `#mapLegend` → `.legend-body { display:none }`, container width auto (~≤180px pill), chevron ▾/▸, `aria-expanded` synced, `title` "Collapse key"/"Expand key". Native button (Enter/Space work).
- Default expanded (`state.legendCollapsed = false`; fresh sessions expanded). Persist `legendCollapsed` in save/load.
- Absolute top-right position, z-index, and mobile (<760px legend hidden) unchanged; no effect on compass/scale/zoom controls.

## Files

`src/index.html`, `src/styles.css`, `src/main.js`, `tests/atlas.spec.js`, `README.md` (one line).

## Gates

- G1 Pipeline: `npm run check`, `npm run format:check`, `npm test` (14 existing + new legend test), `npm run test:offline`, then `npm run build` (published artifact must be fresh).
- G2 Collapse: toggle → `#legendBody` hidden, `#mapLegend.collapsed`, width ≤180px, `aria-expanded=false`, chevron ▸; toggle back → full 212px key, `aria-expanded=true`.
- G3 Persistence: collapse → switch Political→Formations → still collapsed with Formations body rendered; save→reload→still collapsed; new session (localStorage cleared) → expanded.
- G4 Regression: legend content correct per mode; map hover/select/labels unaffected; zero page/console errors.
- G5 Built artifact: serve `dist/`; collapsed and expanded states both measured/screenshotted from the BUILT file (not the dev server).

## Report format

Per-gate PASS/FAIL + measurements/paths; final one-line verdict.
