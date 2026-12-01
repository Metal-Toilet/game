# ADR-001 — Full-plane AuthaGraph tiling lattice

**Status:** accepted · **Date:** 2026-11-26 · **Evidence:** `wiki/evidence/tiling-test.cjs`, `003-final-verification-REPORT.md`

## Decision

Render the Imago block as a parity-rotation lattice: the copy at `(m·W, n·H)` is rotated 180° about its own center (750, 380) iff `(m+n)` is odd. `W = WORLD.tileWidth ≈ 1316.36`, `H = 760`.

## Why

- `geoImagoBlock`'s rectangle edges: left/right are two ocean-only great-circle arcs; top is the rotated antimeridian (cutting E Siberia); bottom the rotated prime meridian over the South Pole. All four corners coincide.
- Translation tiling is geographically WRONG (65° mean seam error) though visually hidden by ocean.
- 180° rotation about the shared-edge midpoint is exact (seam error → 0 with sampling distance); lattice period is 2W × 2H.

## Consequences

- View wraps at **2W/2H** (not W/H) with per-axis focal-shift; the tile window computes (m, n) from absolute coordinates so parity is automatic.
- Dynamic tile window (9–16 copies); the ocean gradient is periodic (`userSpaceOnUse`, repeat, y2 = 1520).
- Honest seam QA = eastern Siberia top seam over land.
