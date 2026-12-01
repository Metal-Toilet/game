# ADR-004 — Atlas base layer, split view, panel roles

**Status:** accepted · **Date:** 2026-11-26 · **Spec:** `wiki/specs/003-ui-shell-split-panel-roles.md`

## Decision

1. The map is the base layer, not a menu tab. Menu tabs (8) open the workbench; the Atlas tab is gone.
2. Opening a menu defaults to **split** — final column order **workbench | atlas | dossier** (spec 004 amended the original atlas-first order); a `#splitToggle` collapses to **focus** (workbench full centre, map hidden). Close (active tab / Esc / ✕) returns to **base** (atlas + dossier).
3. Three-panel geometry: split requires viewport ≥1280px; columns **workbench | atlas | dossier** = `min(520px, space) | minmax(320px,1fr) | panel`; the workbench resizer sits on its right edge (480–50vw, default 520, preferred width remembered and re-clamped on every entry into split); below 1280 forced focus with the toggle hidden; `panel-full` remains dossier-only.
4. Chronicle spans the full workspace width in base and split.
5. Dossier is reference-only: 5 tabs (Overview, Material base, Superstructure, Contradictions, World position); the `Orders` tab and its decision controls are deleted. Player and foreign share one layout; foreign adds `Return` and `#actTowardBtn` (opens Foreign Policy/Relations in split).
6. Decisions live in the workbench: a per-screen `aside.desk-queue` horizontal strip (newest-first, max 6, pinned tag→screen map, empty state for institutions/military) plus a chronicle `Open desk` button per event.
7. Nation directory stays in Foreign Policy; workbench data blocks are unchanged (dedup deferred).

## Why

The Atlas-as-tab model forced the map and the decision screens to take turns; users lose geographic context the moment they act. The dossier mixed reference data with decisions (the `Orders` tab), and both panels duplicated analytical blocks. Separating "consult" (dossier) from "act" (workbench) and keeping the map permanently present resolves both.

## Corrections found by the spec-attack (worth remembering)

- The brainstorm's 420px workbench + 220px queue column was geometrically impossible (154px body); the queue became a horizontal strip.
- The old `.workbench-open .map-shell { visibility:hidden }` rule had to be re-scoped to `.focus`, else split hid the map.
- The split toggle must be delegated (workbench head re-renders destroy buttons).
- `.event-desk` needs `stopPropagation()` or the card's select-country handler also fires.
- Panel-wide in split needs a viewport-derived clamp (1280px overflow, 40px) — `calc(100vw - 320px - var(--workbench-width))`.

## Verification

Tester verdict **CLEAN** on gates G1–G6 (spec 003); scope audit confirmed only the five named files changed; zero page errors.
