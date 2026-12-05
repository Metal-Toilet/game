# Spec 017 — Ideas and technology diffusion (stage 3 remainder)

Status: **CLEAN** (phase close 2026-12-05) · Author: orchestration session 2026-11-30 · Baseline: git tag `spec-016-clean` · Evidence: `wiki/evidence/017-spike-REPORT.md`, `wiki/evidence/017-spec-attack-REPORT.md`, `wiki/evidence/017-phase-close-REPORT.md`
Related: ADR-005 (framework), ADR-006 §2/§3/§5 (world state, tick, ideas as data), spec 013 (engine core, CLEAN), spec 014 (interests/cabinets, CLEAN), spec 015 (relations/diplomacy/war, CLEAN), spec 016 (trade; pre-pins the interfaces 017 consumes, §8).
Scope: ADR-006 stage 3, **ideas and technology half**. Per-interest idea presence, social prevalence, relative state ideology, four spread routes, suppression, adoption effects, the national question, eight technologies with condition gates and capped effects, save v7. Headless `src/engine/` only. Git baseline and commit protocol.
**Out of scope:** player actions and UI (018), territorial transfer, secession, regime transitions, any ownership change, any trade mechanic change (016 owns it). No date scripting: no year term appears in any gate. **ADR-006 §3 amendment at phase close:** technology diffusion lives in the world step; the material step reads the previous tick’s levels (ADR-006 currently lists it under material as well).

## 0. Confirmed decisions

All values were pinned by the user on 2026-11-30. The model is **1C + 2C + 3B/3C + 4C + 5B + 6A + 7A + B-prime**:

| Decision     | Choice                                                                                                                                    |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Idea state   | **1C:** per-interest presence plus two derived scores — social prevalence and state ideology                                              |
| Social score | population-share-weighted average of effective group presence                                                                             |
| State score  | **B-prime:** relative ideological shares of the ruling bloc, weighted by a regime bonus; a state adopts an idea at **≥ 50 % share**       |
| Consent      | **2C:** active consent above petitioning, discounted by national coercion                                                                 |
| Access       | **3B + 3C:** `voteFor` reads stored per-group access; the 014/015 anchor set is measured and must hold; otherwise STOP-and-report         |
| Suppression  | **3C:** hides effects and pushes stored presence toward the floor of 10; **reaction is exempt** (coercion sustains the ruling ideology)   |
| Reproduction | domestic condition term (0.5/month), scaled by the regime bonus                                                                           |
| Adoption     | **2A:** soft instrument bias, no locks; **4A:** cabinet decides abolition; **7A:** national question is pressure + bulletin, no territory |
| Technology   | **5B:** seed 0.2 where the 1804 gate is met; **6A:** growth multipliers plus small direct multipliers                                     |
| Calibration  | **logged:** structural gates are strict; 2400-tick diffusion counts and shares are logged, not forced                                     |
| Ideas data   | conditions use existing state fields only (`dev, urban, literacy, capacity, unrest, coercion, contradictions, regime, kind`)              |
| Interfaces   | consume 016 §8 accessors (`routeShare`, `colonialExportShare`, `commodityOutput`, `scarcity`)                                             |
| Save         | v7 / engine 5, `migrateV6`, gate < 2 MB @2004                                                                                             |
| Version ctrl | git installed, baseline tag `spec-016-clean`, one commit per worker/fix, tag `spec-017-clean`; gate G15                                   |

## 1. Architecture

New: `src/engine/ideas.js` (catalog, per-interest presence, social/state shares, spread, suppression, reproduction, national-question input, demand and bias accessors), `src/engine/technology.js` (catalog, gates, diffusion, effect accessors).

Changed: `src/engine/interests.js` (`voteFor` reads stored access; `demandTargetFor` accepts an optional idea delta; `driftInterests` accepts a delta callback), `state.js` (v7 schema, idea/tech seeding, invariants), `save.js` (`encodeV7`/`decodeV7`/`migrateV6`, v6 validation profile, v7→v5/v6 projections), `tick.js` (idea demand callback, tech material multipliers, national-question legitimacy delta), `world.js` (ideas step after trade, technology step after war resolution), `trade.js` (tech trade factor in both policy functions), `war.js` (`strengthWithTech`, effective navy), `blockade.js` (effective navy), `contradictions.js` (`national-question` id, gate, input, reducer), `cabinet.js` (idea bias in a per-context vector), `bulletins.js` (`idea_shift`, `tech_adopted`, first national-question bulletin), `diplomacy.js` (duplicate-`atWar` call-up guard, tech strength), `index.js` (exports), `package.json` (check list).

Updated tests: `tests/engine/{state,interests,cabinet,tick,world,dynamics,instruments,perf,save-v5,save-v6,contradictions,bulletins,diplomacy}.test.js` (v7, stored access, 11 contradictions, 17 bulletin kinds, v7 projections, 200 + new gates).
New tests: `tests/engine/{ideas,technology,save-v7}.test.js`.

**Module exports (integration contract):**

- `ideas.js`: `IDEA_IDS`, `IDEOLOGY_WEIGHT`; `seedIdeas(world)`; `runIdeas(world, events)`; `ideaSocial(world, nation, idea)`; `ideaRaw(world, nation, idea)`; `ideaShare(world, nation, idea)`; `ideaDominant(world, nation)`; `ideaBiasFor(world, nation)`; `ideaDemandDelta(world, nation, interestId)`; `nationalQuestionTarget(world, nation)`.
- `technology.js`: `TECH_IDS`; `seedTech(world)`; `runTechnology(world, events)`; `techGate(nation, index)`; `techOutputFactor(world, nation)`; `techTradeFactor(world, a, b)`; `techNavyFactor(world, nation)`; `techWarFactor(world, nation)`; `techGrowthFactors(world, nation)`; `techPrintFactor(world, nation)`.

Tick order (ADR-006 §3, amended): material → interests → contradictions → cabinets → outcomes → **world** → records.

World step: relation drift → diplomacy → **trade (prices/scarcity/records)** → **ideas** → war resolution → **technology** → records.

- Material applies technology multipliers from the **previous** tick (one-tick lag; effects inert at t=0).
- Interests compute demand targets with idea deltas from the **previous** tick (no mid-tick recursion).
- Ideas consume this tick's `routeShare`, `colonialExportShare`, and the one cached trade context; technology runs after war so every consumer sees the same previous-tick levels.
- Determinism: sorted ids and simultaneous updates; **no new RNG draws**; all idea/tech arithmetic is deterministic and 6 dp (`round6`).

## 2. Idea model

### 2.1 Catalog and conditions

`IDEA_IDS` (canonical order): `nationalism, liberalism, labour_organisation, reaction`.

`c(n,id)` is `n.contradictions[id]?.intensity ?? 0`; `dependent(n)` is true for `kind ∈ {colony, company, client, vassal, tributary, partitioned}`.

| idea                  | condition formula (clamped 0–1)                                                                                                          |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `nationalism`         | `0.30·c(extraction-autonomy)/100 + 0.20·c(centre-periphery)/100 + 0.20·literacy/100 + 0.15·unrest/100 + 0.15·(dependent ? 1 : 0.3)`      |
| `liberalism`          | `0.30·capacity/100 + 0.25·literacy/100 + 0.25·c(fiscal-consent)/100 + 0.20·dev/100`                                                      |
| `labour_organisation` | `0.35·c(accumulation-labour)/100 + 0.25·urban/100 + 0.20·literacy/100 + 0.20·workers/100`                                                |
| `reaction`            | `0.40·coercion/100 + 0.30·(regime ∈ {absolutist, theocratic, colonial, plantation} ? 1 : 0.2) + 0.20·(1−literacy/100) + 0.10·unrest/100` |

### 2.2 Per-interest presence and the 1804 seed

Each interest record gains a sparse `ideas` object: `{ [ideaId]: presence }`, only carriers, sorted keys, 0–100 at 6 dp. A positive presence is never below `PRESENCE_FLOOR = 10`.

No seed floor: `presence_0 = raw > 0 ? max(10, round6(raw)) : 0`, with

```js
raw = 100 · clamp(condition(n, idea), 0, 1) · susceptibility(interest, idea)
```

| interest     | nationalism | liberalism | labour_organisation | reaction |
| ------------ | ----------- | ---------- | ------------------- | -------- |
| landed       | 0.3         | 0.2        | 0.0                 | 0.8      |
| planters     | 0.2         | 0.1        | 0.0                 | 0.6      |
| peasantry    | 1.0         | 0.2        | 0.3                 | 0.3      |
| artisans     | 0.8         | 0.6        | 0.5                 | 0.3      |
| labour       | 0.5         | 0.3        | 1.0                 | 0.1      |
| capital      | 0.4         | 1.0        | 0.0                 | 0.2      |
| officials    | 0.5         | 0.6        | 0.1                 | 0.4      |
| clergy       | 0.2         | 0.1        | 0.0                 | 1.0      |
| military     | 0.6         | 0.2        | 0.0                 | 0.6      |
| pastoralists | 0.4         | 0.1        | 0.1                 | 0.4      |
| coerced      | 0.2         | 0.0        | 0.3                 | 0.3      |

Measured at 1804 (spike `poscounts-nofloor.mjs`): 332 populated nodes; a positive presence exists in **332** nations for every idea (latent carriers at the floor). State shares at t=0: reaction dominant in **314**, mean share **71.4**; liberalism dominant in **9**, mean share **12.3**; nationalism mean share **15.5** with social adoption in **3** nations; labour mean share **0.86**. Social adoption is 0 for liberalism, labour and reaction.

### 2.3 Derived scores

`suppression(n) = clamp(0.5 · coercion/100 + suppressionBonus(n.regime), 0, 1)`.

| regime         | bonus |
| -------------- | ----- |
| absolutist     | +0.20 |
| theocratic     | +0.25 |
| colonial       | +0.15 |
| plantation     | +0.10 |
| communal       | 0.00  |
| constitutional | −0.10 |
| none           | 0.00  |

`suppressionApplies(idea) = idea !== 'reaction'`. Reaction is the ideology of coercion; coercion sustains it rather than suppressing it.

`effective(n, i, idea) = presence(i, idea) · (1 − 0.5 · suppression(n))` when the idea is suppressed, otherwise `presence(i, idea)`.

**Social prevalence** (how widespread the idea is):

```js
social(n, idea) = Σ_i shareOf(i, n) · effective(n, i, idea) / Σ_i shareOf(i, n)   // 0 if the denominator is 0
```

**Raw state conviction** (the ruling bloc’s belief):

```js
vote_i     = interest.power · (0.25 + 0.75 · interest.access)      // stored access
consent_i  = clamp((interest.loyalty − 30) / 50, 0, 1) · (1 − 0.5 · coercion/100)
raw(n, idea) = Σ_{i ∈ rulingBloc} vote_i · consent_i · effective(n, i, idea)
               / Σ_{i ∈ rulingBloc} vote_i · consent_i             // 0 if the denominator is 0
```

**Relative state ideology (B-prime):**

```js
weight(n, idea) = raw(n, idea) · (IDEOLOGY_WEIGHT[n.ideology]?.[idea] ?? 1)
share(n, idea)  = 100 · weight(n, idea) / Σ_idea weight(n, idea)   // 0 if the sum is 0
dominant(n)     = argmax share; ties by IDEA_IDS order
adopted(n)      = share(n, dominant) >= 50
```

`stateProjection(n, idea) = (dominant === idea) ? share(n, idea) : 0` is what the state projects abroad.

| ideology          | nationalism | liberalism | labour_organisation | reaction |
| ----------------- | ----------- | ---------- | ------------------- | -------- |
| constitutionalism | 1.0         | 1.5        | 1.0                 | 0.5      |
| absolutism        | 1.0         | 0.5        | 0.5                 | 1.5      |
| mercantilism      | 1.0         | 1.5        | 0.5                 | 1.0      |
| theocratic        | 0.75        | 0.5        | 0.5                 | 1.5      |
| customary         | 1.0         | 0.5        | 0.5                 | 1.5      |
| none              | 1.0         | 1.0        | 1.0                 | 1.0      |

Interpretation: the regime is a **structural bias**, not a gate. A liberal minority in an absolutist state has a 0.5 weight but can still pull policy; it becomes the state ideology only at a 50 % share. This is the framework’s state-as-condensation corrected for the state form’s selective affinity.

### 2.4 Spread routes, reproduction and monthly update

Each route yields exposure 0–1:

```js
trade    = Σ_partners routeShare(n, b) · stateProjection(b, idea)/100
war      = max over enemies at war of stateProjection(enemy, idea)/100 · 0.5
print    = (literacy/100) · (capacity/100) · social(n, idea)/100 · ideaPrintFactor(n)
prestige = (dev/100) · max over top-5-dev nations b of stateProjection(b, idea)/100 · 0.5
exposure = clamp(0.35·trade + 0.25·war + 0.20·print + 0.20·prestige, 0, 1)
```

`routeShare` is the 016 accessor over the persisted route set. `print` is domestic public-sphere reproduction. `prestige` ranks the five highest `dev` nations; ties by ascending id.

Monthly update, simultaneous over a snapshot of all groups and nations (sorted ids):

```js
supp(idea) = suppressionApplies(idea) ? suppression(n) : 0
target     = min(100, condition·100·susceptibility·(IDEOLOGY_WEIGHT[ideology][idea] ?? 1))

presence += IDEA_RATE · susceptibility · exposure · (100 − presence)/100 · (1 − supp(idea))
presence += IDEA_REPRODUCTION · max(0, target − presence)/100 · (1 − supp(idea))
presence -= 0.5 · supp(idea) · max(0, presence − 10)/100
presence  = presence > 0 ? clamp(presence, 10, 100) : 0
```

`IDEA_RATE = 1.0`, `IDEA_REPRODUCTION = 0.5`. A group at 10 with exposure 0.2 gains ≈0.18/month and reaches 40 in about 16 years; at exposure 0.5 about 6 years. Reproduction anchors ideas to material conditions and the regime field; suppression only slows and hides nationalism, liberalism and labour. Reaction has no suppression and no decay.

Update order: snapshot → exposures → simultaneous growth → reproduction → suppression decay → clamp → recompute social/state → national-question check → bulletins.

**Performance rule:** build partner shares with one pass over `trade.routes` per tick; compute one `tradeContext` for `scarcity`; one per-nation export-share pass from the cached volumes; cache per-nation social/state shares tick-locally (pure function of stored fields; no cross-tick cache); never call `routeShare`, `colonialExportShare` or `scarcity` per nation or partner. Ideas + technology budget **≤ 13 ms/tick** (measured optimised pass 12.7 ms).

### 2.5 Adoption thresholds and effects

| constant            | value | meaning                                                          |
| ------------------- | ----- | ---------------------------------------------------------------- |
| `PRESENCE_FLOOR`    | 10    | a positive presence is never below this                          |
| `SOCIAL_ADOPT`      | 40    | social prevalence at which an idea is socially adopted           |
| `STATE_ADOPT`       | 50    | share at which the ruling bloc adopts the idea as state ideology |
| `IDEA_RATE`         | 1.0   | spread points/month at full exposure                             |
| `IDEA_REPRODUCTION` | 0.5   | domestic condition pull/month                                    |

Effects:

- **Demand shifts (per group).** `demandTargetFor(id, nation, delta)` adds `Σ_idea DEMAND_DELTA[idea][id] · effective(n, id, idea)/100`, clamped 0–1. Computed in `ideas.js`, passed from `driftInterests` via a callback; `interests.js` does not import `ideas.js`.
- **Instrument bias (soft, 2A).** `ideaBias(n, instrument) = clamp(1 + Σ_idea AFFINITY[instrument][idea] · share(n, idea)/100, 1, 1.5)`. Applied per instrument in a **per-context** bias array; never mutate the shared regime bias table.
- **Abolition bias (4A).** Only the conditional component: `abolition_act` gains `+0.5·share(liberalism)/100 + 0.25·share(labour_organisation)/100` when `c(coercion-freedom) >= 40`, then the 1.5 cap. No unconditional affinity row. No automatic abolition.

Demand delta table (at full effective presence):

| interest     | nationalism | liberalism | labour_organisation | reaction |
| ------------ | ----------- | ---------- | ------------------- | -------- |
| landed       | −0.05       | −0.05      | −0.05               | +0.08    |
| planters     | −0.05       | −0.03      | −0.04               | +0.06    |
| peasantry    | +0.10       | +0.02      | +0.04               | +0.03    |
| artisans     | +0.08       | +0.06      | +0.05               | −0.02    |
| labour       | +0.05       | +0.03      | +0.12               | −0.06    |
| capital      | −0.03       | +0.10      | −0.08               | −0.03    |
| officials    | +0.05       | +0.06      | +0.02               | +0.04    |
| clergy       | −0.02       | −0.05      | −0.02               | +0.10    |
| military     | +0.03       | −0.02      | 0.00                | +0.05    |
| pastoralists | +0.03       | 0.00       | +0.01               | +0.02    |
| coerced      | +0.02       | +0.03      | +0.04               | −0.04    |

Instrument affinity table (added to the bias, cap 1.5):

| instrument              | affinities                                                  |
| ----------------------- | ----------------------------------------------------------- |
| `land_reform`           | nationalism 0.50, liberalism 0.20                           |
| `labour_rights`         | labour_organisation 0.50, liberalism 0.20                   |
| `representation_expand` | liberalism 0.50, nationalism 0.20, labour_organisation 0.20 |
| `church_subvention`     | reaction 0.50                                               |
| `army_expand`           | reaction 0.30, nationalism 0.30                             |
| `offices`               | reaction 0.20, liberalism 0.10                              |
| `tax_cut`               | liberalism 0.20                                             |
| `spend_relief`          | labour_organisation 0.20, nationalism 0.10                  |
| `police_expand`         | reaction 0.20                                               |
| `emergency_powers`      | reaction 0.20                                               |
| `press_control`         | reaction 0.20                                               |

### 2.6 National question (4C)

New contradiction id `national-question` (label “national question”), appended after `centre-periphery` in `CONTRADICTION_IDS`, poles `['@nation', '@state']`, channel `national`, reducer `representation_expand: { 'national-question': -4 }`.

**Creation path:** excluded from `eligibleContradictions`/`initialContradictions`. `runIdeas` computes the input and writes the **derived, non-persisted** `nation.nationalQuestionInput` (0–100) every tick. It adds the contradiction once when **social nationalism >= 40** and the gate holds; it then persists. This avoids a 1804 auto-creation, a NaN input and an `ideas.js ↔ contradictions.js` import cycle: `contradictions.js` reads `c.nationalQuestionInput`, never imports `ideas.js`.

Gate: `dependent(nation)` **or** `c(centre-periphery) >= 50`. For `partitioned`, the gap is social nationalism itself.

Input:

```js
gap = kind === 'partitioned' ? socialNationalism : max(0, socialNationalism − stateNationalism)
extractionPressure = clamp(2 · exportShare[n], 0, 1)   // one cached pass per tick
input = 0.60·gap/100 + 0.20·extractionPressure + 0.20·(1 − capacity/100)
nationalQuestionInput = round6(100 · clamp(input, 0, 1))
```

On first add by the player: `intensity = nationalQuestionInput`, `organisation = round6(0.5·intensity)`, insert then `sortKeys`, and emit a **`contradiction_tier`** bulletin (player only) with the liberation/integration label in `stakes`. The contradiction input is `nationalQuestionInput/100`; `contradictionContext` exposes that field. On the first tick after load the field is absent and reads 0, so intensity decays once before `runIdeas` restores it. `nationalQuestionInput` is not saved; the `nationalQuestion` boolean is.

Effects in `tickNation`: **legitimacy target** delta −2 at trenchant, −5 at antagonistic (the applied one-tick change is the usual `/120` smoothing). No territory, `kind`, `clientOf`, ownership or war-status change. On first add, emit a bulletin even though there is no prior tier; label “national integration” when `stateNationalism >= 40`, otherwise “national liberation”, stored in `stakes`. A `nationalQuestion` boolean is stored for 018. With the 1804 conditions the social-nationalism threshold is reached in only 3 nations at t=0 and rarely later; this is a logged calibration residual, not a gate failure, and 018 may tune the threshold with regime change.

## 3. Technology model

### 3.1 Catalog and gates

`TECH_IDS` (canonical order): `rail, steamship, telegraph, mass_press, steel, chemicals, electrification, oil_combustion`.

`nation.tech = [8]`, each 0–1 at 6 dp. A gate is a conjunction; no year term appears anywhere.

| tech              | gate                                              |
| ----------------- | ------------------------------------------------- |
| `rail`            | `dev ≥ 70`, `capacity ≥ 60`, `metalsOutput ≥ 2.0` |
| `steamship`       | `dev ≥ 65`, `capacity ≥ 60`, `urban ≥ 15`         |
| `telegraph`       | `capacity ≥ 70`, `literacy ≥ 60`                  |
| `mass_press`      | `literacy ≥ 50`, `capacity ≥ 50`                  |
| `steel`           | `dev ≥ 82`, `capacity ≥ 65`, `metalsOutput ≥ 4.0` |
| `chemicals`       | `dev ≥ 74`, `literacy ≥ 48`, `capacity ≥ 60`      |
| `electrification` | `dev ≥ 85`, `capacity ≥ 70`, `urban ≥ 20`         |
| `oil_combustion`  | `dev ≥ 88`, `capacity ≥ 72`, `urban ≥ 20`         |

`metalsOutput = commodityOutput(n)[metals]` (absolute, so large agrarian economies are not permanently excluded; the dev/capacity terms still select industrial adoption). Measured at 1804: UK 11.8, Qing 13.7, Russia 2.9; only the UK also clears the dev gate.

### 3.2 Seed and diffusion

- Seed at `createWorld` and `migrateV6`: `tech = 0.2` where the gate holds at that tick, else 0.
- Measured 1804 seed set: `rail` UK; `steamship` France, UK; `mass_press` UK, US; `chemicals` UK. `telegraph`, `steel`, `electrification`, `oil_combustion` seed nowhere.
- Monthly growth, only while the gate holds:
  `tech += (1/120) · (1 − tech) · contact · demandFactor`, `contact = 1 + 0.5 · partnerTechAverage` (0 if no partners), `demandFactor = 1 + 0.1 · (scarcity(n, metals) − 1)`, capped contact 2.0. `tech` is monotone and clamped 0–1.
- Use one cached trade context per tick for `scarcity`; do not rebuild it per nation.

### 3.3 Effects and caps

`t` is the technology level 0–1.

| tech              | effect                                                     |
| ----------------- | ---------------------------------------------------------- |
| `rail`            | dev growth ×(1 + 0.15t), output ×(1 + 0.02t)               |
| `steamship`       | trade ×(1 + 0.05t), navy ×(1 + 0.03t)                      |
| `telegraph`       | capacity growth ×(1 + 0.12t)                               |
| `mass_press`      | literacy growth ×(1 + 0.15t), idea print ×(1 + 0.20t)      |
| `steel`           | output ×(1 + 0.03t), war strength ×(1 + 0.05t)             |
| `chemicals`       | output ×(1 + 0.02t), pop growth ×(1 + 0.02t)               |
| `electrification` | dev growth ×(1 + 0.10t), capacity growth ×(1 + 0.10t)      |
| `oil_combustion`  | output ×(1 + 0.02t), trade ×(1 + 0.03t), navy ×(1 + 0.05t) |

Caps (after combining): output 1.10, trade 1.05, navy 1.10, war 1.10, dev growth 1.25, capacity growth 1.25, literacy growth 1.25, pop growth 1.05, idea print 1.20. Most caps are bounds rather than binding; G8 tests “respected”, not “binding”. There is no orphan urban-growth cap.

### 3.4 Insertion points and the t=0 rule

- **Output / growth:** `tickNation(world, nation, blockades)` multiplies output and the dev/urban/literacy/capacity/pop increments. `tickMaterial` keeps the clock inert and applies no tech factor.
- **Trade:** both `policyFactor` and `policyOf` multiply by `tradeFactor(a,b) = 1 + 0.5·(tradeTech(a) − 1) + 0.5·(tradeTech(b) − 1)`, pair-symmetric.
- **Navy:** effective navy wrappers multiply `nation.navy` by the navy factor in `blockade.js` (`maxNavyOf`) and `war.js` (`navySide`). Stored `navy` is unchanged.
- **War strength:** `strengthWithTech(world, nation) = strength(nation) · warFactor(nation)`; base `strength` is untouched. Used at `war.js:64`, `war.js:278`, `diplomacy.js:131`, and the navy wrappers `war.js:57`/`blockade.js:17`.
- **Ideas:** `print` exposure uses `ideaPrintFactor(n)`.

**t=0 inert rule:** every technology effect returns 1 when `world.clock.tick === 0`. The 1804 state stores the seeded levels, but `seedTrade`, `seedBlockadeStrengths`, the golden anchor fixture and all t=0 gates see no technology effect. Effects begin at tick 1.

## 4. State schema v7 and save

### 4.1 Schema

```js
WorldState {
  version: 7, engine: 5, clock, nations, player,
  meta, relations, wars, nonAggression,
  trade: { nu, pairs, ref, prices, routes },
  records: { bulletins, history, outcomes, worldLog, instrumentCounts }
}

NationState += tech: [8]                                   // 0–1, 6 dp
NationState += nationalQuestion: boolean
Interest   += ideas: { [ideaId]: presence }                // sparse, carriers only, 10–100, 6 dp
```

Invariants added (v7 profile):

- `tech.length === 8`, finite, 0–1, 6 dp;
- `interest.ideas` keys a subset of `IDEA_IDS`, values 0 or 10–100 at 6 dp, sorted, carrier only;
- `nationalQuestion` boolean; if true, a valid `national-question` entry exists;
- v7/engine 5; 013–016 invariants retained. `INTEREST_KEYS` stays the six scalar fields; `ideas` is validated separately and `state.test.js` asserts scalars + `ideas`.

### 4.2 Save v7

- `encodeV7`/`decodeV7` canonical JSON, 6 dp, sorted keys; `migrateV6(v6)` validates with a **v6 profile**, seeds technology **before** `seedTrade` (so tick > 0 trade sees the migrated levels), seeds ideas from conditions, and adds `national-question` where social nationalism >= 40 and the gate holds.
- `decodeV6` uses `assertV6Invariants`; `encodeV5`/`encodeV6` accept a v7 world and project only their own fields; v5 keeps mask 127. `decodeV5` uses the v5 profile. The shared `encodeNationV4` base drops `interests.ideas`, `tech` and `nationalQuestion`; `encodeWorldV5Body` uses `world.version >= 6`; the v6-shaped branch in `decodeV5` calls `assertV6Invariants`.
- Save gate **< 2 MB @2004** with full rings. Projection: v6 1,409,140 B + ≈100 KB ideas + ≈25 KB tech ≈ 1.55 MB; measured by worker C before phase close.
- Migration is deterministic: two runs byte-identical.

## 5. Records and bulletins

Two kinds appended to `BULLETIN_KINDS`, `BULLETIN_DEADLINES`, `WORLD_SEVERITY`:

| kind           | source | target | trigger                                                 | severity | deadline |
| -------------- | ------ | ------ | ------------------------------------------------------- | -------- | -------- |
| `idea_shift`   | world  | player | player’s dominant idea changes, or its share crosses 50 | 1        | 1        |
| `tech_adopted` | world  | player | a player technology first reaches 0.5                   | 1        | 2        |

`idea_shift` compares the shares captured at the **start of `runIdeas`** with the post-update shares; the t=0 baseline is the seeded state, so UK/France do not fire a false tick-1 bulletin. The first `national-question` add fires a bulletin with the liberation/integration label in `stakes`. Existing rings and caps are inherited.

## 6. Tests and gates

| Gate                  | Measure                                                                                                                                                                                                                                                                                            |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1 schema             | v7/engine 5; **333 entities / 332 populated trade nodes**; tech length 8, 0–1, 6 dp; interest ideas sparse/valid; national-question valid; 013–016 invariants retained                                                                                                                             |
| G2 determinism        | identical `worldHash` at 1/12/120 ticks; save→load→tick identical; `migrateV6` deterministic and byte-identical                                                                                                                                                                                    |
| G3 1804 anchor        | positive presence 332/332/332/332; state shares: reaction **adopted** (share ≥50) in 314, mean 71.4; liberalism adopted in 9, mean 12.3; nationalism mean 15.5, social adoption 3; labour mean 0.86; social adoption 0 for liberalism/labour/reaction; floor 10                                    |
| G4 spread             | trade monotone in partner state share and `routeShare`; war only for belligerents; print monotone in literacy/capacity/social; prestige only from the top-5 dev set; exposure 0–1; reproduction monotone in condition                                                                              |
| G5 social/state       | formulas exact on a fixture; consent 0 at loyalty ≤30; consent falls with coercion; raw 0 with no ruling bloc; `abs(Σ share − 100) ≤ 1e-4`; ideology weight applied; stored access used; adoption exactly at share 50                                                                              |
| G6 adoption effects   | demand delta signs/clamps exact; instrument bias cap 1.5 and affinity ordering; abolition bias conditional only (no unconditional row); no instrument locks                                                                                                                                        |
| G7 tech gates/seed    | exact 1804 seed set; no tech without every gate term; no year term; absolute `metalsOutput` gates                                                                                                                                                                                                  |
| G8 tech effects       | caps respected; growth monotone; t=0 factors exactly 1; 013 golden anchors exact at t=0; 120-tick fiscal stability (013 G9 tolerances) passes                                                                                                                                                      |
| G9 national question  | added only in the ideas step when social nationalism ≥40 and gate; no 1804 auto-entry; input exact; partitioned exception; legitimacy **target** −2/−5; first bulletin; no territory/kind/ownership change; persists; 2400 log counts nations with `nationalQuestion === true` (logged, not gated) |
| G10 records           | both kinds valid, live ids, deadlines, rings; player-targeted only; no false tick-1 `idea_shift`                                                                                                                                                                                                   |
| G11 performance       | 100 ticks < **9 s**; p95 non-refresh < **100 ms**; refresh < 250 ms; ideas+tech ≤ **13 ms/tick**                                                                                                                                                                                                   |
| G12 regression        | 207 existing engine tests (including updated contradictions/bulletins/save-v5/diplomacy) + new ideas/technology/save-v7; 17 Playwright; `check` + `format:check`                                                                                                                                   |
| G13 no date scripting | no year literal other than the existing 1804; no calendar comparison added                                                                                                                                                                                                                         |
| G14 save v7           | round-trip at 1804/2004/2400; `migrateV6` from v6; < 2 MB @2004; v6/v5 codecs still pass; v7→v5/v6 projections                                                                                                                                                                                     |
| G15 git               | baseline tag `spec-016-clean`; both duplicate-war fix commits; one commit per worker/fix; `spec-017-clean` tag; clean tree at close                                                                                                                                                                |

**Logged, not gated (2400 ticks):** mean social prevalence and state shares per idea; number of states with share ≥25 and ≥50; number of nations with `nationalQuestion === true`; technology adoption and mean levels; no NaN; `assertInvariants` every 120 ticks; debt ceiling at t=2400; 013 anchor table exact at t=0. The log is archived in the phase-close evidence; it does not force diffusion targets.

**3C acceptance test:** a scratch copy with `voteFor` reading stored access runs `tests/engine/{interests,cabinet,diplomacy,world}.test.js` and the 120-tick anchors. Result already measured: **42/42 pass**; `representation_expand` raises labour/peasant/artisan vote weights by 0.0099/0.0049/0.0086. If any pinned anchor fails after implementation, STOP-and-report.

**Duplicate-war acceptance:** the 015 `callUpAllies` guard **and** the `buildSides` dependent-side filter, each with a regression test; a plain 2400-tick run with `assertInvariants` every 120 ticks must complete.

## 7. Constants approval table

| #   | Constant                     | Value                                                                                     |
| --- | ---------------------------- | ----------------------------------------------------------------------------------------- |
| 1   | `IDEA_IDS`                   | nationalism, liberalism, labour_organisation, reaction                                    |
| 2   | presence scale               | 0–100, floor 10, 6 dp                                                                     |
| 3   | seed                         | no floor: `100·condition·susceptibility`                                                  |
| 4   | `SOCIAL_ADOPT`               | 40                                                                                        |
| 5   | `STATE_ADOPT`                | 50 (relative share)                                                                       |
| 6   | `IDEA_RATE`                  | 1.0                                                                                       |
| 7   | `IDEA_REPRODUCTION`          | 0.5                                                                                       |
| 8   | route weights                | trade 0.35, war 0.25, print 0.20, prestige 0.20                                           |
| 9   | war spread factor            | 0.5                                                                                       |
| 10  | prestige set / factor        | top 5 by dev / 0.5                                                                        |
| 11  | suppression coercion         | 0.5                                                                                       |
| 12  | suppression bonuses          | abs 0.20, theo 0.25, col 0.15, plan 0.10, com 0, const −0.10, none 0                      |
| 13  | reaction exemption           | suppression 0 and no decay for reaction                                                   |
| 14  | suppression decay / hide     | 0.5 / 0.5                                                                                 |
| 15  | consent floor / scale        | 30 / 50                                                                                   |
| 16  | consent coercion             | 0.5                                                                                       |
| 17  | political access weight      | 0.75 (base 0.25), stored access                                                           |
| 18  | `IDEOLOGY_WEIGHT`            | §2.3 table                                                                                |
| 19  | demand deltas                | §2.5 table                                                                                |
| 20  | instrument affinity          | §2.5 table                                                                                |
| 21  | idea bias cap                | 1.5                                                                                       |
| 22  | abolition bias               | conditional lib 0.5, labour 0.25, floor 40                                                |
| 23  | national-question input      | gap 0.60, extraction 0.20, capacity 0.20                                                  |
| 24  | national-question legitimacy | target −2 trenchant, −5 antagonistic                                                      |
| 25  | `TECH_IDS`                   | rail, steamship, telegraph, mass_press, steel, chemicals, electrification, oil_combustion |
| 26  | tech seed                    | 0.2                                                                                       |
| 27  | tech rate                    | 1/120 per month                                                                           |
| 28  | tech contact                 | `1 + 0.5·partner average`, × demand factor, cap 2.0                                       |
| 29  | tech gates                   | §3.1 table (absolute `metalsOutput`)                                                      |
| 30  | tech effects                 | §3.3 table                                                                                |
| 31  | caps                         | output 1.10, trade 1.05, navy 1.10, war 1.10, growth 1.25, pop 1.05, print 1.20           |
| 32  | t=0 rule                     | all tech factors 1 at tick 0                                                              |
| 33  | save                         | v7 / engine 5, < 2 MB @2004                                                               |
| 34  | bulletins                    | `idea_shift` (1/1), `tech_adopted` (1/2)                                                  |
| 35  | performance                  | 9 s / 100 ms p95 / 250 ms; ideas+tech ≤ 13 ms/tick                                        |
| 36  | calibration                  | structural strict, 2400 shares/counts logged                                              |
| 37  | git                          | baseline tag, duplicate-war fix commit, per-worker commits, phase tag, clean tree         |

## 8. Spike, attack and evidence

Pre-draft measurements: `/tmp/opencode/qa017/{spike-t0,sweep2,poscounts,blocscore,blocaff,calib2400*}.mjs`. They fix the 1804 configuration, the reactionary-equilibrium trajectory and the performance risk.

First attack: 7 blockers + 15 non-blocking, resolved here. Second attack after this revision; report archived as `wiki/evidence/017-spec-attack-REPORT.md`.

Pre-dispatch evidence: 2400-tick logged run (calib model), 3C stored-access spike (42/42), duplicate-war 2400 run, v7 save projection. Archived in `wiki/evidence/017-spike-REPORT.md`.

## 9. Dispatch and git protocol

Git is installed (2.56.0); baseline commit `2527d93` and tag `spec-016-clean` exist. Local identity `World Atlas Engine <engine@localhost>`, no remote. `.gitignore` excludes `node_modules/`, `dist/`, `test-results/`, `playwright-report/`, `.vite/`, `*.log`. Root `index.html` and `scripts/reference/*.geojson` are tracked.

Before worker A: commit the spec and INDEX (`docs: spec 017 draft and attack resolutions`), and land the two 015 invariant fixes (`fix(015): prevent duplicate atWar call-up`, `fix(015): drop duplicate dependent war sides`) so the tree is clean and the 2400-tick run completes.

Three sequential workers, each committing only its own files after targeted checks:

- **A (ideas):** `src/engine/ideas.js`, `state.js` v7/engine-5 bump + idea fields/invariants/seed, `interests.js` demand callback + stored access, `contradictions.js` national-question + reducer + context, `tick.js` idea demand callback + national-question legitimacy delta, `tests/engine/{ideas,state,interests,contradictions}.test.js` (A owns the version/`state.test.js` bump). Commit `spec-017(A): ideas core`.
- **B (technology):** `src/engine/technology.js`, `state.js` tech field/seed/invariants, `tick.js`/`trade.js`/`war.js`/`blockade.js`/`diplomacy.js` effect hooks (after the two committed 015 fixes), `tests/engine/{technology,tick,world,diplomacy}.test.js`. Commit `spec-017(B): technology`.
- **C (save/records/gates):** `save.js` v7 + `migrateV6` + v6/v5 projections, `cabinet.js` idea bias, `bulletins.js` two kinds + first national-question bulletin, `world.js` steps, `index.js`, `package.json`, `tests/engine/{save-v7,save-v5,save-v6,cabinet,bulletins,dynamics,instruments,perf}.test.js`, full gate pass. Commit `spec-017(C): save v7 and gates`.

A failing targeted check means **no commit**; the worker reports. Fix rounds are `spec-017(fix N): ...`. Phase close once: `npm run test:engine` + `npm run verify` + `npm run qa:grid`, then commit docs/evidence, tag `spec-017-clean`, and confirm `git status --porcelain` is empty.
