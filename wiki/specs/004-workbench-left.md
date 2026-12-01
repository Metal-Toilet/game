# Spec 004 — Workbench on the far left

Status: draft → dispatched → **clean** (tester 26/26 asserts; 3 fix rounds: 1280 overflow clamp, panel-full var poisoning, stale width on split re-entry)
Supersedes the column order in spec 003 (everything else in 003 stands).

## Pinned design

- In `.workspace.split`, the column order becomes **workbench | atlas | dossier** (was atlas | workbench | dossier).
- Base state: atlas | dossier (unchanged). Focus state: workbench | dossier (unchanged — atlas hidden).
- Grid: assign explicit `grid-column` in split: workbench = 1, atlas (center-stack/map) = 2, dossier = 3. Do not reorder DOM.
- The workbench resizer moves to the **workbench's right edge** (the workbench|atlas divider): hit area at the workbench's right edge, drag adjusts `--workbench-width`, same clamps (480–50vw, default 520). No other resizer behaviour changes.
- Chronicle spans the full workspace width in all states (unchanged).
- At 1280px split: 520 + 320 + 390 = 1230 ≤ 1280, no overflow (keep the panel-wide clamp).

## Gates

- G1 Pipeline: `npm run check`, `npm run format:check`, `npm test` (all pass).
- G2 Order: in split at 1600×900, bounding-box `x` order is workbench < atlas < dossier; widths workbench ≈520, dossier ≈390, atlas remainder; `#splitToggle` still works; focus/base unchanged; no horizontal overflow at 1280 (default and panel-wide).
- G3 Resizer: the workbench|atlas divider sits at the workbench's right edge; dragging it clamps within [480, 50vw] and the layout does not invert or overflow.
- G4 Regressions: 8 menu tabs, 5 dossier tabs, queue strip, chronicle desk buttons, map visible in split, zero page errors.

## Files

`src/styles.css` (+ `src/main.js` only if the resizer hit-area is DOM-positioned), `tests/atlas.spec.js` if an order assertion needs updating.
