# Final verification — fix round (independent)

Target `/home/henry/sheets`; spec `/tmp/opencode/political-spec.md`; previous report
`/tmp/opencode/qa-pol/REPORT.md`. Dev server started for this run on `http://127.0.0.1:4173`
and killed at the end. No project file was edited. All evidence under `/tmp/opencode/qa-final/`.

## Verdict: CLEAN

All four claimed fixes and the regression spot-check pass on independent re-measurement.
The only residuals are cosmetic/optional notes (1-px cut-edge rules at some seams; the
unexplored Antarctica dossier still shows a state ledger), neither of which is a regression
or part of the four fixes.

## A. Pipeline

Logs: `check.log`, `format.log`, `test.log`, `offline.log`.

| Command                | Result                                                                                  |
| ---------------------- | --------------------------------------------------------------------------------------- |
| `npm run check`        | exit 0                                                                                  |
| `npm run format:check` | exit 0, "All matched files use Prettier code style!"                                    |
| `npm test`             | 6/6 passed (39.5 s)                                                                     |
| `npm run test:offline` | exit 0; build 872.71 kB; smoke `countryCount 3280`, date March 1804, externalRequests 0 |

`npx prettier --check src/main.js src/index.html src/styles.css` also clean.

## B. Issue 1 — 2W × 2H wrap (PASS)

Method: real mouse drags through the app's pointer handlers. Full-period A/B, a discrete
40-unit crossing sequence, and a wrapped-vs-unwrapped period reference.

- **Full 2W period:** view `(0,0)` → real drags through +2632.8 → view x = **0.00017**.
  A/B pixel diff **0.113 mean max-channel, 0.0% >40** (`final-wrap-x-before/after.png`).
- **Full 2H period:** exact drag: view `(0,0)` → +1520 → view y = **1519.99984**;
  A/B **0.003 mean, 0.0% >40** (`final-wrap-y-exact-before/after.png`). The worker's +0.15
  jog gives **0.826 mean / 0.187% >40**, where the only >40 pixels are a single row at the
  map content's bottom edge (row 640, 723 cells) caused by the 0.15-unit subpixel shift;
  it is not a seam band. Exact 2H has no band.
- **Discrete 40-unit steps:** x normal A–B 22.738, crossing B–C **22.928**, normal C–D 23.276;
  y normal 23.084, crossing **22.747**, normal 22.603. No spike (crossing within 1% of the
  normal-pan diffs). `final-wrap-x-step-{a,b,c,d}.png`, `final-wrap-y-step-{a,b,c,d}.png`.
- **No world flip (strong test):** wrapped view **x=27.2** vs unwrapped period-equivalent
  reference **x=2660** → **0.003 mean, 0.0% >40**; wrapped **y=20** vs reference **y=1540**
  → **0.004 mean, 0.0% >40**. The wrapped frame is pixel-identical to the continuous
  unwrapped frame. `final-period-wrapped-x.png` vs `final-period-ref-x2660.png`;
  `final-period-wrapped-y.png` vs `final-period-ref-y1540.png`.
- **Old W boundary control:** pan 1300 → 1340 moves **+40** continuously (no teleport);
  diff **22.86** (normal 40-unit pan, not the old 36 flip). `final-oldW-before/after.png`.
- **Sweep coverage:** 18 views over x `{0,650,1300,2600}` × y `{0,380,760,1500}` plus
  `(2600,1140)` and `(650,1500)`; **18/18 full tile-rect coverage and content coverage**;
  9–16 tiles, 172–360 countries in view. Includes the requested `(2600,1500)` (16 tiles,
  both coverages true, 215 countries). `final-sweep-*.png`, `verify.json`.
- **Focal error after both wraps:** capital UK, view (2600,1490) → after wheel zoom
  (136.8,49.5); **errorX 0.0618, errorY 0.2329** viewBox units, both <0.5.
  `final-focal-after-wraps.png`.
- Page errors during the run: **none**.

## C. Issue 2 — real-pan seam evidence (PASS)

All three were produced by real mouse drags, not direct viewBox writes.

- **Eastern-Siberia top seam (y=0, lattice copy at y=2H=1520):** zoomed to 745×378, panned
  by mouse to view (627.3,1331.1), seam at shell y=335 (mid-viewport), over purple Siberian
  land. Seam profile (mean max-channel over x=5..1205):
  **11.31 @±1, 15.32 @±2, 21.41 @±3** (baseline median 26.22 in that land-rich window).
  This matches my earlier synthetic 11.6 @±1 / 19.5 @±3 and the worker's 11.36/15.28/21.35.
  `final-seam-siberia-mid.png`.
- **NZ horizontal seam y=760** (real pan to view (420,380)): **90.39 @±1, 10.38 @±2, 10.14 @±3**
  (baseline 8.44). The ±1 value is a 1-px bright map-cut/ice rule across the seam; at ±2 the
  land/coast continues normally. `final-seam-nz-horizontal.png`, crop `crop-nz-seam.png`.
- **NZ vertical content seam x=1408.2:** **22.23 @±1, 1.69 @±2, 2.89 @±3** (baseline 7.72).
  Again a 1-px cut rule; content continuous at ±2. `final-seam-nz-vertical.png`.
- **Four-corner junction (1408.2,760):** zoomed real pan; x seam **30.03 @±1, 0.62 @±2,
  1.44 @±3** (baseline 5.12); y seam **48.38 @±1, 5.47 @±2, 6.62 @±3** (baseline 15.25).
  One-pixel cut rules, no land discontinuity. `final-four-corner-mid.png`.

## D. Issue 3 — gradient-legend removal (PASS)

`grep -rn "gradient-legend" src tests README.md scripts` → **0 matches** (exit 1 from grep).
The all-mode legend capture (`final-legend-political.png`, `final-default-political.png`)
shows 5 discrete chips for the gradient modes, no bar.

## E. Issue 4 — Brazil dependency-tint chip (PASS)

- Legend item text: "e.g. Brazil — Portuguese dependency (tint + hatch)"; swatch background
  `rgb(131, 149, 104)`. `final-legend-political.png`.
- Brazil map median, political, relief isolated (data layer; 5,137 deep interior points):
  **rgb(132, 150, 104)**. Delta **(1,1,0)**, max **1** — ≤6. `final-brazil-isolated.png`,
  `verify.json` → `legend.brazil`.
- Note: with the relief overlay shown, Brazil's terrain-pass median is darker (as in the
  prior G2 PASS-with-note); the chip is the data-layer colour, which is the intended match.

## F. Regression spot-check (PASS)

`regress.log`, `regress.json`; screenshots `final-regression-load.png`, `final-tooltip-*.png`,
`final-nation-*.png`, `final-antarctica.png`.

- Fresh load: `mode: political`; **8** mode buttons, Political first and `.active`.
- No centered map title (`centeredTitle: null`); `.map-label` count 0; 0 visible capital labels.
- Labels: 16 tiles, 80 ocean + 112 continent = **5 oceans + 7 continents per tile**.
- Political legend: 16 empire groups, 5 local warm chips, status grammar, Brazil tint chip,
  nations key, unexplored key; 24 swatches.
- Hover tooltips: Russian Empire (sovereign, note) and Comanchería (de facto nation, note).
- Nations selectable: directory search 1 row → Comanchería dossier; map click → Comanchería.
- Antarctica: title Antarctica, political fill **#666c63**, unexplored status/note.
- Zero page/console errors during the interaction run.

## Scope / artifacts

`find src tests scripts -newermt "2026-11-26 11:45"`:
`src/styles.css` 11:47, `src/index.html` 11:57, `src/main.js` 12:06 — only the three claimed
fix files. `src/world-data.js` (12:15) was regenerated by the requested `test:offline` build;
its sha256 is unchanged **1fc4f6b2…** (not hand-edited). Root `index.html`/`dist/index.html`
were regenerated by the build (872,714 bytes).

## Residual notes (not blockers)

1. A 1-px bright rule remains at some map cut edges (NZ horizontal y=760, vertical x=1408.2,
   four-corner); ±2 profiles are normal and the land/coast is continuous. This is the drawn
   cut edge, not a wrap/jump.
2. The unexplored Antarctica dossier still renders a full state ledger/class composition
   (0.02 revenue, 83 unrest); the map/status treatment is correct. This was an optional note
   in the previous report and is outside this round's four fixes.
3. The worker's y-wrap +0.15 test has a one-row content-edge artifact (0.187% >40) because of
   the deliberate 0.15-unit shift; exact 2H and wrapped-vs-reference are 0.0% >40.

## Evidence inventory (`/tmp/opencode/qa-final/`)

- Logs: `check.log`, `format.log`, `test.log`, `offline.log`, `verify.log`, `analysis.log`,
  `regress.log`, `dev.log`
- Data: `verify.json`, `regress.json`, `analysis.log`
- Wrap: `final-wrap-x-before.png`, `final-wrap-x-after.png`, `final-wrap-x-step-{a,b,c,d}.png`,
  `final-wrap-y-before.png`, `final-wrap-y-after.png`, `final-wrap-y-step-{a,b,c,d}.png`,
  `final-wrap-x-exact-before/after.png`, `final-wrap-y-exact-before/after.png`,
  `final-period-wrapped-x.png`, `final-period-ref-x2660.png`,
  `final-period-wrapped-y.png`, `final-period-ref-y1540.png`,
  `final-oldW-before.png`, `final-oldW-after.png`, `final-focal-after-wraps.png`
- Sweep: `final-sweep-<x>-<y>.png` (18 views)
- Seams: `final-seam-siberia-mid.png`, `final-seam-nz-horizontal.png`,
  `final-seam-nz-vertical.png`, `final-four-corner-mid.png`, `crop-nz-seam.png`,
  `crop-siberia-seam.png`
- Legend: `final-legend-political.png`, `final-default-political.png`,
  `final-brazil-isolated.png`
- Regression: `final-regression-load.png`, `final-tooltip-country.png`,
  `final-tooltip-nation.png`, `final-nation-directory.png`, `final-nation-map-click.png`,
  `final-antarctica.png`
