# ADR-002 — Truthful legend & meaningful scales

**Status:** accepted · **Date:** 2026-11-26 · **Evidence:** `001-color-audit-REPORT.md`

## Decision

1. Legend chips render the **effective on-map color**: `eff(fill, opacity) = α·fill + (1−α)·#2d362d` — the same compositing the map uses. Fill opacities raised (political 0.9, analytical 0.8, selected 0.92).
2. Gradient plates use 5 discrete `mix3` chips (t = 0, .25, .5, .75, 1) instead of a continuous CSS ramp.
3. The classes legend is generated dynamically from the set of dominant classes that actually render (no dead chips).
4. The 92.8% name-hash fallback profiles are replaced by **region×kind priors** (±3 deterministic jitter); the 24 curated `BASE_PROFILES` entries stay authoritative.

## Why (measured)

Map fills rendered at 59–75% of chip luminance (α-model verified ±1 RGB); in the pre-Poland-removal snapshot, 310/334 entities were hash noise (Sokoto 44 dev vs Bornu 36 next door; Awadh 60 vs profiled Mughal 22); classes mode rendered 4 outcomes for 205 polities with 6 of 8 chips dead.

## Consequences

- Legend truth gate: chip vs map ≤ 6 RGB/channel (relief excluded — it is a terrain layer above all fills).
- Every entity needs a `region` field (added Phase 1, 12 regions + override list).
- Default map mode is `political`; blockiness solved by 18 group colours (17 used) + a 41-step warm ramp for local states.
