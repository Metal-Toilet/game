# Spec 003 — Atlas base layer, split view, panel roles

Status: draft → **attacked (10 defects corrected)** → dispatched → **clean** (tester G1–G6 PASS; 1280px panel-wide clamp re-verified separately)
Decisions pinned by the user: (1) menu-click opens SPLIT by default; (2) dossier `Orders` tab deleted; (3) no new tab — chronicle inbox + per-screen queue; (4) Nation directory stays in Foreign Policy; (5) chronicle spans the full workspace width.

## Why

The Atlas is currently a menu tab because the workbench replaces the map inside one grid column. The dossier's Orders tab hosts decisions, so reference and action overlap.

## Pinned design (post-attack corrections)

### Layout classes and visibility (defect 2 corrected)

- `base`: no modifier. Atlas + dossier visible; workbench hidden.
- `open`: `.workbench-open` + `.split` OR `.focus`. Workbench visible in both.
- Map visibility: hidden ONLY when `.workbench-open.focus` (not when `.split`). Replace the current `.workspace.workbench-open .map-shell { visibility:hidden }` rule accordingly.
- `panel-full`: dossier-only as today (atlas+workbench+chronicle hidden); split toggle disabled while full.

### Geometry (defect 1 corrected — the previous 420px + 220px side-column was impossible)

- Split available only at viewport width ≥ **1280px**; below that, force focus and hide `#splitToggle`.
- `.workspace.split` columns: `minmax(320px, 1fr) var(--workbench-width, 520px) var(--panel-width)`.
- `--workbench-width`: default **520px**, clamp **[480px, 50vw]**; draggable divider on the atlas|workbench edge (same pattern as the dossier resizer; in-session only).
- Dossier `panel-wide` inside split: clamp to **480px** (`min(68vw, 480px)`); `panel-compact` stays 300px.
- Workbench interior stays `218px minmax(0,1fr)` (index + content).
- **Decision queue is a horizontal strip**, not a side column: `aside.desk-queue` sits ABOVE `.workbench-content`'s body as a flex-wrapped row of up to 6 chips (date · title · tag). Empty state renders "No pending decisions in this domain". This avoids the impossible-width problem entirely.

### Menu tabs

- Remove `Atlas` (8 remain: State, Production, Classes, Institutions, Contradictions, World Economy, Foreign Policy, Military). No active tab in base.
- Clicking the active tab again, `Esc`, or a close (`✕`) in the workbench head → base. Keep internal screen id `'atlas'` for `closeWorkbench()` (debug API + Escape compatibility).
- `SCREENS.atlas` config stays as dead code (openScreen returns before the lookup).

### Split toggle (defect 3 corrected)

- `#splitToggle` rendered in the workbench head on every `renderWorkbench()`.
- ONE delegated click listener on `els.workbenchContent` (survives re-renders), matching `#splitToggle`.
- Toggling flips `state.split` (default `true`); persist in save/load.

### Dossier

- Tabs reduce to 5: Overview, Material base, Superstructure, Contradictions, World position. `Orders` removed everywhere (tab markup, render branch, and the dossier's `orderPreview`/method-select usage). Workbench keeps its own method/resolution controls.
- Player and foreign share the same reference layout (already largely true): header differs only by kicker, `Return` (foreign), and `#actTowardBtn` (foreign only) → `openScreen('foreign')` (which already sets section `Relations`); does NOT mutate `state.split`.
- `selectCountry(name, fromMap)`: remove the screen→tab remap; when `fromMap` always `state.tab = 'overview'`; otherwise keep the current tab.

### Chronicle (defect 4 corrected)

- Bottom row spans the FULL workspace width in base and split (dossier row 1 only). `panel-full` hides it as today.
- Card click keeps its existing behavior (select country).
- ADD a small `.event-desk` button per card: `e.stopPropagation()` (and exclude from the Enter-key path) → opens the mapped screen.

### Workbench decision queue (defect 5 corrected)

- `aside.desk-queue` per screen: newest-first from `state.events`, filtered by the pinned tag→screen map, max 6 chips.
- Pinned map: `Production→production; Class politics→classes; Markets→world; Trade→foreign; Empire→foreign; Fiscal base→state; Contradiction→contradictions; Infrastructure→production; Organization→classes; Finance→world; Government→state.` Screens `institutions` and `military` have no mapped tags → show the empty state.
- Test hook (pinned): extend `installDebugTools` with `seedEvent({tag,country,date,title,text})` that appends to `state.events` and re-renders chronicle + workbench queue.

### Tests / persistence (defects 7, 10 corrected)

- `tests/atlas.spec.js`: `.menu-tab` count 9 → **8**; add dossier tab count **5**.
- Split tests set viewport **1600×900**; boundary check at 1280 (split available) and 1200 (forced focus, toggle hidden).
- Save/load recipe: set focus → save → reload → click Production → expect focus (`state.split === false` restored).

## Files

`src/index.html`, `src/styles.css`, `src/main.js`, `tests/atlas.spec.js`, `README.md` (one line).

## Out of scope (pinned)

Do NOT strip or redesign existing workbench data blocks; do not add a Cabinet tab; Nation directory stays in Foreign Policy.

## Gates

- **G1** Pipeline: `npm run check`, `npm run format:check`, `npm test` (menu tabs 8, dossier tabs 5), `npm run test:offline`.
- **G2** States: load → base (workbench hidden; atlas+dossier visible); click a tab → `.workspace.workbench-open.split` with three non-zero panels and `#map` visible; `#splitToggle` → `.focus` (map hidden; workbench+dossier visible); toggle back; active tab again / Esc / ✕ → base. At 1200px: split forced off, toggle hidden.
- **G3** Chronicle: bounding-box width ≥ 98% of `workspace.getBoundingClientRect().width` in base and split; dossier bottom ≤ chronicle top.
- **G4** Dossier: exactly 5 tabs, no `orders`; player vs foreign tabs/content identical (spot-check section titles); `#actTowardBtn` only for foreign → opens `foreign` in split with section `Relations`.
- **G5** Queue: `aside.desk-queue` renders; seeded events per screen produce exactly the mapped subset (use `AtlasDebug.seedEvent`); institutions/military show the empty state; chronicle `Open desk` opens the mapped screen without changing the selection.
- **G6** Regressions: 8 map-mode buttons work; hover tooltips; map nation select; save/load persists `split`; `AtlasDebug.openScreen('atlas')` closes the workbench; zero page/console errors.

## Report format

Per-gate PASS/FAIL + measured numbers/paths; final one-line verdict.
