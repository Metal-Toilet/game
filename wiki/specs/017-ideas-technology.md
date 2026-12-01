# Spec 017 — Ideas and technology diffusion (stage 3 remainder)

Status: **decisions pinned, draft not written** · Author: orchestration session 2026-11-28
Related: ADR-005, ADR-006 §3/§5 (world step, ideas as data), spec 013 (engine core), spec 014 (interests/cabinets), spec 015 (relations), spec 016 (trade; pre-pins the interfaces 017 consumes, §8).
Scope: ADR-006 stage 3, **ideas and technology half**. Idea catalog, condition gates, carriers, spread routes, suppression, adoption effects; technology catalog, diffusion gates, effects. Headless `src/engine/` only.
**Out of scope:** player actions and UI (018), territorial transfer, regime transitions, any ownership change, any trade mechanic change (016 owns it).

## 0. Confirmed decisions (pinned 2026-11-28)

| Decision    | Choice                                                                                                                                     |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Ideas       | 4: nationalism, liberalism, labour_organisation, reaction                                                                                  |
| Spread      | 4 routes: trade, war, print, prestige                                                                                                      |
| Adoption    | demand shifts + instrument access + a new `national_question` contradiction                                                                |
| Suppression | floor at 10 presence: coercion hides, never erases                                                                                         |
| Technology  | 8: rail, steamship, telegraph, mass press, steel, chemicals, electrification, oil/combustion                                               |
| Tech gates  | capital + capacity + demand (no year terms); effects pinned as multipliers                                                                 |
| Ideas data  | conditions use existing state fields only (`dev, urban, literacy, capacity, unrest, contradictions, regime, kind`); no new material fields |
| Calibration | every tech effect is a multiplier with an explicit cap so spec 013's 15 anchors stay inside tolerance                                      |
| Interfaces  | consume 016 §8 accessors (`routeShare`, `colonialExportShare`, `commodityOutput`) and `scarcity`                                           |
| Save        | v7 + `migrateV6`; gate to be pinned when the draft is written                                                                              |

## 1. Next action

Write the draft in a fresh session (planner), then mandatory spec-attack, then the worker/tester loop. The 37-row constant workflow from 016 applies: one approval table before dispatch.
