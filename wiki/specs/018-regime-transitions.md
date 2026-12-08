# Spec 018 — Regime transitions (stage 3.5: the state becomes an outcome)

Status: **attacked → amended → calibrated spike PASS (durable ruptures)** · Author: orchestration session 2026-12-05 · Baseline: git tag `spec-017-clean` · Evidence: `wiki/evidence/018-spec-attack-REPORT.md`, `wiki/evidence/018-spike-REPORT.md`
Related: ADR-005 (framework), ADR-006 §1–§4/§8 (state, tick, cabinet, observability), spec 013 (engine core), spec 014 (interests/cabinets), spec 015 (relations/war), spec 016 (trade), spec 017 (ideas/technology, save v7).
Scope: ADR-006 stage 3.5, **regime transitions**. Decouple regime (institutions) from ideology (doctrine); nine regimes and seven doctrines; emergent capture, concession and rupture; live ruling bloc; access/legal convergence; thin counterrevolution; gated autonomy; defeat as an accelerant; player capture stance; save v8. Headless `src/engine/` only. Git baseline and commit protocol.
**Out of scope:** the player layer and UI (019); the full 8C side-switch (019); sovereignty, independence, `kind` change, territory, ownership, secession (019+); foreign-imposed regimes and foreign patrons (019+); international recognition changes (019); any trade mechanic change (016 owns it); any new war mechanic (015 owns it); date scripting. **019 flags carried forward:** player layer, 8C-full restoration side-switch, independence and recognition, imposed regimes, dynamic ownership. No terminal loss: capture transforms the situation; the session continues.

## 0. Confirmed decisions

All values marked `candidate` are pinned by the §10 spike before dispatch. The model is **1B + 2A' + 3D' + 4B + 5C + 6C + 7C/7D + thin counterrevolution + 8C-lite + 9B + 10B + 11A**.

| #   | Decision            | Choice                                                                                                                                                                                                                                                                                                  |
| --- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Scope               | **1B:** regime and ideology are separate axes. A capture changes doctrine inside the same institutions; a rupture changes the institutions too. Sovereignty and territory stay out.                                                                                                                     |
| 2   | Trigger             | **2A':** two-tier threshold event. Detection runs at step 5 using the previous world-step idea shares; application is deferred to the end of the tick and takes effect next month. No new RNG.                                                                                                          |
| 3   | Gate                | **3D':** the state changes when a challenger **doctrine out-scores the incumbent doctrine inside the ruling coalition** by a margin for a hold period, with an absolute floor. Capture is the score lead; concession adds the crisis/legitimacy condition; rupture uses the incumbent's score collapse. |
| 4   | Stability           | **4B:** doctrine-score margin plus a hold period; tiered cooldowns; rupture only after a consolidation period; legitimacy shock on change.                                                                                                                                                              |
| 5   | Vocabulary          | **5C:** seven doctrines (`reactionary, liberal, nationalist, labour, mercantile, theocratic, customary`) and nine regimes (add `military`, `one_party`).                                                                                                                                                |
| 6   | Rupture destination | **6C:** doctrine defines a feasible set; the dominant bloc and coercion choose within it, with membership enforced. Sovereign nations may rupture; all nations may capture doctrine.                                                                                                                    |
| 7   | Speed and coalition | **7C:** regime, doctrine, coercion and legitimacy switch at the event; access/legal converge over `ACCESS_DRIFT` months. **7D:** ruling bloc recomputed live each month before ideas.                                                                                                                   |
| 8   | Counterrevolution   | Thin: deterministic restoration contest during consolidation, restoration or military hybrid, one attempt per transition. No foreign patrons.                                                                                                                                                           |
| 9   | Player continuity   | **8C-lite:** on capture, a stance (`accept` / `resist`) with a deadline and default `accept`; **8C-full side-switch is a 019 requirement.**                                                                                                                                                             |
| 10  | National question   | **9B:** boolean autonomy, granted only as a gated concession; persistent national-question effect; **international recognition stays in 019.**                                                                                                                                                          |
| 11  | War defeat          | **10B:** defeat shocks legitimacy/coercion/debt and contradictions and counts toward the crisis half; no imposed regime.                                                                                                                                                                                |
| 12  | Observability       | **11A:** bounded global `transitions` ring, per-nation `lastTransition`, cause and decisive condition; save v8 with `migrateV7`; outcome mixes logged as bands, not hard-gated.                                                                                                                         |
| 13  | Idea calibration    | **Part C:** reaction weight 1.5 → 1.2 (theocratic/customary 1.25); replace the reaction-only suppression exemption with an **incumbent-only** exemption; optional +10 post-capture conversion. The spike re-pins the 1804 idea anchor.                                                                  |

**Numbering correction:** specs 015–017 reserved "018" for player actions/UI. This spec takes 018 for regime transitions; the player layer becomes **019**, and the correction is recorded in `wiki/specs/INDEX.md` and the handoff at dispatch.

**Attack finding that changed decision 3.** The first attack measured 77 doctrine captures at tick 1 and 0 ruptures over 2400 ticks: the seed itself satisfied the 50 % _idea_ gate, and after capture the doctrine self-weight prevented any second overtaking. A second spike showed that a conviction-only score also inherits 017's reactionary equilibrium (reaction median score 0.774 vs liberal 0.111 at 2004). The gate now measures the **material project of the ruling coalition**: each group's voting power is multiplied by a blend of its material base affinity and its current presence in the doctrine, summed and normalised. A capitalist/official coalition can therefore capture a reactionary state even while most of the country remains reactionary, because that coalition controls the treasury, the offices and the army; the new doctrine then grows the idea through its weights and access. This is the "balance of forces" reading of ADR-005, not an opinion poll.

## 1. Architecture and integration contract

### 1.1 Modules

- **New** `src/engine/transitions.js`: vocabulary helpers (`NATION_REGIMES`, `DOCTRINES`, `DOCTRINE_FOR_IDEA`, `DOCTRINE_AFFINITY`, `FEASIBLE_REGIMES`), signal helpers (`doctrineScore`, `challengerDoctrine`, `suzerainOf`), detection (`captureOf`, `concessionOf`, `ruptureOf`, `restorationOf`), application (`applyTransition`, `applyAutonomy`, `applyDefeatShock`, `recomputeOrganisation`), drift (`driftAccess`), records (`recordTransition`), and the 8C-lite event (`captureChoiceFor`).
- **Changed:** `politics.js` (nine regimes, seven doctrines, seed mapping, new tables), `interests.js` (`DOCTRINE_ACCESS`, `AUTONOMY_ACCESS`, `targetAccessFor`, live `rulingBloc` helper), `state.js` (v8/engine 6 schema, seed, invariants), `tick.js` (live bloc and access drift; step-5 detection; deferred application), `world.js` (no new step; the transition application is after `worldStep`), `ideas.js` (doctrine weights, legacy alias rows, `SUPPRESSION_BONUS`/`REACTION_REGIMES` rows, national-question payoff), `contradictions.js` (autonomy/extraction and label fixes), `cabinet.js` (`checkRupture` skip guard, per-nation last repression/concession ticks), `war.js` (defeat shock), `diplomacy.js`/`relations.js`/`instruments.js` (read stored `nation.ideology`; doctrine-keyed bias; structural cache invalidation), `bulletins.js` (new kinds), `save.js` (v8 codecs, `assertV7Invariants`, `migrateV7`, projections), `index.js`, `package.json`.

### 1.2 Tick order (amended)

```
1. material          (unchanged; reads previous-tick tech)
2. interests         + driftAccess + refreshPowers + live rulingBloc
3. contradictions    (unchanged)
4. cabinets          (unchanged)
5. outcomes          018 detection (previous world-step shares) → pendingTransition
                     if pending: skip 013 checkRupture for that nation
                     else:     013 checkRupture as before
6. world             relations → diplomacy → prices → ideas → war → technology
7. records           + apply pendingTransition(s), effective next tick
```

- Detection at step 5 uses the idea shares produced by the **previous** world step (one-tick lag, like technology and material). It uses the current live bloc.
- Application at step 7 changes regime/doctrine, coercion, legitimacy, cooldowns, access targets, records and the player capture event. Access drift begins on the next tick. The month's world step resolves under the old order.
- `tickMaterial` (013) keeps `world = null` and must not invoke detection, drift or transitions.
- One transition per nation per tick. Detection precedence: capture → concession → rupture → restoration; the first match wins.

### 1.3 Determinism

- Sorted nation ids; simultaneous detection; **no new RNG draws**. All arithmetic is deterministic and 6 dp (`round6`).
- The 6C destination is a deterministic ordered test; ties resolve by the canonical regime order.

## 2. Vocabulary

### 2.1 Regimes (institutions)

`NATION_REGIMES` (canonical order): `absolutist, constitutional, colonial, plantation, theocratic, communal, military, one_party, none`.

- `military` and `one_party` are **never seeded in 1804**; they are reachable only by rupture.
- `colonial` remains the 1804 regime for dependent kinds; `none` for `unexplored`.

### 2.2 Doctrines (governing ideology)

`DOCTRINES` (canonical order): `reactionary, liberal, nationalist, labour, mercantile, theocratic, customary`.

Idea→doctrine: `liberalism → liberal`, `nationalism → nationalist`, `labour_organisation → labour`, `reaction → reactionary`.

`DOCTRINE_INCUMBENT_IDEA` (the idea a doctrine favours; used for the suppression exemption):

| doctrine    | incumbent idea        |
| ----------- | --------------------- |
| reactionary | `reaction`            |
| liberal     | `liberalism`          |
| nationalist | `nationalism`         |
| labour      | `labour_organisation` |
| mercantile  | `liberalism`          |
| theocratic  | `reaction`            |
| customary   | `reaction`            |

`DOCTRINE_AFFINITY(interest, doctrine)` is 0–1. For the four idea-doctrines it is a **blend of material base and current conviction**:

`affinity(i,d) = (1 − PRESENCE_WEIGHT) × BASE_AFFINITY(i,d) + PRESENCE_WEIGHT × presence(i, idea(d))/100`

with `PRESENCE_WEIGHT` candidate 0.4. The base is the coalition's **material project**: a rising capitalist coalition can carry liberalism before the population is liberal; the capture then grows the idea through the new doctrine's weights and access. Non-idea doctrines use the base only.

Base affinities, idea-doctrines (candidate):

| interest     | reactionary | liberal | nationalist | labour |
| ------------ | ----------- | ------- | ----------- | ------ |
| landed       | 0.8         | 0.2     | 0.4         | 0.05   |
| planters     | 0.7         | 0.2     | 0.3         | 0.05   |
| peasantry    | 0.3         | 0.2     | 0.4         | 0.3    |
| artisans     | 0.2         | 0.5     | 0.4         | 0.6    |
| labour       | 0.05        | 0.3     | 0.3         | 0.9    |
| capital      | 0.3         | 0.8     | 0.4         | 0.1    |
| officials    | 0.4         | 0.6     | 0.6         | 0.3    |
| clergy       | 0.8         | 0.1     | 0.4         | 0.1    |
| military     | 0.7         | 0.2     | 0.7         | 0.1    |
| pastoralists | 0.4         | 0.2     | 0.4         | 0.2    |
| coerced      | 0.3         | 0.1     | 0.2         | 0.4    |

Base affinities, non-idea doctrines (candidate):

| interest     | mercantile | theocratic | customary |
| ------------ | ---------- | ---------- | --------- |
| landed       | 0.2        | 0.3        | 0.4       |
| planters     | 0.6        | 0.2        | 0.2       |
| peasantry    | 0.1        | 0.2        | 0.5       |
| artisans     | 0.3        | 0.2        | 0.3       |
| labour       | 0.1        | 0.1        | 0.2       |
| capital      | 0.8        | 0.2        | 0.2       |
| officials    | 0.5        | 0.3        | 0.3       |
| clergy       | 0.1        | 0.9        | 0.3       |
| military     | 0.2        | 0.2        | 0.2       |
| pastoralists | 0.1        | 0.2        | 0.6       |
| coerced      | 0.2        | 0.1        | 0.2       |

`doctrineScore(nation, doctrine) = Σ_{i ∈ rulingBloc} voteFor(i) × affinity(i, doctrine) / Σ_{i ∈ rulingBloc} voteFor(i)`, clamped 0–1; 0 if the bloc is empty. The bloc is the live top-3. This is an **absolute, power-weighted project** — distinct from 017's relative, regime-weighted `ideaShare`, which remains for the idea model and legitimacy. The gate uses the doctrine score; the idea share is a diagnostic.

### 2.3 1804 seed mapping

`regimeFor` is **unchanged** (it depends on name, archetype and dev). Doctrine is mapped from its output; there is no `SEED_REGIME_BY_KIND`.

| 1804 regime    | seed doctrine | basis                              |
| -------------- | ------------- | ---------------------------------- |
| absolutist     | reactionary   | `regimeFor` default                |
| constitutional | liberal       | dev ≥ 55 and industrial/mercantile |
| colonial       | mercantile    | dependent kind                     |
| plantation     | mercantile    | plantation archetype               |
| theocratic     | theocratic    | `THEOCRATIC_NAMES`                 |
| communal       | customary     | de-facto/customary/contested       |
| none           | customary     | unexplored                         |
| military       | —             | not seeded                         |
| one_party      | —             | not seeded                         |

Measured 1804 (2026-12-05): regimes `{absolutist 99, communal 134, colonial 84, constitutional 9, plantation 2, theocratic 4, none 1}`; doctrines `{reactionary 99, customary 135, mercantile 86, liberal 9, theocratic 4}`; total 333, populated 332. Idea anchors: reaction adopted 314 / dominant 319; liberal adopted 9 / dominant 13.

`migrateV7` maps legacy names: `absolutism → reactionary`, `constitutionalism → liberal`, `mercantilism → mercantile`, `theocratic → theocratic`, `customary → customary`.

### 2.4 Doctrine idea weights (`IDEOLOGY_WEIGHT`)

Columns: `nationalism, liberalism, labour_organisation, reaction`. Rows 1–5 are the 017 values renamed; rows 6–7 are **candidate**.

| doctrine    | nationalism | liberalism | labour | reaction |
| ----------- | ----------- | ---------- | ------ | -------- |
| reactionary | 1.0         | 0.5        | 0.5    | **1.2**  |
| liberal     | 1.0         | 1.5        | 1.0    | 0.5      |
| mercantile  | 1.0         | 1.5        | 0.5    | 1.0      |
| theocratic  | 0.75        | 0.5        | 0.5    | **1.25** |
| customary   | 1.0         | 0.5        | 0.5    | **1.25** |
| nationalist | 1.5         | 0.5        | 0.5    | 1.0      |
| labour      | 0.5         | 0.75       | 1.5    | 0.25     |

The three bold reaction values are the **Part C calibration** (pre-calibration 1.5 / 1.5 / 1.5). All other rows are unchanged. The spike re-pins the 1804 idea anchor after this change.

**Legacy aliases (v7 migration only):** `absolutism` (copy of reactionary), `constitutionalism` (liberal), `mercantilism` (mercantile), `theocratic`, `customary`. The v8 invariant accepts only the seven doctrines; `migrateV6` seeds through the aliases, and `migrateV7` maps the stored name.

### 2.5 Doctrine instrument bias (`IDEOLOGY_BIAS`)

Rows 1–5 are the 017 values renamed; rows 6–7 are **candidate**. `instruments.js` builds its bias vectors from `DOCTRINES`, and `ideologyBiasFor(doctrine)` takes a doctrine, not a regime.

| doctrine    | fiscal | coercive | legislative | patronage | infrastructure |
| ----------- | ------ | -------- | ----------- | --------- | -------------- |
| reactionary | 1.0    | 1.15     | 0.9         | 1.05      | 1.0            |
| liberal     | 1.05   | 0.9      | 1.15        | 1.0       | 1.05           |
| mercantile  | 1.1    | 1.0      | 0.95        | 1.0       | 1.05           |
| theocratic  | 1.0    | 1.0      | 0.9         | 1.15      | 0.95           |
| customary   | 0.95   | 1.05     | 1.0         | 1.0       | 0.9            |
| nationalist | 1.0    | 1.15     | 1.0         | 1.1       | 1.0            |
| labour      | 1.1    | 0.9      | 1.15        | 1.0       | 1.1            |

### 2.6 Doctrine access deltas (`DOCTRINE_ACCESS`, candidate)

Sparse; applied to the **target** access/legal after a nation's first transition (§3.7). Legal uses `0.5 × accessDelta`. The 1804 stored access/legal stay exactly as the 017 regime tables, so 013–017 anchors remain exact at t=0.

| doctrine    | positive deltas                                  | negative deltas              |
| ----------- | ------------------------------------------------ | ---------------------------- |
| reactionary | landed +0.10, clergy +0.10, military +0.05       | labour −0.10, artisans −0.05 |
| liberal     | capital +0.15, artisans +0.10, officials +0.05   | landed −0.05                 |
| nationalist | officials +0.10, military +0.10, peasantry +0.05 | capital −0.05                |
| labour      | labour +0.25, artisans +0.10, peasantry +0.05    | capital −0.10, landed −0.15  |
| mercantile  | capital +0.15, officials +0.05                   | peasantry −0.05              |
| theocratic  | clergy +0.15, officials +0.05                    | labour −0.05                 |
| customary   | landed +0.05, peasantry +0.05                    | capital −0.05                |

### 2.7 Autonomy access deltas (`AUTONOMY_ACCESS`, candidate)

Sparse; applied while `autonomy` is true, on top of regime and doctrine. Legal uses `0.5 × accessDelta`.

| positive                                                                                       | negative                        |
| ---------------------------------------------------------------------------------------------- | ------------------------------- |
| landed +0.05, peasantry +0.05, artisans +0.05, labour +0.05, capital +0.05, pastoralists +0.05 | officials −0.05, planters −0.10 |

### 2.8 New regime tables (candidate)

`ACCESS` (11 interests: landed, planters, peasantry, artisans, labour, capital, officials, clergy, military, pastoralists, coerced):

| regime    | landed | planters | peasantry | artisans | labour | capital | officials | clergy | military | pastoralists | coerced |
| --------- | ------ | -------- | --------- | -------- | ------ | ------- | --------- | ------ | -------- | ------------ | ------- |
| military  | 0.5    | 0.4      | 0.05      | 0.1      | 0.0    | 0.4     | 0.7       | 0.3    | 1.0      | 0.05         | 0.0     |
| one_party | 0.3    | 0.3      | 0.25      | 0.35     | 0.5    | 0.3     | 0.9       | 0.2    | 0.6      | 0.2          | 0.05    |

`LEGAL`:

| regime    | landed | planters | peasantry | artisans | labour | capital | officials | clergy | military | pastoralists | coerced |
| --------- | ------ | -------- | --------- | -------- | ------ | ------- | --------- | ------ | -------- | ------------ | ------- |
| military  | 0.7    | 0.6      | 0.1       | 0.2      | 0.05   | 0.6     | 0.7       | 0.4    | 0.9      | 0.2          | 0.0     |
| one_party | 0.5    | 0.5      | 0.4       | 0.5      | 0.7    | 0.5     | 0.8       | 0.3    | 0.6      | 0.4          | 0.1     |

`ORG_MULT`: `military 0.6`, `one_party 1.1`. `REGIME_BONUS`: `military 12`, `one_party 6`. `SUPPRESSION_BONUS`: `military 0.30`, `one_party 0.25` (candidate). `REACTION_REGIMES` adds `military`, `one_party`.

### 2.9 Ideology index for relations/diplomacy

`IDEOLOGY_INDEX` preserves the five legacy indexes so the 015 stance anchors hold: `reactionary 0`, `theocratic 1`, `customary 2`, `mercantile 3`, `liberal 4`. `nationalist 3` and `labour 4` are the least disruptive mapping (same scale, no `/3` change); the spike may refine them. The function reads stored `nation.ideology`.

### 2.10 Idea-axis calibration (Part C, candidate)

The spike measured a reactionary idea equilibrium (321/332, mean 86.60) even when the doctrine axis moved. Three bounded levers:

1. **Reaction weight:** `IDEOLOGY_WEIGHT` reaction 1.5 → **1.2** for `reactionary`; 1.5 → **1.25** for `theocratic`/`customary`. All other rows unchanged.
2. **Incumbent-only suppression exemption:** replace the hard-coded reaction exemption with `suppression(idea) = 0` for the incumbent doctrine's idea (`DOCTRINE_INCUMBENT_IDEA`) and the normal formula for every other idea; `hide` is 1 for the incumbent and `1 − SUPPRESSION_HIDE × suppression` for the others. A liberal or labour state can therefore suppress reaction; a reactionary state suppresses liberalism/labour, as before. `REACTION_SUPPRESSION_SCALE = 1.0` (no special reaction factor).
3. **Optional post-capture conversion:** on a capture/concession/rupture, for each ruling-bloc interest, `presence(new idea) = clamp(max(presence, 10) + CAPTURE_CONVERSION, 0, 100)` with candidate 10. This models the state's ideological apparatus. The spike tests with and without; if levers 1–2 suffice, the boost is dropped.

The 1804 idea anchor will move; the spike re-pins it and Part A updates the `ideas`/`dynamics` tests. The old reaction-only exemption is removed; the incumbent idea is the only one exempt under its own regime.

## 3. Transition model

### 3.1 Signals

- `doctrineScore` per doctrine (§2.2), from the live ruling bloc and the stored per-interest presence/base affinity.
- `doctrineLead` per nation: `{ doctrine, months }`; reset when the challenger or the lead changes.
- `ideaShare`, `ideaSocial`, `ideaDominant` (017), as diagnostics and for the national question.
- `nation.rulingBloc` (live top-3 by `voteFor`).
- `contradiction.intensity` / `deriveTier` (antagonistic at ≥70).
- `legitimacy`, `coercion`, `debtRatioOf(nation)`.
- `lastTransition`, `transitionCooldown`, `captureChoice`, `playerSide`, `autonomy`, `lastRepressionTick`, `lastConcessionTick`.

`challengerDoctrine(nation)` is the doctrine with the highest `doctrineScore` other than `nation.ideology`; `challengerScore` is that score. There is no binary carrier set and no 50 % idea share.

### 3.2 Capture (doctrine changes, institutions stay)

All nations are eligible. Fire when **all** hold:

1. A challenger doctrine exists (§3.1).
2. `challengerScore >= DOCTRINE_FLOOR` (candidate 0.35).
3. `challengerScore - doctrineScore(nation.ideology) >= DOCTRINE_MARGIN` (candidate 0.10).
4. The same challenger holds that lead for `DOCTRINE_HOLD` consecutive months (candidate 6). `doctrineLead` increments; a different challenger or a lead below the margin resets it.
5. `world.clock.tick >= max(MIN_TRANSITION_TICK, transitionCooldown)` (candidate 12).
6. The nation is populated and has a roster.

Effect: `nation.ideology = challenger`; regime unchanged; `transitionCooldown = tick + CAPTURE_COOLDOWN` (24); legitimacy `- CAPTURE_LEGITIMACY` (3); coercion recomputed from the current regime after the legitimacy shock; `lastTransition` recorded with cause `capture`; `doctrineLead = null`; access/legal targets update; `regime_capture` bulletin for the player.

### 3.3 Concession (the incumbent breaks before a majority)

All nations are eligible. Fire when **all** hold:

1. A contradiction is antagonistic **or** `national-question` is trenchant/antagonistic.
2. `legitimacy < threshold`, where `threshold = CONCESSION_LEGITIMACY (40) + (tick - lastRepressionTick < REPRESSION_WINDOW (12) ? REPRESSION_CONCESSION_PENALTY (10) : 0) - (tick - lastConcessionTick < REPRESSION_WINDOW ? CONCESSION_BONUS (5) : 0)`.
3. `challengerScore >= CONCESSION_FLOOR` (0.30).
4. `challengerScore - doctrineScore(nation.ideology) >= CONCESSION_MARGIN` (0.05).
5. `world.clock.tick >= max(MIN_TRANSITION_TICK, transitionCooldown)`.

Effect: as capture, cause `concession`; regime unchanged. `lastConcessionTick = tick`. This is the crisis path that can install a doctrine without a majority. It does not change institutions; rupture can follow after consolidation.

### 3.4 Rupture (institutions change)

Eligibility: `nation.kind === 'sovereign'` (candidate; spike may widen to `de-facto`/`customary`). Dependent nations may capture doctrine but never rupture.

Fire when **all** hold:

1. `lastTransition` cause `capture` or `concession`; `tick - lastTransition.tick >= CONSOLIDATION` (24).
2. Incumbent collapse: `doctrineScore(nation.ideology) < RUPTURE_SCORE` (0.55).
3. `challengerScore >= RUPTURE_CHALLENGER` (0.35) and `challengerScore >= doctrineScore(nation.ideology)`; no fixed second lead, because the challenger lead is structurally absent after a capture.
4. Crisis: `(debtRatio > RUPTURE_DEBT (2) AND legitimacy < RUPTURE_LEGITIMACY (40))` **or** `(coercion < RUPTURE_COERCION (30) AND legitimacy < RUPTURE_LEGITIMACY)` **or** `(a contradiction is antagonistic AND legitimacy < RUPTURE_CRISIS_LEGITIMACY (35))`.
5. `world.clock.tick >= transitionCooldown`.

**6C destination.** `feasible = FEASIBLE_REGIMES[doctrine]`:

| doctrine    | feasible regimes                    |
| ----------- | ----------------------------------- |
| reactionary | absolutist, military, theocratic    |
| liberal     | constitutional, military            |
| nationalist | one_party, constitutional, military |
| labour      | one_party, constitutional           |
| mercantile  | constitutional, absolutist          |
| theocratic  | theocratic, absolutist              |
| customary   | communal, absolutist                |

Each rule must select a member of `feasible`; otherwise it is skipped:

1. `military` if feasible and the military interest is top-2 and (`legitimacy < MILITARY_LEGITIMACY (35)` or `coercion >= MILITARY_COERCION (60)`).
2. `one_party` if feasible and labour, artisans or peasantry is top-2 and `doctrineScore(nation.ideology) >= ONE_PARTY_SCORE (0.50)` and the ruling bloc's average organisation `>= ONE_PARTY_ORG (25)`.
3. `theocratic` if feasible and clergy is top-2 and `legitimacy >= THEOCRATIC_LEGITIMACY (50)`.
4. `absolutist` if feasible and landed is top-2 and peasantry is not.
5. `constitutional` if feasible and capital or officials is top-2.
6. `communal` if feasible and peasantry or pastoralists is top-2.
7. Otherwise the first regime in the feasible canonical order.

Effect: `nation.regime = destination`; doctrine unchanged; `transitionCooldown = tick + RUPTURE_COOLDOWN` (120); legitimacy `- RUPTURE_LEGITIMACY` (10); coercion recomputed; every interest's `organisation = round6(organisationFor(id, nation, newRegime))`; `lastTransition` cause `rupture`; access/legal targets update; `regime_rupture` bulletin.

### 3.5 Stability, precedence and cooldowns

- One transition per nation per tick; precedence capture → concession → rupture → restoration.
- `DOCTRINE_MARGIN` and `DOCTRINE_HOLD` are the capture brake. The doctrine self-weight is the consolidation force; the spike measures reversals.
- Capture and concession set a 24-month cooldown; rupture and restoration set a 120-month cooldown that also blocks capture.
- Rupture requires a 24-month consolidation after a capture/concession.
- Restoration is exempt from `transitionCooldown` during its window; it is the counter-move.

### 3.6 Access drift and live bloc

- `targetAccessFor(nation)` = `ACCESS[regime]` + (if the nation has transitioned) `DOCTRINE_ACCESS[ideology]` + (if `autonomy`) `AUTONOMY_ACCESS`, clamped 0–1; legal uses the same deltas with the 0.5 factor.
- Each tick before `refreshPowersShared`: `access = round6(clamp(access + (target - access) / ACCESS_DRIFT, 0, 1))`; same for legal. `ACCESS_DRIFT` candidate 18.
- At t=0 the stored access/legal remain the 017 values (no delta); the 1804 anchors stay exact.
- `nation.rulingBloc = rulingBlocFor(...)` each tick after `refreshPowersShared`, before ideas. At t=0/tick 1 the live bloc matches the seed.

### 3.7 Defeat shock

In `war.js`, after `applyPeaceTerms` and before the war is removed, for each nation on the losing side (not just the first):

- `legitimacy = round6(clamp(legitimacy - DEFEAT_LEGITIMACY, 0, 100))` with `DEFEAT_LEGITIMACY = 3` **additional** to the existing 015 −5 (total −8).
- `coercion = round6(clamp(coercion - DEFEAT_COERCION, 0, 100))` (5).
- `debt = round6(clamp(debt + DEFEAT_DEBT × annualRevenueOf(nation), 0, 3 × annualRevenueOf(nation)))` (0.5).
- `fiscal-consent` and `world-subordination` each `+ DEFEAT_CONTRADICTION` (5) **additional** to the existing +5 (total +10), clamped 0–100.
- Draws and no-loser wars: no shock. No imposed regime, no `kind`/`clientOf` change beyond 015's terms.
- G9 asserts `debt <= 3 × annualRevenueOf(nation)` immediately after the shock.

## 4. Counterrevolution (thin)

- After a capture/rupture/concession, `lastTransition` stores `id`, `from {regime, ideology, bloc, idea}`, `to {regime, ideology}`, `transitionTick` and `restorationAttempted`.
- Window: `age = tick - transitionTick`; `CONSOLIDATION <= age <= RESTORATION_WINDOW` (candidate 60). Restoration is exempt from `transitionCooldown`.
- Gate: `doctrineScore(from.ideology) >= RESTORATION_SCORE` (candidate 0.35); the displaced bloc is filtered to interests that still exist.
- Deterministic contest: `oldStrength = doctrineScore(from.ideology) × (1 + avgOrganisation(displaced)/100)`; `newStrength = doctrineScore(nation.ideology) × (1 + avgOrganisation(current bloc)/100)`. Player stance multiplies `oldStrength` by `1 + RESTORATION_STANCE` (resist) or `1 - RESTORATION_STANCE` (accept), candidate 0.10.
- If `oldStrength > newStrength × RESTORATION_RATIO` (candidate **0.8** for captures/concessions), restore; otherwise the attempt fails. For a transition whose cause is `rupture`, use `RUPTURE_RESTORATION_RATIO` (candidate **1.0**) instead: the six rupture restorations tie at ratio 1.000000, so the strict `>` fails and all six survive. The spike measured 6/6 durable ruptures at 1.0 versus 0/6 at 0.8.
- Outcome on success: if `from.regime` is in `FEASIBLE_REGIMES[from.ideology]`, restore it; else `military` with `from.ideology` if feasible; else restore the doctrine only.
- Effect: `restorationAttempted = true`; on success set the restored order, `transitionCooldown = tick + RUPTURE_COOLDOWN`, legitimacy `- RUPTURE_LEGITIMACY`, access targets update, `regime_restoration` bulletin; on failure only the flag and a record.
- One attempt per transition. A later transition replaces `lastTransition` and starts a new cycle. Concession is counter-revolutionable on the same terms.
- No foreign patrons, no exile armies, no territory change.

## 5. Autonomy and the national question

- Autonomy is a **boolean** on a dependent nation (`kind` in `EXTRACTION_KINDS`). `kind` and `clientOf` stay unchanged. **International recognition is not changed in 018**; the flag is the status, and 019 owns recognition/independence.
- Grant gate, on a **nationalist capture or concession** with `autonomy === false`:
  1. The capture or concession fired.
  2. Metropole weakness: suzerain (`clientOf ?? domainOf(world, id)`, with self/missing/partitioned → false) is at war, or its `legitimacy < AUTONOMY_METROPOLE_LEGITIMACY` (40), or the relation stance `<= AUTONOMY_STANCE` (−40); **or** `doctrineScore(nationalist) >= AUTONOMY_SCORE` (0.40).
- Effect: `autonomy = true`; access target includes `AUTONOMY_ACCESS`; the national-question input is multiplied by `AUTONOMY_NQ_FACTOR` (0.7) persistently, and the legitimacy penalty uses the same factor; `autonomy_granted` bulletin.
- A **reactionary capture** sets `autonomy = false`, restores the input, adds `AUTONOMY_REVOKE_NQ` (10) to the national-question intensity, and emits `autonomy_revoked`.
- Sovereignty, independence, `kind`, recognition, territory are 019.

## 6. Player capture event (8C-lite)

- On a player-nation transition, if `captureChoice === null`, set `captureChoice = { tick, stance: null, deadlineTick: tick + CAPTURE_CHOICE_DEADLINE (12), transitionId }` and emit `capture_choice`.
- The choice is injected through `options.playerStance` on a later tick; it is accepted only while `tick <= deadlineTick` and `stance === null`. Late input is ignored.
- `accept`: `stance = 'accept'`, `playerSide = 'government'`; co-opts the old bloc and lowers restoration odds by `RESTORATION_STANCE`.
- `resist`: `stance = 'resist'`, `playerSide = 'restoration'`; backs the old bloc and raises restoration odds by `RESTORATION_STANCE`.
- If no choice by the deadline, default `accept`; time always advances (ADR-006 §4).
- `playerSide` resets to `'government'` when the restoration window closes or the attempt resolves; `captureChoice` is cleared at the same time.
- Restoration eligibility starts at `lastTransition.tick + CONSOLIDATION` (24), after the 12-month deadline.
- 8C-full (the player directs the restoration bloc; the state runs on AI) is out of scope and flagged for 019. The `playerSide` field is the handoff.
- The player's cabinet still uses the normal budget and default drift; the stance is not an extra instrument.

## 7. Records, bulletins and save v8

### 7.1 Records

- `world.records.transitions` ring, cap `TRANSITION_RING` (240), with a monotonic `transitionSeq`: `{ id, nation, tick, date, cause, fromRegime, fromIdeology, toRegime, toIdeology, doctrine, score, decisive, fromBloc, toBloc }`.
- Per-nation `lastTransition`: same fields minus `nation`, plus `restorationAttempted`.
- `decisive` enum: `score`, `margin`, `hold`, `contradiction`, `legitimacy`, `coercion`, `debt`, `defeat`, `autonomy`, `contest`, `stance`. `score` is the challenger's doctrine score (6 dp) or `null` where it does not apply.
- `fromBloc`/`toBloc` store interest ids, filtered to existing interests on read (abolition can remove planters/coerced).
- Outcomes and world log unchanged.

### 7.2 Bulletins

New kinds: `regime_capture`, `regime_concession`, `regime_rupture`, `regime_restoration`, `autonomy_granted`, `autonomy_revoked`, `capture_choice`.

| kind               | source | target | severity | deadline |
| ------------------ | ------ | ------ | -------- | -------- |
| regime_capture     | world  | player | 2        | 3        |
| regime_concession  | world  | player | 2        | 3        |
| regime_rupture     | world  | player | 3        | 4        |
| regime_restoration | world  | player | 3        | 4        |
| autonomy_granted   | world  | player | 1        | 3        |
| autonomy_revoked   | world  | player | 1        | 3        |
| capture_choice     | world  | player | 3        | 12       |

Transition bulletins are **player-only**; the transitions ring records all AI events. Add the seven kinds to the `world.test` allowlist if they are pushed as world events.

### 7.3 Save v8

```js
WorldState {
  version: 8, engine: 6, clock, nations, player,
  meta, relations, wars, nonAggression,
  trade: { nu, pairs, ref, prices, routes },
  records: { bulletins, history, outcomes, worldLog, instrumentCounts, transitions, transitionSeq }
}
NationState += ideology: string            // stored doctrine (7)
NationState += autonomy: boolean
NationState += captureChoice: null | { tick, stance: null|'accept'|'resist', deadlineTick, transitionId }
NationState += playerSide: 'government' | 'restoration'
NationState += lastTransition: null | { id, tick, cause, fromRegime, fromIdeology, fromBloc, toRegime, toIdeology, restorationAttempted }
NationState += transitionCooldown: number
NationState += lastRepressionTick: number
NationState += lastConcessionTick: number
NationState += doctrineLead: null | { doctrine, months }
```

- `encodeV8`/`decodeV8`; `migrateV7` validates with `assertV7Invariants` (version 7/engine 5, no v8 fields), maps the legacy ideology names idempotently (`LEGACY_TO_DOCTRINE[name] ?? name`, then validate), sets `autonomy=false`, `captureChoice=null`, `playerSide='government'`, `lastTransition=null`, `transitionCooldown=0`, `lastRepressionTick=-Infinity` (encoded as a null sentinel or `-1`), `lastConcessionTick=-1`, `doctrineLead=null`, `records.transitions=[]`, `transitionSeq=0`.
- `assertInvariants` is the v8 profile and accepts only the seven doctrines; `assertV7Invariants` keeps the v7 body for `decodeV7` and `migrateV6` outputs. `migrateV6` seeds ideas through the legacy alias rows before `migrateV7`.
- `encodeV5`/`encodeV6`/`encodeV7` accept a v8 world and project; the shared `encodeNationV4` applies the exhaustive reverse map `reactionary→absolutism, liberal→constitutionalism, mercantile→mercantilism, theocratic→theocratic, customary→customary, nationalist→constitutionalism, labour→constitutionalism`.
- Save gate **< 2 MB @2004**. Measured budget: v7 @2004 **1,660,967 B**; ring 240 ≈ 80 KB; per-nation fields ≈ 45 KB; `lastTransition` ≈ 106 KB; projected **≈ 1.89 MB**. Migration is deterministic and byte-identical.

## 8. Tests and gates

| Gate                 | Measure                                                                                                                                                                                                                                                                                                                                                            |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| G1 schema            | v8/engine 6; 333 entities / 332 populated; 9 regimes; 7 doctrines; `autonomy` boolean; `captureChoice`/`playerSide`/`lastTransition`/`transitionCooldown`/`doctrineLead`/last-tick fields valid; 013–017 invariants retained; `assertV7Invariants` still passes v7 fixtures                                                                                        |
| G2 determinism       | identical `worldHash` at 1/12/120 ticks; save→load→tick identical; `migrateV7` deterministic and byte-identical                                                                                                                                                                                                                                                    |
| G3 1804 anchor       | exact seed regime/doctrine histogram (§2.3); stored access/legal identical to 017; **post-calibration** idea anchors reaction adopted 314 / dominant 315, liberal adopted 10 / dominant 17; **zero transitions before tick 12**; no transition at t=0                                                                                                              |
| G4 capture           | doctrine-score fixture: floor 0.35, margin 0.10, hold 6; the challenger doctrine changes, the regime stays; cooldown set; record valid; no capture before tick 12                                                                                                                                                                                                  |
| G5 concession        | antagonistic contradiction + scalar legitimacy threshold; last-repression penalty and last-concession bonus exact at the 12-month boundary; score floor 0.30 and margin 0.05; record valid                                                                                                                                                                         |
| G6 rupture           | incumbent score < 0.55 + consolidation + crisis; `challengerScore >= 0.35` and `>= incumbentScore`; one fixture per doctrine proving the destination is always in `FEASIBLE_REGIMES`; `military`/`one_party` reachable; dependent ineligible; organisation recomputed; cooldown set                                                                                |
| G7 counterrevolution | weak capture + strong old bloc: doctrine-score contest restores; strong capture: contest fails; `RESTORATION_RATIO=0.8` for captures/concessions, `RUPTURE_RESTORATION_RATIO=1.0` for ruptures (6/6 durable); `resist` shifts the contest, `accept` shifts it back; one attempt per transition; window `[24, 60]`; post-capture stance changes (cache invalidated) |
| G8 autonomy          | nationalist capture **or concession** in a dependent + metropole weakness or doctrine score 0.40; flag true; `AUTONOMY_ACCESS` applied; persistent NQ factor; reactionary capture revokes; `recognition`/`kind`/`clientOf` unchanged                                                                                                                               |
| G9 defeat            | scripted lost war: total legitimacy −8, coercion −5, debt +0.5×annual (clamped), contradictions +10 total; counts toward the crisis half; no imposed regime; `debt <= 3 × annualRevenueOf` immediately after                                                                                                                                                       |
| G10 player capture   | event on player capture; `options.playerStance` accept/resist; late input ignored; deadline default accept; `playerSide` reset; 8C-full absent                                                                                                                                                                                                                     |
| G11 live bloc        | top-3 changes with access/power; idea shares reflect the current bloc; t=0/tick-1 bloc matches seed                                                                                                                                                                                                                                                                |
| G12 records          | transitions ring valid, capped, sorted, live ids, causes and decisive values valid; `transitionSeq` monotonic; per-nation `lastTransition` valid; abolished-interest ids filtered                                                                                                                                                                                  |
| G13 save v8          | round-trip at 1804/2004/2400; `migrateV7` from v7 and v6; < 2 MB @2004; v7/v6/v5 codecs still pass; exhaustive v8→v7 projection; `assertV7Invariants`                                                                                                                                                                                                              |
| G14 performance      | 100 ticks < **9 s**; p95 non-refresh < 100 ms; refresh < 250 ms; transition detection ≤ **2 ms/tick**; the spike reports the margin; an overshoot is STOP-and-REPORT for user approval                                                                                                                                                                             |
| G15 regression       | all existing engine tests updated (ideology names, v8, 9 regimes, bulletin count); 17 Playwright; `check` + `format:check`; 015 stance anchors re-asserted; 0 NaN; 0 debt violations                                                                                                                                                                               |
| G16 no dates + git   | no year literal other than 1804; no calendar comparison; baseline tag `spec-017-clean`; A then B commits; `spec-018-clean`; clean tree                                                                                                                                                                                                                             |

**Logged, not gated (2400 ticks):** transition counts by cause and decade; 2004 regime/doctrine mix; reaction mean share and adoption count; **non-reaction defined as `ideaDominant !== 'reaction'` and also reported by doctrine**; counterrevolution attempts/successes; autonomy grants/revocations; max transitions per nation; reversals within 60 months; 0 NaN; `assertInvariants` every 120 ticks; perf and save size.

**Non-vacuity bands (spike):** at least one non-reaction capture, one rupture, one restoration attempt and one autonomy grant across 2400 ticks, or a written justification in the spike report. A system that is inert does not pass.

## 9. Candidate constants (spike-pinned)

All rows are **candidate** until the §10 spike report replaces them with measured values. No worker may dispatch on a candidate value.

| #   | Constant                               | Candidate                         | Note                               |
| --- | -------------------------------------- | --------------------------------- | ---------------------------------- |
| 1   | `DOCTRINE_FLOOR`                       | 0.35                              | capture                            |
| 2   | `DOCTRINE_MARGIN`                      | 0.10                              | lead over incumbent doctrine       |
| 3   | `DOCTRINE_HOLD`                        | 6                                 | consecutive months                 |
| 4   | `MIN_TRANSITION_TICK`                  | 12                                | burn-in; G3 asserts zero before it |
| 5   | `CAPTURE_COOLDOWN`                     | 24                                | months                             |
| 6   | `RUPTURE_COOLDOWN`                     | 120                               | months                             |
| 7   | `CONSOLIDATION`                        | 24                                | months                             |
| 8   | `CAPTURE_LEGITIMACY`                   | 3                                 | shock                              |
| 9   | `RUPTURE_LEGITIMACY`                   | 10                                | shock                              |
| 10  | `CONCESSION_LEGITIMACY`                | 40                                | threshold                          |
| 11  | `CONCESSION_FLOOR`                     | 0.30                              | score floor                        |
| 12  | `CONCESSION_MARGIN`                    | 0.05                              | score lead                         |
| 13  | `REPRESSION_WINDOW`                    | 12                                | months                             |
| 14  | `REPRESSION_CONCESSION_PENALTY`        | 10                                | threshold delta                    |
| 15  | `CONCESSION_BONUS`                     | 5                                 | threshold delta                    |
| 16  | `RUPTURE_SCORE`                        | 0.55                              | incumbent collapse; tuned          |
| 17  | `RUPTURE_DEBT`                         | 2                                 | debt ratio                         |
| 18  | `RUPTURE_LEGITIMACY`                   | 40                                | crisis                             |
| 19  | `RUPTURE_COERCION`                     | 30                                | crisis                             |
| 20  | `RUPTURE_CRISIS_LEGITIMACY`            | 35                                | contradiction crisis               |
| 21  | `MILITARY_LEGITIMACY`                  | 35                                | destination                        |
| 22  | `MILITARY_COERCION`                    | 60                                | destination                        |
| 23  | `ONE_PARTY_SCORE`                      | 0.50                              | destination                        |
| 24  | `ONE_PARTY_ORG`                        | 25                                | re-pinned from measured max 42.3   |
| 25  | `THEOCRATIC_LEGITIMACY`                | 50                                | destination                        |
| 26  | `ACCESS_DRIFT`                         | 18                                | months                             |
| 27  | `RESTORATION_WINDOW`                   | 60                                | age 24–60                          |
| 28  | `RESTORATION_SCORE`                    | 0.35                              | contest gate                       |
| 29  | `RESTORATION_RATIO`                    | 0.8                               | captures/concessions               |
| 30  | `RESTORATION_STANCE`                   | 0.10                              | multiplier                         |
| 31  | `AUTONOMY_METROPOLE_LEGITIMACY`        | 40                                | gate                               |
| 32  | `AUTONOMY_STANCE`                      | −40                               | gate                               |
| 33  | `AUTONOMY_SCORE`                       | 0.40                              | gate                               |
| 34  | `AUTONOMY_NQ_FACTOR`                   | 0.7                               | persistent                         |
| 35  | `AUTONOMY_REVOKE_NQ`                   | 10                                | intensity                          |
| 36  | `DEFEAT_LEGITIMACY`                    | 3                                 | additional; total −8               |
| 37  | `DEFEAT_COERCION`                      | 5                                 | shock                              |
| 38  | `DEFEAT_DEBT`                          | 0.5                               | × annual revenue                   |
| 39  | `DEFEAT_CONTRADICTION`                 | 5                                 | additional; total +10              |
| 40  | `CAPTURE_CHOICE_DEADLINE`              | 12                                | months                             |
| 41  | `TRANSITION_RING`                      | 240                               | records                            |
| 42  | `SUPPRESSION_BONUS` military/one_party | 0.30 / 0.25                       | candidate                          |
| 43  | `DOCTRINE_AFFINITY`                    | §2.2                              | material base + presence           |
| 44  | `PRESENCE_WEIGHT`                      | 0.4                               | base/presence blend                |
| 45  | save                                   | v8/engine 6, < 2 MB               |                                    |
| 46  | performance                            | 9 s / 100 ms / 250 ms; ≤2 ms/tick | keep 017 envelope                  |
| 47  | calibration                            | logged bands, non-vacuity         | no hard 2004 target                |
| 48  | `RUPTURE_CHALLENGER`                   | 0.35                              | rupture                            |
| 49  | `CAPTURE_CONVERSION`                   | 10                                | optional post-capture boost        |
| 50  | `IDEOLOGY_WEIGHT` reaction             | 1.2 / 1.25                        | Part C                             |
| 51  | suppression exemption                  | incumbent-only                    | Part C                             |
| 52  | `RUPTURE_RESTORATION_RATIO`            | 1.0                               | ruptures only; 6/6 durable         |

## 10. Spike plan and acceptance bands

The spike runs a scratch copy of the v8 model (or a worker-owned `src/engine/` branch) for 1804→2004 and pins §9.

**Measure:**

1. 1804 seed: exact histogram from §2.3; zero transitions before tick 12; idea anchors exact.
2. 2400-tick transitions: counts by cause and decade; doctrine-score distributions at capture and rupture; the base-versus-presence contribution to each score; the hold period actually achieved; incumbent collapse at rupture; max per nation; reversals within 60 months.
3. 2004 mix: regime counts, doctrine counts, reaction mean share and adoption count; non-reaction by idea (`ideaDominant !== 'reaction'`) and by doctrine; compare with the measured v7 baseline (315 adopted / 83.58 mean on the shipped engine; the 017 spike model's 323 / 86.8 is cited separately).
4. Counterrevolution: attempts and successes, contest strengths, player-stance sensitivity in a fixture.
5. Autonomy: grants and revocations; dependent nations only.
6. Organisation distribution: confirm the re-pinned thresholds are reachable (measured max 42.3).
7. Stability: 0 NaN, 0 invalid regimes/doctrines, 0 cooldown violations, 0 eligibility violations, 0 duplicate restoration attempts.
8. Performance: 100-tick and 2400-tick wall clock, p95, transition detection time; save size @2004; migration byte-identity.
9. Causal spot checks: one capture, one concession, one rupture, one restoration, each with a printed chain (interests → doctrine score → gate → decision → outcome).
10. Part C calibration: measure the 1804 idea anchor under the new weights and incumbent-only suppression; report the 2004 idea mean, non-reaction by idea, reaction adoption, and the reaction-conversion count; test the optional post-capture boost on/off.

**Soft bands (logged, not hard gates):**

- No nation exceeds `MAX_TRANSITIONS_PER_NATION` (candidate 6 per century) without a logged cause.
- At least one non-reaction capture, one rupture, one restoration attempt and one autonomy grant; if zero, the spike report justifies it and the spec returns to attack.
- Counterrevolution success rate 10–50 % of attempts; outside the band is a tuning signal.
- 2004 non-reaction (idea) above the measured v7 baseline; the actual number is logged, not gated.
- No date term in any gate; no transition at t=0; 1804 anchors exact.

**Spike report:** `wiki/evidence/018-spike-REPORT.md` with the measured table, pinned constants and any amendments.

**Spike result (2026-12-05): PASS (durable).** Final Part F run: 2004 idea mean **69.43**, reaction adopted **233**, non-reaction by idea **99** / doctrine **101**, doctrine mix R231/M65/L33/C2/N1; 2004 regime mix absolutist **93**, communal 134, colonial 84, **constitutional 15**, plantation 2, theocratic 4; 93 captures, 118 concessions, **6 ruptures** (6/6 survive 60 months and to 2004), 34 restorations, **1 autonomy grant**, max **6** transitions/nation, 59 returns, 6 reversals <60m, 0 NaN, 0 violations. `RUPTURE_RESTORATION_RATIO=1.0` is the exact brake: the six rupture restorations tie at ratio 1.000000, so the strict `>` fails and all six survive; captures/concessions keep `RESTORATION_RATIO=0.8`. Post-calibration 1804 anchor: reaction adopted **314** / dominant **315**, liberal adopted **10** / dominant **17**. Performance: transition overlay **4.26 ms/tick**, above the 2 ms/tick budget; Part B must cache and skip ineligible nations to stay under 9 s. **Residual:** all six ruptures chose `constitutional`; no `military`/`one_party` states appear in the natural run (fixtures only), so those forms remain a 019 tuning item.

## 11. Risks, residuals and out of scope

**Risks:**

1. **Material-project score + Part C calibration.** The base affinities may over-empower a coalition (too many captures) or remain too weak (still frozen); the spike measures both. Part C (reaction weight 1.2/1.25, incumbent-only suppression, optional +10 conversion) tests whether the idea axis can move; if it cannot, the root cause needs a dedicated 017 calibration spec.
2. **Ideology rename blast radius.** `ideologyFor(regime)` is called in diplomacy, relations, instruments and ideas; every call site must read stored `nation.ideology`; `IDEOLOGY_INDEX` and the relations `partsCache` must be updated and invalidated.
3. **Save v8 migration.** `assertV7Invariants`, widened codec guards, the exhaustive reverse map, `migrateV7` totality, `migrateV6` alias seeding; compare bytes, not whole worlds.
4. **Feedback oscillation.** Live bloc + doctrine weights + access drift can overshoot; the doctrine margin, hold period and cooldowns are the brakes; the spike measures reversals.
5. **Performance.** Baseline 8.47–8.55 s / 100 ticks against 9 s; transition detection must be skipped for ineligible nations and cached; an overshoot is STOP-and-REPORT.
6. **Counterrevolution/autonomy overlap 019.** Keep both thin; no foreign patrons, no territory, no recognition, no kind change.
7. **Scope.** This spec is larger than 017; the A/B split and the attack are mandatory.

**Residuals carried forward:** durable rupture is solved (6/6 survive 60 months and to 2004), but all six chose `constitutional`; no `military`/`one_party` states appear in the natural run (fixtures only, 019 tuning). The transition overlay measured **4.26 ms/tick** in the scratch, above the 2 ms budget; Part B must cache/skip to keep 100 ticks under 9 s. Technology remains industrial-only; independence and recognition are 019; UI is still legacy.

**Out of scope / 019 flags:** player layer and UI; 8C-full side-switch; independence, sovereignty, `kind`, recognition as a subject, territory and dynamic ownership; imposed regimes and foreign patrons; trade/war mechanic changes; date scripting; terminal loss.

## 12. Dispatch and git protocol

Git baseline: tag `spec-017-clean`, clean tree, local identity `World Atlas Engine <engine@localhost>`, no remote. **A lands before B; never parallel.** One commit per worker/fix; tag `spec-018-clean` at phase close.

**Part A — vocabulary, state, save v8, idea calibration (no transition logic):**

- `politics.js`: 9 regimes, 7 doctrines, seed mapping, new tables, `IDEOLOGY_INDEX` doctrine keys, doctrine-keyed `ideologyBiasFor`.
- `interests.js`: `targetAccessFor`, `DOCTRINE_ACCESS`, `AUTONOMY_ACCESS`, live-bloc helper.
- `state.js`: v8/engine 6, seed ideology, defaults, v8 invariants; `assertV7Invariants` may live here or in `save.js`.
- `save.js`: `encodeV8`/`decodeV8`/`migrateV7`, widened `encodeV5/V6/V7`, exhaustive reverse map, v7 profile.
- `diplomacy.js`, `relations.js` (`IDEOLOGY_INDEX`, stored ideology), `instruments.js` (doctrine-keyed bias).
- `ideas.js`: 7 doctrine rows + 5 legacy aliases, suppression/reaction rows, **Part C calibration** (reaction weight 1.2/1.25, incumbent-only suppression, optional `CAPTURE_CONVERSION`).
- `index.js` exports the Part A names.
- Tests: `state`, `trade`, `save-v8`, `save-v7`, `save-v6`, `save-v5`, `save-v4`, `cabinet`, `tick`, `world` (codec paths), `interests`, `ideas` (re-pinned weights/suppression), `dynamics` (re-pinned anchor), `instruments`, `diplomacy`, `relations`.
- Commit `spec-018(A): doctrine vocabulary, save v8 and idea calibration`.

**Part B — transitions, counterrevolution, autonomy, player event:**

- `transitions.js`: doctrine-score signals and hold, detection, 6C, drift, restoration contest, autonomy, defeat shock, capture choice, records; **cache one idea view per eligible nation, skip cooldown/unexplored/empty-roster nations, and measure ≤2 ms/tick**.
- `tick.js`: live bloc, access drift, step-5 detection, deferred application, `options.playerStance` plumbing.
- `world.js`: call the transition application after `worldStep`; no new world sub-step.
- `ideas.js`/`contradictions.js`: national-question payoff, autonomy factor, labels.
- `cabinet.js`: `checkRupture` skip guard, per-nation last repression/concession ticks.
- `war.js`: defeat shock.
- `bulletins.js`: seven kinds and the world allowlist.
- `relations.js`: `invalidateStructural` call on transition.
- `index.js`, `package.json`.
- Tests: `transitions`, `counterrevolution`, `autonomy`, `defeat`, `bulletins`, `dynamics`, `perf`, `anchors`, `world` (bulletin allowlist), `tick`, `cabinet`.
- Commit `spec-018(B): regime transitions`.

Before dispatch: this spec + attack report committed; the doctrine-score gate recorded; the spike run and constants pinned. A failing targeted check means **no commit**; the worker reports. Phase close once: `npm run test:engine` + `npm run verify` + `npm run qa:grid`, then docs/evidence, tag `spec-018-clean`, clean tree.
