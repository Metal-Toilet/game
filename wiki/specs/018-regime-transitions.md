# Spec 018 — Regime transitions (stage 3.5: the state becomes an outcome)

Status: **draft (pre-attack; candidate values not yet spike-pinned)** · Author: orchestration session 2026-12-05 · Baseline: git tag `spec-017-clean` · Evidence: pending `wiki/evidence/018-spec-attack-REPORT.md`, `wiki/evidence/018-spike-REPORT.md`
Related: ADR-005 (framework), ADR-006 §1–§4/§8 (state, tick, cabinet, observability), spec 013 (engine core), spec 014 (interests/cabinets), spec 015 (relations/war), spec 016 (trade), spec 017 (ideas/technology, save v7).
Scope: ADR-006 stage 3.5, **regime transitions**. Decouple regime (institutions) from ideology (doctrine); nine regimes and seven doctrines; emergent capture, concession and rupture; live ruling bloc; access/legal convergence; thin counterrevolution; gated autonomy; defeat as an accelerant; player capture stance; save v8. Headless `src/engine/` only. Git baseline and commit protocol.
**Out of scope:** the player layer and UI (019); the full 8C side-switch (019); sovereignty, independence, `kind` change, territory, ownership, secession (019+); foreign-imposed regimes and foreign patrons (019+); any trade mechanic change (016 owns it); any new war mechanic (015 owns it); date scripting. **019 flags carried forward:** player layer, 8C-full restoration side-switch, independence and recognition, imposed regimes, dynamic ownership. No terminal loss: capture transforms the situation; the session continues.

## 0. Confirmed decisions

All values marked `candidate` are pinned by the §10 spike before dispatch. The model is **1B + 2A + 3D + 4B + 5C + 6C + 7C/7D + thin counterrevolution + 8C-lite + 9B + 10B + 11A**.

| #   | Decision            | Choice                                                                                                                                                                                |
| --- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Scope               | **1B:** regime and ideology are separate axes. A capture changes doctrine inside the same institutions; a rupture changes the institutions too. Sovereignty and territory stay out.   |
| 2   | Trigger             | **2A:** two-tier threshold event at the end of the world step, effective next month. No new RNG.                                                                                      |
| 3   | Gate                | **3D:** capture (share + carrier bloc) and concession (antagonistic contradiction + legitimacy collapse); rupture is the higher tier.                                                 |
| 4   | Stability           | **4B:** challenger must lead by a margin; tiered cooldowns; rupture only after a consolidation period; legitimacy shock on change.                                                    |
| 5   | Vocabulary          | **5C:** seven doctrines (`reactionary, liberal, nationalist, labour, mercantile, theocratic, customary`) and nine regimes (add `military`, `one_party`).                              |
| 6   | Rupture destination | **6C:** doctrine defines a feasible set; the dominant bloc and coercion choose within it. Sovereign/fiscal nations may rupture; all nations may capture doctrine.                     |
| 7   | Speed and coalition | **7C:** regime, doctrine, coercion and legitimacy switch at the event; access/legal converge over `ACCESS_DRIFT` months. **7D:** ruling bloc recomputed live each month before ideas. |
| 8   | Counterrevolution   | Thin: a displaced bloc may attempt restoration or a military hybrid during consolidation. One attempt per transition. No foreign patrons.                                             |
| 9   | Player continuity   | **8C-lite:** on capture, a stance (`accept` / `resist`) with a deadline and default `accept`; **8C-full side-switch is a 019 requirement.**                                           |
| 10  | National question   | **9B:** boolean autonomy, granted only as a gated concession (nationalist capture + metropole weakness or strong local organisation). Independence is 019.                            |
| 11  | War defeat          | **10B:** defeat shocks legitimacy/coercion/debt and counts as the crisis half of the concession/rupture gate; no imposed regime.                                                      |
| 12  | Observability       | **11A:** bounded global `transitions` ring, per-nation `lastTransition`, cause and decisive condition; save v8 with `migrateV7`; outcome mixes logged as bands, not hard-gated.       |

**Numbering correction:** specs 015–017 reserved "018" for player actions/UI. This spec takes 018 for regime transitions; the player layer becomes **019**, and the correction is recorded in `wiki/specs/INDEX.md` and the handoff at dispatch.

## 1. Architecture and integration contract

### 1.1 Modules

- **New** `src/engine/transitions.js`: vocabulary helpers (`NATION_REGIMES`, `DOCTRINES`, `DOCTRINE_FOR_IDEA`, `FEASIBLE_REGIMES`, `DOCTRINE_ACCESS`), signal helpers (`carrierShare`, `incumbentIdea`, `challengerFor`), detection (`captureOf`, `concessionOf`, `ruptureOf`, `restorationOf`), application (`applyTransition`, `applyAutonomy`, `applyDefeatShock`), drift (`driftAccess`), records (`recordTransition`), and the 8C-lite event (`captureChoiceFor`).
- **Changed:** `politics.js` (nine regimes, seven doctrines, seed mapping, new tables), `interests.js` (`DOCTRINE_ACCESS`, `AUTONOMY_ACCESS`, `targetAccessFor`, live `rulingBloc` helper), `state.js` (v8/engine 6 schema, seed, invariants), `tick.js` (live bloc and access drift in the interests step; transition call after the world step), `world.js` (optional transition hook after technology), `ideas.js` (national-question payoff and autonomy), `contradictions.js` (autonomy/extraction and label fixes), `cabinet.js` (capture stance does not bypass the cabinet budget), `war.js` (defeat shock), `diplomacy.js`/`relations.js`/`instruments.js` (read stored `nation.ideology`), `bulletins.js` (new kinds), `save.js` (v8 codecs, `migrateV7`, projections), `index.js`, `package.json`.

### 1.2 Tick order (amended)

```
1. material          (unchanged; reads previous-tick tech)
2. interests         + driftAccess + refreshPowers + live rulingBloc
3. contradictions    (unchanged)
4. cabinets          (unchanged)
5. outcomes          (rupture check unchanged)
6. world             relations → diplomacy → prices → ideas → war → technology → transitions
7. records           (unchanged; transition events included)
```

- The live bloc is recomputed **after** `refreshPowersShared` and **before** `runIdeas`, so 017's state shares use the current coalition.
- Transitions run at the end of the world step, after ideas and technology, and take effect for the next tick. The month resolves under the old order.
- `tickMaterial` (the 013 material-only helper) keeps `world = null` and must not invoke transitions or live-bloc changes.

### 1.3 Determinism

- Sorted nation ids; simultaneous detection; **no new RNG draws**. All arithmetic is deterministic and 6 dp (`round6`).
- At a tie in the 6C destination order, the deterministic order in §3.4 is used; no RNG.

## 2. Vocabulary

### 2.1 Regimes (institutions)

`NATION_REGIMES` (canonical order): `absolutist, constitutional, colonial, plantation, theocratic, communal, military, one_party, none`.

- `military` and `one_party` are **never seeded in 1804**; they are reachable only by rupture.
- `colonial` remains the 1804 regime for dependent kinds. `none` remains for `unexplored`.

### 2.2 Doctrines (governing ideology)

`DOCTRINES` (canonical order): `reactionary, liberal, nationalist, labour, mercantile, theocratic, customary`.

Idea→doctrine mapping:

| idea                  | doctrine      |
| --------------------- | ------------- |
| `liberalism`          | `liberal`     |
| `nationalism`         | `nationalist` |
| `labour_organisation` | `labour`      |
| `reaction`            | `reactionary` |

`incumbentIdea` (the idea a doctrine favours, used for the margin):

| doctrine    | incumbent idea        |
| ----------- | --------------------- |
| reactionary | `reaction`            |
| liberal     | `liberalism`          |
| nationalist | `nationalism`         |
| labour      | `labour_organisation` |
| mercantile  | `liberalism`          |
| theocratic  | `reaction`            |
| customary   | `reaction`            |

### 2.3 1804 seed mapping

`SEED_REGIME_BY_KIND` and `SEED_DOCTRINE_BY_REGIME` (candidate; preserves today's mix):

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

`migrateV7` maps the old ideology names: `absolutism → reactionary`, `constitutionalism → liberal`, `mercantilism → mercantile`, `theocratic → theocratic`, `customary → customary`.

### 2.4 Doctrine idea weights (`IDEOLOGY_WEIGHT`)

Columns are `nationalism, liberalism, labour_organisation, reaction`. Rows 1–5 are the existing 017 values renamed; rows 6–7 are **candidate** spike values.

| doctrine    | nationalism | liberalism | labour | reaction |
| ----------- | ----------- | ---------- | ------ | -------- |
| reactionary | 1.0         | 0.5        | 0.5    | 1.5      |
| liberal     | 1.0         | 1.5        | 1.0    | 0.5      |
| mercantile  | 1.0         | 1.5        | 0.5    | 1.0      |
| theocratic  | 0.75        | 0.5        | 0.5    | 1.5      |
| customary   | 1.0         | 0.5        | 0.5    | 1.5      |
| nationalist | 1.5         | 0.5        | 0.5    | 1.0      |
| labour      | 0.5         | 0.75       | 1.5    | 0.25     |

### 2.5 Doctrine instrument bias (`IDEOLOGY_BIAS`)

Rows 1–5 are the existing 017 values renamed; rows 6–7 are **candidate**.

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

Sparse; applied to the **target** access/legal when a nation has transitioned (§3.6). Values are deltas on the stored 0–1 access and are clamped. Legal uses `0.5 × accessDelta` unless a separate row is pinned.

| doctrine    | positive deltas                                  | negative deltas              |
| ----------- | ------------------------------------------------ | ---------------------------- |
| reactionary | landed +0.10, clergy +0.10, military +0.05       | labour −0.10, artisans −0.05 |
| liberal     | capital +0.15, artisans +0.10, officials +0.05   | landed −0.05                 |
| nationalist | officials +0.10, military +0.10, peasantry +0.05 | capital −0.05                |
| labour      | labour +0.25, artisans +0.10, peasantry +0.05    | capital −0.10, landed −0.15  |
| mercantile  | capital +0.15, officials +0.05                   | peasantry −0.05              |
| theocratic  | clergy +0.15, officials +0.05                    | labour −0.05                 |
| customary   | landed +0.05, peasantry +0.05                    | capital −0.05                |

**Baseline rule:** the 1804 access/legal values stay exactly as the 017 regime tables. Doctrine deltas activate only after a nation's first transition, so 013–017 anchors remain exact at t=0. This is a pinned implementation choice, not a spike value.

### 2.7 New regime tables (candidate)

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

`ORG_MULT`: `military 0.6`, `one_party 1.1`. `REGIME_BONUS`: `military 12`, `one_party 6`. All candidate; the spike may adjust.

## 3. Transition model

### 3.1 Signals

- `ideaShare(world, nation, idea)` and `ideaDominant` from 017.
- `ideaSocial(world, nation, idea)` for the autonomy gate and logged bands.
- `nation.rulingBloc` (live top-3 by `voteFor`).
- `contradiction.intensity` / `deriveTier` (antagonistic at ≥70).
- `legitimacy`, `coercion`, `debtRatioOf(nation)`.
- `nation.lastTransition`, `transitionCooldown`, `captureChoice`, `playerSide`, `autonomy`.

Carrier definition: an interest is a carrier of `idea` when `interests[id].ideas?.[idea] >= CARRIER_PRESENCE` (candidate 25). `carrierShare` is the carrier `voteFor` sum over the ruling-bloc `voteFor` sum, clamped 0–1.

### 3.2 Capture (doctrine changes, institutions stay)

All nations are eligible. Fire when **all** hold:

1. `ideaDominant(nation)` is an idea whose doctrine differs from `nation.ideology`.
2. `ideaShare(challenger) >= CAPTURE_SHARE` (candidate 50).
3. `ideaShare(challenger) - ideaShare(incumbentIdea) >= MARGIN` (candidate 8).
4. `carrierShare(challenger) >= CARRIER_BLOC_SHARE` (candidate 0.5).
5. `world.clock.tick >= nation.transitionCooldown`.
6. The nation is not `unexplored` and has a roster.

Effect: `nation.ideology = DOCTRINE_FOR_IDEA[challenger]`; regime unchanged; `transitionCooldown = tick + CAPTURE_COOLDOWN` (candidate 24); legitimacy `- CAPTURE_LEGITIMACY` (candidate 3); coercion recomputed from the current regime; `lastTransition` recorded with cause `capture`; access/legal targets update (§3.6). Emit `regime_capture` bulletin for the player nation.

### 3.3 Concession (the incumbent breaks before a majority)

All nations are eligible. Fire when **all** hold:

1. A contradiction exists at antagonistic tier (`intensity >= 70`) **or** `national-question` is at trenchant/antagonistic.
2. `nation.legitimacy < CONCESSION_LEGITIMACY` (candidate 40).
3. The challenger is the largest non-incumbent idea share and `ideaShare(challenger) >= CONCESSION_FLOOR` (candidate 25).
4. `world.clock.tick >= nation.transitionCooldown`.
5. The cabinet has not repressed the principal contradiction in the last `REPRESSION_WINDOW` months (candidate 12). If it has, add `REPRESSION_CONCESSION_PENALTY` (candidate 10) to the legitimacy threshold; if it has conceded recently, subtract `CONCESSION_BONUS` (candidate 5).

Effect: as capture, but cause `concession`; the incumbent doctrine changes even without a majority. This is the “revolution from above” path. The concession does **not** change the regime; the institutional rupture can follow after consolidation.

### 3.4 Rupture (institutions change)

Eligibility: `nation.kind === 'sovereign'` (candidate; spike may widen to `de-facto`/`customary`). Dependent nations may capture doctrine but never rupture.

Fire when **all** hold:

1. `nation.lastTransition` exists with cause `capture` or `concession` and `tick - lastTransition.tick >= CONSOLIDATION` (candidate 24).
2. `ideaShare(challenger) - ideaShare(incumbentIdea) >= MARGIN` (candidate 8).
3. A contradiction is antagonistic **or** `national-question` is antagonistic.
4. `nation.coercion < RUPTURE_COERCION` (candidate 30) **or** `debtRatioOf(nation) > RUPTURE_DEBT` (candidate 2).
5. `world.clock.tick >= nation.transitionCooldown` (a rupture cooldown, candidate 120).

**6C destination.** The new doctrine's feasible set:

| doctrine    | feasible regimes                    |
| ----------- | ----------------------------------- |
| reactionary | absolutist, military, theocratic    |
| liberal     | constitutional, military            |
| nationalist | one_party, constitutional, military |
| labour      | one_party, constitutional           |
| mercantile  | constitutional, absolutist          |
| theocratic  | theocratic, absolutist              |
| customary   | communal, absolutist                |

Within the feasible set, first match in this deterministic order:

1. `military` if the military interest is in the top-2 bloc and `coercion >= MILITARY_COERCION` (candidate 60).
2. `one_party` if labour, artisans or peasantry is in the top-2 and the bloc's average organisation `>= ONE_PARTY_ORG` (candidate 50).
3. `theocratic` if clergy is in the top-2 and `legitimacy >= THEOCRATIC_LEGITIMACY` (candidate 50).
4. `absolutist` if landed is in the top-2 and peasantry is not.
5. `constitutional` if capital or officials is in the top-2.
6. `communal` if peasantry or pastoralists is in the top-2.
7. Otherwise the first regime in the feasible set's canonical order.

Effect: `nation.regime = destination`; doctrine unchanged; `transitionCooldown = tick + RUPTURE_COOLDOWN`; legitimacy `- RUPTURE_LEGITIMACY` (candidate 10); coercion recomputed; `lastTransition` recorded with cause `rupture`; access/legal targets update; emit `regime_rupture` bulletin.

### 3.5 Stability

- `MARGIN` applies to both capture and rupture: the challenger must lead the incumbent's favoured idea by the margin, not merely cross 50 %.
- Cooldowns: `CAPTURE_COOLDOWN` (24) for capture/concession, `RUPTURE_COOLDOWN` (120) for rupture/restoration.
- A failed restoration does not reset the capture cooldown; it marks `lastTransition.restorationAttempted = true`.
- The margin may be replaced by an N-month streak only if the spike shows one-month share spikes; that would add a small save field.

### 3.6 Access drift and live bloc

- `targetAccessFor(nation)` = `ACCESS[regime]` + (if the nation has transitioned) `DOCTRINE_ACCESS[ideology]` + (if `autonomy`) `AUTONOMY_ACCESS`, clamped 0–1; legal uses the same deltas with the 0.5 factor.
- Each tick, before `refreshPowersShared`: `access += (target - access) / ACCESS_DRIFT` (candidate 18), `legal += (target - legal) / ACCESS_DRIFT`, clamped.
- At t=0 the stored access/legal remain the 017 values (no delta), so the 1804 anchors stay exact.
- `nation.rulingBloc = rulingBlocFor(...)` each tick after `refreshPowersShared`, before `runIdeas`. At t=0/tick 1 the live bloc matches the seeded bloc.
- Power is recomputed each tick from the drifting access/legal; no extra state.

### 3.7 Defeat shock

In `war.js`, when a war concludes, for each nation on the losing side:

- `legitimacy = clamp(legitimacy - DEFEAT_LEGITIMACY, 0, 100)` (candidate 8).
- `coercion = clamp(coercion - DEFEAT_COERCION, 0, 100)` (candidate 5).
- `debt = clamp(debt + DEFEAT_DEBT × annualRevenue, 0, 3 × annualRevenue)` (candidate 0.5).
- The shock is ordinary state mutation; it counts toward the §3.3/§3.4 crisis conditions on the next transition check. No imposed regime, no `kind`/`clientOf` change beyond the existing 015 peace terms.

## 4. Counterrevolution (thin)

- After a capture/rupture, `lastTransition.from` stores the displaced `{regime, ideology, bloc}`.
- During `RESTORATION_WINDOW` (candidate 24–60 months) and only once (`restorationAttempted === false`), a restoration attempt may fire when **all** hold:
  1. The displaced bloc's average organisation `>= RESTORATION_ORG` (candidate 50).
  2. Reaction presence among the displaced bloc `>= RESTORATION_REACTION` (candidate 25).
  3. The new order is weak: `legitimacy < RESTORATION_LEGITIMACY` (candidate 40) **or** `coercion < RESTORATION_COERCION` (candidate 30).
  4. The player stance, if the player is the captured nation: `resist` lowers the legitimacy threshold by `RESTORATION_STANCE` (candidate 10); `accept` raises it by the same.
- Outcome: if `from.regime` is in the feasible set of `from.ideology`, restore it; otherwise pick a `military` hybrid with `from.ideology` if military is feasible; otherwise restore the doctrine only (regime stays).
- Effect: `lastTransition` cause `restoration`, `transitionCooldown = tick + RUPTURE_COOLDOWN`; legitimacy `- RUPTURE_LEGITIMACY`; access targets update; emit `regime_restoration` bulletin.
- A failed attempt sets `restorationAttempted = true`; the capture record remains.
- No foreign patrons, no exile armies, no territory change.

## 5. Autonomy and the national question

- Autonomy is a **boolean** on a dependent nation (`kind` in `EXTRACTION_KINDS`: colony, company, client, vassal, tributary, partitioned). `kind` and `clientOf` stay unchanged.
- Grant gate, on a **nationalist capture** with `autonomy === false`, all:
  1. `ideaShare(nationalism) >= CAPTURE_SHARE` and the capture fired.
  2. Metropole weakness: the suzerain (`clientOf ?? domainOf(world, id)`) is at war, or its `legitimacy < AUTONOMY_METROPOLE_LEGITIMACY` (candidate 40), or the relation stance `<= AUTONOMY_STANCE` (candidate −40); **or** local organisation: the nationalist carriers' average organisation `>= AUTONOMY_ORG` (candidate 60).
- Effect: `autonomy = true`; recognition improves one step (`RECOGNITION` index −1, min 0); `AUTONOMY_ACCESS` applies; `national-question` intensity reduced by `AUTONOMY_REDUCTION` (candidate 20); the national-question legitimacy penalty is softened (`AUTONOMY_LEGITIMACY`, candidate +2); emit `autonomy_granted`.
- A **reactionary capture** sets `autonomy = false`, restores the legitimacy penalty, and intensifies the national question; emit `autonomy_revoked`. Recognition is not reversed (it is sticky).
- Sovereignty, independence, `kind` change, recognition as a subject, and territory are 019.

## 6. Player capture event (8C-lite)

- When `world.player`'s nation changes regime or doctrine, set `captureChoice = { tick, stance: null, deadlineTick: tick + CAPTURE_CHOICE_DEADLINE }` (candidate 12) if the player is not already in `restoration`.
- Emit a `capture_choice` bulletin with the old/new order and the deadline.
- The choice is injected through `options.playerStance` (`accept` / `resist`) on the next tick; it sets `captureChoice.stance` and `playerSide = 'government'` (accept) or `'restoration'` (resist). The stance modifies the §4 restoration threshold. It does **not** directly choose the outcome.
- If no choice by the deadline, default `accept`; `time can always advance` (ADR-006 §4).
- 8C-full (the player actually directs the restoration bloc; the state runs on AI) is **out of scope** and flagged for 019. The `playerSide` field is the handoff.
- The player's cabinet still uses the normal budget and default drift; the stance is not a free extra instrument.

## 7. Records, bulletins and save v8

### 7.1 Records

- `world.records.transitions` ring, cap `TRANSITION_RING` (candidate 240): `{ nation, tick, date, cause, fromRegime, fromIdeology, toRegime, toIdeology, idea, share, decisive, fromBloc, toBloc }`.
- Per-nation `lastTransition` (same fields minus `nation`) plus `restorationAttempted`.
- `decisive` is a short enum: `share`, `bloc`, `contradiction`, `legitimacy`, `coercion`, `debt`, `defeat`, `autonomy`, `stance`.
- Outcomes ring and world log unchanged.

### 7.2 Bulletins

New kinds: `regime_capture`, `regime_concession`, `regime_rupture`, `regime_restoration`, `autonomy_granted`, `autonomy_revoked`, `capture_choice`. Severity/deadline pinned in the §9 constants table. Player-targeted bulletins only where the existing pattern applies; the capture choice is player-only.

### 7.3 Save v8

```js
WorldState {
  version: 8, engine: 6, clock, nations, player,
  meta, relations, wars, nonAggression,
  trade: { nu, pairs, ref, prices, routes },
  records: { bulletins, history, outcomes, worldLog, instrumentCounts, transitions }
}
NationState += ideology: string            // now stored, not derived
NationState += autonomy: boolean
NationState += captureChoice: null | { tick, stance, deadlineTick }
NationState += playerSide: 'government' | 'restoration'
NationState += lastTransition: null | { ... }
NationState += transitionCooldown: number
```

- `encodeV8`/`decodeV8`; `migrateV7` validates with the v7 profile, maps the old ideology names, sets `autonomy=false`, `captureChoice=null`, `playerSide='government'`, `lastTransition=null`, `transitionCooldown=0`, `records.transitions=[]`.
- v8→v7 projection maps `nationalist` and `labour` to `constitutionalism` (documented lossy compatibility only) and drops the new fields; v8→v6/v5 project from v7.
- Save gate **< 2 MB @2004** (v7 1,652,309 B + per-nation fields + 240-entry ring).
- Migration deterministic: two runs byte-identical.

## 8. Tests and gates

| Gate                 | Measure                                                                                                                                                                                      |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1 schema            | v8/engine 6; 333 entities / 332 populated; 9 regimes; 7 doctrines; `autonomy` boolean; `captureChoice`/`playerSide`/`lastTransition`/`transitionCooldown` valid; 013–017 invariants retained |
| G2 determinism       | identical `worldHash` at 1/12/120 ticks; save→load→tick identical; `migrateV7` deterministic and byte-identical                                                                              |
| G3 1804 anchor       | seed regime/doctrine counts exact; stored access/legal identical to 017 (no doctrine delta at seed); no transition at t=0; 017 idea anchors exact                                            |
| G4 capture           | scripted fixture: share 50, margin 8, carrier bloc 0.5; doctrine changes, regime stays; cooldown set; record valid                                                                           |
| G5 concession        | antagonistic contradiction + legitimacy 40 + largest non-incumbent; recent repression raises the threshold; record valid                                                                     |
| G6 rupture           | prior capture + 24-month consolidation + crisis; 6C destination exact for a fixture; `military`/`one_party` reachable; dependent ineligible; cooldown set                                    |
| G7 counterrevolution | weak capture + strong old bloc restores or military-hybrids; one attempt; `resist` lowers the threshold, `accept` raises it; strong capture survives                                         |
| G8 autonomy          | nationalist capture in a dependent + metropole weakness or local org; flag true; recognition step; access tilt; national-question reduction; reactionary capture revokes                     |
| G9 defeat shock      | scripted lost war: legitimacy −8, coercion −5, debt +0.5×annual; counts as crisis; no regime imposition; existing peace terms unchanged                                                      |
| G10 player capture   | event on player capture; `options.playerStance` accept/resist; deadline default accept; `playerSide` handoff; 8C-full absent                                                                 |
| G11 live bloc        | top-3 changes with access/power; idea shares reflect the current bloc; t=0/tick-1 bloc matches seed                                                                                          |
| G12 records          | transitions ring valid, capped, sorted, live ids, causes and decisive values valid; per-nation `lastTransition` valid                                                                        |
| G13 save v8          | round-trip at 1804/2004/2400; `migrateV7`; < 2 MB @2004; v7/v6/v5 codecs still pass; v8→v7 projection                                                                                        |
| G14 performance      | 100 ticks < 9 s; p95 non-refresh < 100 ms; refresh < 250 ms (keep the 017 envelope unless the spike measures a reason to change; any change requires user approval)                          |
| G15 regression       | all existing engine tests updated (ideology names); 17 Playwright; `check` + `format:check`; 0 NaN; 0 debt violations                                                                        |
| G16 no dates + git   | no year literal other than 1804; no calendar comparison; baseline tag `spec-017-clean`; one commit per worker/fix; `spec-018-clean`; clean tree                                              |

**Logged, not gated (2400 ticks):** transition counts by cause and decade; 2004 regime/doctrine mix; reaction mean share and adoption count; counterrevolution attempts/successes; autonomy grants/revocations; max transitions per nation; reversals within 60 months; 0 NaN; `assertInvariants` every 120 ticks; perf and save size.

## 9. Candidate constants (spike-pinned)

All rows are **candidate** until the §10 spike report replaces them with measured values. No worker may dispatch on a candidate value.

| #   | Constant                        | Candidate             | Note                                |
| --- | ------------------------------- | --------------------- | ----------------------------------- |
| 1   | `CAPTURE_SHARE`                 | 50                    | 017's state adoption threshold      |
| 2   | `MARGIN`                        | 8                     | challenger lead over incumbent idea |
| 3   | `CARRIER_PRESENCE`              | 25                    | carrier definition                  |
| 4   | `CARRIER_BLOC_SHARE`            | 0.5                   | carrier vote share of the bloc      |
| 5   | `CAPTURE_COOLDOWN`              | 24                    | months                              |
| 6   | `RUPTURE_COOLDOWN`              | 120                   | months                              |
| 7   | `CONSOLIDATION`                 | 24                    | months between capture and rupture  |
| 8   | `CAPTURE_LEGITIMACY`            | 3                     | shock                               |
| 9   | `RUPTURE_LEGITIMACY`            | 10                    | shock                               |
| 10  | `CONCESSION_LEGITIMACY`         | 40                    | threshold                           |
| 11  | `CONCESSION_FLOOR`              | 25                    | challenger share                    |
| 12  | `REPRESSION_WINDOW`             | 12                    | months                              |
| 13  | `REPRESSION_CONCESSION_PENALTY` | 10                    | threshold delta                     |
| 14  | `CONCESSION_BONUS`              | 5                     | threshold delta                     |
| 15  | `RUPTURE_COERCION`              | 30                    | crisis                              |
| 16  | `RUPTURE_DEBT`                  | 2                     | debt ratio                          |
| 17  | `MILITARY_COERCION`             | 60                    | destination                         |
| 18  | `ONE_PARTY_ORG`                 | 50                    | destination                         |
| 19  | `THEOCRATIC_LEGITIMACY`         | 50                    | destination                         |
| 20  | `ACCESS_DRIFT`                  | 18                    | months to converge                  |
| 21  | `RESTORATION_WINDOW`            | 24–60                 | months                              |
| 22  | `RESTORATION_ORG`               | 50                    | threshold                           |
| 23  | `RESTORATION_REACTION`          | 25                    | presence                            |
| 24  | `RESTORATION_LEGITIMACY`        | 40                    | weakness                            |
| 25  | `RESTORATION_COERCION`          | 30                    | weakness                            |
| 26  | `RESTORATION_STANCE`            | 10                    | threshold delta                     |
| 27  | `AUTONOMY_METROPOLE_LEGITIMACY` | 40                    | gate                                |
| 28  | `AUTONOMY_STANCE`               | −40                   | gate                                |
| 29  | `AUTONOMY_ORG`                  | 60                    | gate                                |
| 30  | `AUTONOMY_REDUCTION`            | 20                    | national-question intensity         |
| 31  | `AUTONOMY_LEGITIMACY`           | 2                     | penalty softening                   |
| 32  | `DEFEAT_LEGITIMACY`             | 8                     | shock                               |
| 33  | `DEFEAT_COERCION`               | 5                     | shock                               |
| 34  | `DEFEAT_DEBT`                   | 0.5                   | × annual revenue                    |
| 35  | `CAPTURE_CHOICE_DEADLINE`       | 12                    | months                              |
| 36  | `TRANSITION_RING`               | 240                   | records                             |
| 37  | bulletins                       | §7.2                  | severity/deadline                   |
| 38  | save                            | v8/engine 6, < 2 MB   |                                     |
| 39  | performance                     | 9 s / 100 ms / 250 ms | keep 017 envelope                   |
| 40  | calibration                     | logged bands          | no hard 2004 target                 |

## 10. Spike plan and acceptance bands

The spike runs a scratch copy of the v8 model (or a worker-owned `src/engine/` branch) for 1804→2004 and pins the constants in §9.

**Measure:**

1. 1804 seed: regime and doctrine counts (expected: 181 reactionary absolutist states, liberal constitutional minority, mercantile colonies, 6 theocratic, customary communal/de-facto).
2. 2400-tick transitions: counts by cause (capture/concession/rupture/restoration), by decade, by doctrine; max per nation; reversals within 60 months.
3. 2004 mix: regime counts, doctrine counts, reaction mean state share and adoption count, compared with 017's 323 adopted / 86.8 % mean.
4. Counterrevolution: attempts and successes; player-stance sensitivity in a scripted fixture.
5. Autonomy: grants and revocations; dependent nations only.
6. Stability: 0 NaN, 0 invalid regimes/doctrines, 0 cooldown violations, 0 eligibility violations, 0 duplicate restoration attempts.
7. Performance: 100-tick and 2400-tick wall clock, p95; save size @2004; migration byte-identity.
8. Causal spot checks: three transitions (one capture, one concession, one rupture) with a printed chain: interests → idea share → gate → decision → outcome.

**Soft acceptance bands (logged, not hard gates):**

- No nation exceeds `MAX_TRANSITIONS_PER_NATION` (candidate 6 per century) without a logged cause; if it does, the spec-attack revisits the margin/cooldown.
- At least `MIN_NON_REACTION` sovereign states (candidate 10 %; 017 measured ~3 %) by 2004; if not, the concession path or doctrine weights are too strict.
- Counterrevolution success rate `10–50 %` of attempts; outside this band is a tuning signal, not a failure.
- Autonomy grants > 0 if nationalist captures occur; otherwise the gate is too strict and is re-pinned.
- No date term in any gate; no transition at t=0; 1804 anchors exact.

**Spike report:** `wiki/evidence/018-spike-REPORT.md` with the measured table, the pinned constants, and any spec amendments.

## 11. Risks, residuals and out of scope

**Risks:**

1. **Ideology rename blast radius.** `ideologyFor(regime)` is called in diplomacy, relations, instruments and ideas; every call site must read stored `nation.ideology`. Mechanical but wide; the spec-attack must enumerate the call sites.
2. **Save v8 migration.** Old ideology names, projections, and the lossy `nationalist`/`labour` → `constitutionalism` mapping; test bytes, not whole worlds.
3. **Feedback oscillation.** Live bloc + doctrine weights + access drift can overshoot; the 4B margin is the brake; the spike measures reversals.
4. **Counterrevolution and autonomy overlap 019.** Keep both thin; no foreign patrons, no territory, no kind change.
5. **Scope.** This spec is larger than 017; the A/B split and the attack are mandatory.
6. **1804 anchor preservation.** Doctrine deltas activate only after the first transition; if the spike shows this is incoherent, the spec must be amended before dispatch.

**Residuals carried forward:** 017's reactionary equilibrium is expected to move but not disappear; technology remains industrial-only in practice; national-question independence is 019; UI is still legacy.

**Out of scope / 019 flags:** player layer and UI; 8C-full side-switch; independence, sovereignty, `kind`, recognition as a subject, territory and dynamic ownership; imposed regimes and foreign patrons; trade/war mechanic changes; date scripting; terminal loss.

## 12. Dispatch and git protocol

Git baseline: tag `spec-017-clean`, clean tree, local identity `World Atlas Engine <engine@localhost>`, no remote. One commit per worker/fix; tag `spec-018-clean` at phase close.

**Part A — vocabulary, state, save v8 (no transition logic):**

- `politics.js`: 9 regimes, 7 doctrines, seed mapping, new tables, helpers.
- `interests.js`: `targetAccessFor`, `DOCTRINE_ACCESS`, `AUTONOMY_ACCESS`, live-bloc helper.
- `state.js`: v8/engine 6, seed ideology, defaults, invariants.
- `save.js`: `encodeV8`/`decodeV8`/`migrateV7`, projections.
- `diplomacy.js`, `relations.js`, `instruments.js`, `ideas.js` call sites read stored ideology.
- Tests: `state`, `save-v8`, `save-v7/v6/v5`, `interests`, `diplomacy`, `instruments`.
- Commit `spec-018(A): doctrine vocabulary and save v8`.

**Part B — transitions, counterrevolution, autonomy, player event:**

- `transitions.js`: detection, 6C, drift, restoration, autonomy, defeat shock, capture choice, records.
- `tick.js`/`world.js`: live bloc, access drift, transition step.
- `ideas.js`/`contradictions.js`: national-question payoff and labels.
- `war.js`: defeat shock.
- `bulletins.js`: new kinds.
- `index.js`, `package.json`.
- Tests: `transitions`, `counterrevolution`, `autonomy`, `defeat`, `bulletins`, `dynamics`, `perf`.
- Commit `spec-018(B): regime transitions`.

Before dispatch: write this spec and INDEX, run the spec-attack, run the spike, amend the constants to pinned values. A failing targeted check means **no commit**; the worker reports. Phase close once: `npm run test:engine` + `npm run verify` + `npm run qa:grid`, then docs/evidence, tag `spec-018-clean`, clean tree.
