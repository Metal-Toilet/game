# Spec 018 — spec-attack report

**Date:** 2026-12-05 · **Spec:** `wiki/specs/018-regime-transitions.md` (draft) · **Baseline:** `spec-017-clean`
**Attackers:** two independent passes (theory/mechanism; implementation/regression). Both read-only; scratch evidence under `/tmp/opencode/018-attack-theory/` and `/tmp/opencode/018-attack-impl/`.
**Verdict:** **RESOLVED — doctrine-score gate chosen; spike pending.** The rest of the defects are resolved in the amended spec.

## 1. The central finding

The pinned gate (decision 3D) cannot do the job it was written for.

- 017 measures the state idea as reaction-dominant in **319/332** nations at 1804 (reaction adopted in 314).
- The seed maps 84 colonial + 2 plantation regimes to `mercantile`, whose incumbent idea was `liberalism`. Reaction therefore leads by 30–50 points, and condition 1 of the capture gate is already satisfied by the seed.
- Measured: **77 captures at tick 1** (75 colonial + 2 plantation, all `mercantile → reactionary`), plus 9 concessions by tick 11. All 86 mercantile states are gone by tick 11.
- After that the world freezes: capture and rupture both require the same 8-point challenger lead, but capture makes the challenger the incumbent and the doctrine weight (1.5) entrenches it. Measured over 2400 ticks: **capture 77, concession 9, rupture 0, restoration 0, reversals 0, max per nation 1**. Final reaction mean **89.54**, adopted **323**; the shipped v7 baseline on the same engine is **315 / 83.58**.
- The model therefore strengthens the reactionary equilibrium instead of breaking it. This is a mechanism failure, not a calibration miss.

**Cause:** the gate selects the **dominant idea** as the challenger and the doctrine's preferred idea as the incumbent. When reaction is dominant everywhere, the only possible challenger is reaction, and the doctrine self-weight prevents any second overtaking. A state is captured by a **coalition**, not by an opinion poll; 017's state share measures ideological hegemony, not the organised force that takes the state.

**Correction chosen (2026-12-05, user decision):** the state changes when a challenger **doctrine out-scores the incumbent doctrine inside the ruling coalition** by a margin for a hold period, with an absolute floor. Each ruling group's voting power is multiplied by a **material-project affinity** — a blend of a base affinity (capital/officials lean liberal, labour/artisans lean labour, landed/clergy/military lean reaction) and its current presence in the doctrine — summed and normalised. Capture is the score lead; concession adds the crisis/legitimacy condition; rupture uses the incumbent's score collapse. A conviction-only version was spiked first and failed (reaction median 0.774 vs liberal 0.111 at 2004); the material base is what lets a rising coalition impose its project before the population is convinced.

## 2. Defect classes and resolutions

### 2.1 Seed and tick-1

- **B1. Seed self-contradiction.** `incumbentIdea(mercantile)=liberalism` made the seed itself a capture. **Resolved:** `incumbentIdea(mercantile)=reaction`; remove `SEED_REGIME_BY_KIND` (not implementable: `regimeFor` depends on name, archetype and dev); keep `regimeFor` and map doctrine from its output; add `MIN_TRANSITION_TICK=12` and G3 asserts zero transitions in the first 12 months.
- **B2. Seed counts wrong.** Measured 1804: regimes absolutist 99, communal 134, colonial 84, constitutional 9, plantation 2, theocratic 4, none 1; doctrines reactionary 99, customary 135, mercantile 86, liberal 9, theocratic 4. The spec's "181" and "6 theocratic" are wrong. **Resolved:** pinned in §10 and G3; the 017 idea anchors (reaction adopted 314 / dominant 319; liberal adopted 9 / dominant 13) are asserted at t=0.

### 2.2 Gate and rupture

- **B3. Capture cannot produce non-reaction doctrines; rupture is locked.** **Open decision:** coalition gate (recommended) vs keep the 50 % idea gate and accept a reactionary world.
- **B4. Rupture uses the capture margin.** After a capture the new incumbent has no 8-point challenger lead, so rupture is structurally impossible. **Resolved:** rupture measures **incumbent collapse** (`coalitionShare(incumbentIdea) < RUPTURE_COALITION_FLOOR` or `ideaShare(incumbentIdea) < RUPTURE_FLOOR`) plus the crisis half; it no longer requires a second overtaking.
- **B5. 6C destination leaves the feasible set.** Rules 2–6 did not test membership; liberal could become absolutist, labour communal, theocratic constitutional. **Resolved:** `candidates = FEASIBLE_REGIMES[doctrine]`; every rule must select a member; fallback is the first feasible; one fixture per doctrine.
- **B6. Military destination contradicts the crisis gate; debt half is vacuous.** Coercion < 30 cannot coexist with military coercion ≥ 60; debt > 2 is true for most fiscal nations (202/203 at t=12), so the crisis half stopped discriminating. **Resolved:** military requires `military top-2 AND (legitimacy < 35 OR coercion ≥ 60)`; crisis requires `(debt > 2 AND legitimacy < 40) OR (coercion < 30 AND legitimacy < 40) OR (antagonistic contradiction AND legitimacy < 35)`.
- **B7. Organisation thresholds unreachable.** Interest organisation is seed-only; measured max 42.3 (officials), labour 27.3, peasantry 17.3, unchanged at 2400. `ONE_PARTY_ORG=50`, `RESTORATION_ORG=50`, `AUTONOMY_ORG=60` were synthetic. **Resolved:** re-pin to 25/30 and replace the autonomy org clause with a coalition-share clause; recompute interest organisation on rupture so `ORG_MULT` is live.

### 2.3 Counterrevolution, autonomy, player

- **B8. Counterrevolution had no failure path and its memory was overwritten.** **Resolved:** deterministic contest (`oldStrength` vs `newStrength × RESTORATION_RATIO`), attempts recorded, `restorationAttempted` on the current transition record, window `[CONSOLIDATION, RESTORATION_WINDOW]` exempt from the rupture cooldown; concession is counter-revolutionable.
- **B9. Concession condition 5 was not a predicate and had no data source.** **Resolved:** scalar threshold with per-nation `lastRepressionTick`/`lastConcessionTick`; 12-month boundary tested.
- **B10. Autonomy was under-defined and partly out of scope.** **Resolved:** `AUTONOMY_ACCESS` table pinned; suzerain fallback defined; **recognition change deferred to 019** (the `autonomy` flag is the status; the 015 `recognition` scale is untouched); national-question effect is persistent (`AUTONOMY_NQ_FACTOR`), not a one-time shock.
- **B11. Player 8C-lite lifecycle.** **Resolved:** guard on `captureChoice === null`; reset `playerSide` when consumed or the window closes; late input ignored; deadline 12 months, restoration eligible at `tick + CONSOLIDATION`; `options` threaded through `tickMonth` to the transition step; G10 covers accept/resist/default/late.

### 2.4 Ideology, cache and save

- **B12. `IDEOLOGY_INDEX` and bias still keyed to regimes/old names.** **Resolved:** `IDEOLOGY_INDEX` gets seven doctrine keys while preserving the five legacy indexes for the 015 anchors (`reactionary 0, theocratic 1, customary 2, mercantile 3, liberal 4`; `nationalist 3`, `labour 4` pinned as the least disruptive mapping, re-measured in G15); `ideologyBiasFor` accepts a doctrine; instruments/diplomacy build their tables from `DOCTRINES`.
- **B13. `relations.partsCache` never invalidates.** **Resolved:** `invalidateStructural(world)` called from `applyTransition`; G7 asserts a post-capture stance change.
- **B14. Save v8 had no v7 profile, blocked codec guards, and an incomplete reverse map.** **Resolved:** `assertV7Invariants`; `encodeV5/V6/V7` accept v8 and project; exhaustive 7→5 map; `migrateV7` total/idempotent; `migrateV6` maps before `seedIdeas` (or legacy alias rows); v8 fields optional in the v7 profile.
- **B15. `lastTransition.from.bloc` can contain abolished interests.** **Resolved:** filter missing ids on read; `decisive`/`share` nullability pinned.
- **B16. Defeat shock base/order/double count.** **Resolved:** apply after `applyPeaceTerms`, iterate the losing side, `round6`, `annualRevenueOf` base, clamp at `3 × annualRevenueOf`; existing −5 legitimacy and +5 contradictions stay; 018 adds −3 legitimacy (total −8), −5 coercion, +0.5× annual debt, +5 fiscal-consent/world-subordination.
- **B17. 013 `checkRupture` pre-empts 018.** **Resolved:** 018 detection runs before `checkRupture` at step 5; if a 018 rupture fires, `checkRupture` is skipped for that nation; a fixture covers both claimants.

### 2.5 Process and performance

- **B18. Performance headroom <2 %.** Baseline 8.47–8.55 s / 100 ticks against 9 s. **Resolved:** transition detection is skipped for nations on cooldown/unexplored/empty roster; one cached idea view per eligible nation per tick; budget ≤2 ms/tick; G14 keeps 9 s and the spike must report margin; if it exceeds, STOP-and-REPORT for user approval of a higher envelope.
- **B19. A/B ownership and test lists were incomplete.** **Resolved:** A lands before B, never parallel; `cabinet.js`, `ideas.js` tables, `index.js`, `relations.js` cache assigned explicitly; tests enumerated (including `trade`, `cabinet`, `tick`, `world`, `save-v4`).
- **B20. Gates could pass with the system inert.** **Resolved:** non-vacuity bands (≥1 non-reaction capture, ≥1 rupture, ≥1 restoration attempt, ≥1 autonomy grant, or a written justification); “non-reaction” defined as `ideaDominant !== 'reaction'`; attempts logged.

## 3. Resolved decisions

1. **Capture gate (resolved 2026-12-05).** The user chose the **material-project score**: power-weighted per-interest affinity = base material affinity + presence weight, with a score floor, a margin and a hold period. The conviction-only score was spiked and failed (reaction 0.774 vs liberal 0.111 at 2004); the base affinity is the correction. The 50 % idea gate and the binary coalition-share variant remain rejected.
2. **Performance envelope (resolved 2026-12-05).** Keep **9 s** and prove margin by caching and skipping ineligible nations; an overshoot is STOP-and-REPORT for user approval, not a silent weakening.

## 4. Evidence pointers

- Theory scratch: `/tmp/opencode/018-attack-theory/{seed-probe,trajectory-probe,transitions-sim,org-probe}.mjs`.
- Implementation measurements: `/tmp/opencode/018-attack-impl/` (call-site inventory, save-size projection, tick-1 capture count).
- Spike: `wiki/evidence/018-spike-REPORT.md` (presence-only, material-project, tuned material; FAIL on the idea axis; mechanical fixes identified).
- Measured seed/regime/idea histograms reproduced in the phase log above.
