# Spec 014 — Interests, contradictions, cabinets, bulletins (stage 2)

Status: **CLEAN** (phase close 2026-11-28) · Author: orchestration session 2026-11-27 · Evidence: `wiki/evidence/014-spec-attack-REPORT.md`, `wiki/evidence/014-phase-close-REPORT.md`
Related: ADR-005 (framework), ADR-006 (architecture §3–§6), spec 006 (superseded wording), spec 013 (engine core), spec 011 (grid).
Scope: stage-2 engine only. Variable interest roster, positional power + cabinet weights, contradiction state machines, 15 instruments, cabinet AI, bulletin records, save v4, bounded data corrections. **No UI wiring, no diplomacy/war/trade, no idea diffusion, no regime transitions, no class-share ticking.**

## 0. Confirmed decisions

| Decision       | Choice                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------ |
| Visibility     | Headless; `src/engine/` only, `node:test`                                                                    |
| Roster         | Variable per nation (11-entry catalog, existence predicates)                                                 |
| Power          | Positional; population sublinear (exponent 0.40 on pop, 0.85 on share); position + organisation dominate     |
| Cabinet votes  | `power × (0.25 + 0.75·access)` — institutional access filters votes, not the register                        |
| Contradictions | 10-entry catalog, instantiated only when all interest poles exist; virtual poles `@state/@legalOrder/@world` |
| Instruments    | 15 (fiscal 4, coercive 3, legislative 4, patronage 3, infrastructure 1)                                      |
| Budget         | `2 + (capacity ≥ 70 ? 1 : 0)` instruments/month; legislative cooldowns                                       |
| Save           | v4 + `migrateV3`; gate < 800 KB (derived fields not persisted)                                               |
| Data fixes     | 10 population rows + 15 coerced rows (Hawaiʻi + Caribbean/Guiana plantation defect)                          |

## 1. Architecture

New files: `src/engine/politics.js`, `interests.js`, `contradictions.js`, `instruments.js`, `cabinet.js`, `bulletins.js`.
Changed: `state.js` (schema, roster init), `tick.js` (steps 2–7), `save.js` (`encodeV4/decodeV4/migrateV3`), `profiles.js` (correction tables, coerced default), `index.js`, `package.json` (`check` list).
New tests: `tests/engine/{interests,contradictions,cabinet,bulletins,save-v4}.test.js`.

Tick order is contract (ADR-006 §3): material → interests → contradictions → cabinets → outcomes → records. `tickMonth(world, options)` keeps the 013 signature; `options.playerActions` is an array (default `[]`).

## 2. Politics priors (§ `politics.js`)

`REGIMES = ['absolutist','constitutional','colonial','plantation','theocratic','communal','none']`.

Regime by kind/archetype, in order:

```js
if (kind === 'unexplored') regime = 'none';
else if (THEOCRATIC_NAMES.includes(name)) regime = 'theocratic';
else if (kind === 'colony' || kind === 'company') regime = 'colonial';
else if (kind === 'client' || kind === 'vassal' || kind === 'tributary' || kind === 'partitioned')
  regime = 'colonial';
else if (kind === 'contested') regime = 'communal';
else if (kind === 'de-facto' || kind === 'customary') regime = 'communal';
else if (archetype === 'plantation') regime = 'plantation';
else if (dev >= 55 && (archetype === 'industrial' || archetype === 'mercantile')) regime = 'constitutional';
else regime = 'absolutist';
```

`THEOCRATIC_NAMES = ['Qajar Persia','Sokoto Caliphate (nascent)','Tibet','Kingdom of Sikkim','Bhutan','Nepal']` (absent names are skipped).

Ideology: `{absolutist:'absolutism', constitutional:'constitutionalism', colonial:'mercantilism', plantation:'mercantilism', theocratic:'theocratic', communal:'customary', none:'customary'}`.

Instrument bias (added to utility, multiplicative on family score):

| ideology          | fiscal | coercive | legislative | patronage | infrastructure |
| ----------------- | ------ | -------- | ----------- | --------- | -------------- |
| absolutism        | 1.00   | 1.15     | 0.90        | 1.05      | 1.00           |
| constitutionalism | 1.05   | 0.90     | 1.15        | 1.00      | 1.05           |
| mercantilism      | 1.10   | 1.00     | 0.95        | 1.00      | 1.05           |
| theocratic        | 1.00   | 1.00     | 0.90        | 1.15      | 0.95           |
| customary         | 0.95   | 1.05     | 1.00        | 1.00      | 0.90           |
| (none)            | 1.00   | 1.00     | 1.00        | 1.00      | 1.00           |

`coercion = round6(clamp(0.55·capacity + 0.15·legitimacy + regimeBonus, 0, 100))`, `regimeBonus = {absolutist:+10, constitutional:−5, colonial:+5, plantation:+8, theocratic:+5, communal:−10, none:0}`.

## 3. Interest catalog (§ `interests.js`)

```js
INTERESTS = [
  'landed',
  'planters',
  'peasantry',
  'artisans',
  'labour',
  'capital',
  'officials',
  'clergy',
  'military',
  'pastoralists',
  'coerced',
];
```

Class anchor: `landed→landowners, peasantry→peasants, artisans→artisans, labour→workers, capital→merchants, officials→bureaucrats, pastoralists→pastoral, coerced→coerced`. `planters` notional share `min(landowners, 2)`; `clergy` and `military` notional share `1.5`.

### 3.1 Existence predicates (computed once at 1804, persisted)

Units: bare thresholds (`landowners ≥ 1.5`, `coerced ≥ 8/5`, `pastoral ≥ 8/6`, `urban ≥ 8/6`) are **class-share percentages**; `abs(interest) = pop × share/100` is in **millions**. The share reading is the pinned one; the absolute reading breaks G3.

| id           | included when                                 |
| ------------ | --------------------------------------------- |
| landed       | landowners ≥ 1.5 && abs ≥ 0.005               |
| planters     | archetype === 'plantation' \|\| coerced ≥ 8   |
| peasantry    | abs ≥ 0.05                                    |
| artisans     | abs ≥ 0.02                                    |
| labour       | abs ≥ 0.15 && urban ≥ 8                       |
| capital      | abs ≥ 0.01 && urban ≥ 6                       |
| officials    | capacity ≥ 20 \|\| abs(bureaucrats) ≥ 0.05    |
| clergy       | legitimacy ≥ 35                               |
| military     | capacity ≥ 20                                 |
| pastoralists | pastoral ≥ 8 \|\| (pastoral ≥ 6 && abs ≥ 0.5) |
| coerced      | coerced ≥ 5                                   |

`kind === 'unexplored' || pop ≤ 0` → empty roster and empty contradiction register.

### 3.2 Positional components (pinned)

| id           | property | coercion |
| ------------ | -------- | -------- |
| landed       | 1.00     | 0.25     |
| planters     | 0.90     | 0.40     |
| peasantry    | 0.05     | 0.00     |
| artisans     | 0.15     | 0.00     |
| labour       | 0.02     | 0.00     |
| capital      | 0.70     | 0.00     |
| officials    | 0.05     | 0.30     |
| clergy       | 0.35     | 0.00     |
| military     | 0.10     | 1.00     |
| pastoralists | 0.10     | 0.00     |
| coerced      | 0.00     | 0.00     |

`ACCESS[regime][interest]` (institutional access):

| interest     | absolutist | constitutional | colonial | plantation | theocratic | communal |
| ------------ | ---------- | -------------- | -------- | ---------- | ---------- | -------- |
| landed       | .80        | .90            | .50      | .70        | .70        | .60      |
| planters     | .60        | .60            | .50      | .80        | .50        | .40      |
| peasantry    | .00        | .05            | .05      | .05        | .05        | .10      |
| artisans     | .15        | .25            | .10      | .10        | .20        | .15      |
| labour       | .02        | .15            | .02      | .02        | .02        | .05      |
| capital      | .40        | .60            | .50      | .45        | .30        | .30      |
| officials    | .90        | .50            | 1.00     | .80        | .80        | .50      |
| clergy       | .60        | .50            | .50      | .50        | .90        | .50      |
| military     | .70        | .60            | .80      | .70        | .60        | .50      |
| pastoralists | .05        | .05            | .05      | .05        | .05        | .10      |
| coerced      | .00        | .00            | .00      | .00        | .00        | .00      |

`LEGAL[regime][interest]` (legal standing):

| interest     | absolutist | constitutional | colonial | plantation | theocratic | communal |
| ------------ | ---------- | -------------- | -------- | ---------- | ---------- | -------- |
| landed       | 1.00       | 1.00           | .80      | .80        | .90        | .80      |
| planters     | .90        | .90            | .90      | .90        | .80        | .70      |
| peasantry    | .10        | .20            | .10      | .10        | .15        | .40      |
| artisans     | .50        | .70            | .40      | .30        | .50        | .50      |
| labour       | .15        | .35            | .10      | .10        | .15        | .20      |
| capital      | .80        | .90            | .70      | .70        | .60        | .60      |
| officials    | .70        | .80            | .90      | .80        | .80        | .60      |
| clergy       | .80        | .80            | .60      | .60        | 1.00       | .70      |
| military     | .60        | .60            | .60      | .60        | .60        | .50      |
| pastoralists | .30        | .30            | .20      | .20        | .30        | .40      |
| coerced      | .00        | .00            | .00      | .00        | .00        | .10      |

### 3.3 Organisation

`orgMult = {absolutist:.70, constitutional:1.00, colonial:.50, plantation:.40, theocratic:.60, communal:.55, none:1}`

| interest     | mod |
| ------------ | --- |
| landed       | +10 |
| planters     | +10 |
| peasantry    | −5  |
| artisans     | +5  |
| labour       | +5  |
| capital      | +10 |
| officials    | +20 |
| clergy       | +15 |
| military     | +15 |
| pastoralists | −5  |
| coerced      | −10 |

`organisation₀ = round6(clamp(orgMult·(0.15·dev + 0.15·literacy + 0.10·urban + mod), 0, 100))`.

### 3.4 Power and cabinet weight

```js
position = 0.10 + 0.9·property + 0.9·access + 0.7·coercion + 0.5·legal;
power    = round6(pop^0.40 × (share/100)^0.85 × position × (0.30 + 0.70·organisation/100));
vote     = power × (0.25 + 0.75·access);   // derived at cabinet time, not stored
```

`share` = class share (or notional). `access` is stored in [0, 1] (all deltas clamped). `power` is stored and is the register/contradiction weight. `powerShare.i = power_i / Σ_roster power` (`0` if the roster is empty). `vote` is normalised over the roster inside `cabinet.js`. UI normalises within nation (015).

### 3.5 Demands, fulfilment, loyalty, stance

Demand tokens (pinned vocabulary, 21): `property_security, low_land_tax, labour_retention, land_access, low_rent, tariff_protection, market_access, wages, combination_rights, legal_security, infrastructure, offices, salaries, establishment, moral_regulation, budget_share, command_autonomy, grazing_access, mobility, abolition, compensation`.

Initial `demandFulfil` target per interest:

| interest     | target                                            |
| ------------ | ------------------------------------------------- |
| landed       | `1 − clamp(revenue/(0.08·output), 0, 2)/2`        |
| planters     | `clamp(coerced/20, 0, 1)`                         |
| peasantry    | `1 − unrest/100`                                  |
| artisans     | `1 − clamp((dev − 50)/100, 0, 1)`                 |
| labour       | `clamp(1 − unrest/100 + 0.2·(1 − dev/100), 0, 1)` |
| capital      | `clamp((capacity/100)·(1 − debtRatio/3), 0, 1)`   |
| officials    | `capacity/100`                                    |
| clergy       | `legitimacy/100`                                  |
| military     | `coercion/100`                                    |
| pastoralists | `1 − clamp(urban/50, 0, 1)`                       |
| coerced      | `1 − clamp(coerced/20, 0, 1)`                     |

`annualRevenue = max(revenue·12, output·0.08·capacity/100, 1e-9)`; `debtRatio = debt / annualRevenue` (both max-terms are required: at 1804 `revenue = 0` by construction, so the bare `revenue·12` gives ratio 1e9 and 26 % of all targets start ≥ 70).

Initial `demandFulfil` = its target at 1804; initial `loyalty = clamp(20 + 60·demandFulfil + 0.2·(legitimacy − 50), 0, 100)`.

Drift each tick: `demandFulfil += (target − demandFulfil)/24`; `targetLoyalty = clamp(20 + 60·demandFulfil + 0.2·(legitimacy − 50), 0, 100)`; `loyalty += (targetLoyalty − loyalty)/18`. Initial `demandFulfil = target`, `loyalty = targetLoyalty`, `expression = organisation`.

Stance by loyalty: `≥60 loyal`, `45–60 acquiescent`, `30–45 petitioning`, `15–30 obstructive`, `<15 hostile`. Stance is derived each tick and stored.

## 4. Contradictions (§ `contradictions.js`)

Catalog (poles are interest ids unless prefixed `@`; all interest poles must be in the roster):

| id                  | poles                             | inputs (weights)                                                        | channel        |
| ------------------- | --------------------------------- | ----------------------------------------------------------------------- | -------------- |
| surplus-tenure      | landed, peasantry                 | .45·(1−fulfil.peasantry) + .30·unrest/100 + .25·powerShare.landed       | fiscal         |
| accumulation-labour | capital, labour                   | .35·urban/100 + .25·dev/100 + .40·(1−fulfil.labour)                     | legislative    |
| coercion-freedom    | planters, coerced                 | .60·coerced/100 + .40·(1−legal.coerced)                                 | legislative    |
| extraction-autonomy | officials, peasantry              | .35·extraction + .35·(1−dev/100) + .30·(1−literacy/100)                 | colonial       |
| fiscal-consent      | officials, @state                 | .50·debtRatio/3 + .30·(1−legitimacy/100) + .20·(1−fulfil.capital)       | fiscal         |
| enclosure-mobility  | landed, pastoralists              | .50·min(1, pastoral/25) + .30·(1−fulfil.pastoralists) + .20·(1−dev/100) | coercive       |
| rights-dependence   | @labour_or_peasantry, @legalOrder | .50·(1−legalAvg) + .30·literacy/100 + .20·(1−fulfil.artisans)           | legislative    |
| world-subordination | capital, @world                   | .50·max(0,(60−dev)/60) + .30·(1−fulfil.capital) + .20·(1−capacity/100)  | market         |
| church-state        | clergy, officials                 | .50·powerShare.clergy + .30·(1−capacity/100) + .20·(1−literacy/100)     | ecclesiastical |
| centre-periphery    | officials, landed                 | .60·min(1, pop/100) + .40·(1−capacity/100)                              | fiscal         |

Gates: `extraction-autonomy` only for `colony|company|client|vassal|tributary|partitioned`; `fiscal-consent` only if `fiscal`; `centre-periphery` only if `pop ≥ 5`. `@labour_or_peasantry` is true if either is in the roster; `@legalOrder` and `@world` are always true. `legalAvg` = mean `legal` over roster (`0` if empty); `powerShare` as §3.4; `extraction = clamp(revenue/(0.08·max(output,1e-9)), 0, 2)/2`; `fulfil.artisans ?? 0` (Hawaiʻi has no artisans).

Initial state (1804 and `migrateV3`): `intensity = target`; `organisation = expression = round6(clamp(target·0.5, 0, 100))`; `rank` by score; `tier` derived. `rulingBloc` = top-3 vote interests at init.

State machine per tick:

```js
target    = 100·clamp(Σ wᵢxᵢ, 0, 1);
intensity = clamp(intensity + (target − intensity)/24, 0, 100);
organisation = clamp(organisation + (intensity/100)·(1 − organisation/100)/2, 0, 100);
expression   = clamp(intensity > 45 ? organisation : organisation·0.5, 0, 100);
tier      = intensity < 45 ? 'latent' : intensity < 70 ? 'trenchant' : 'antagonistic';
score     = intensity·(0.5 + organisation/200);
rank      = 'principal' if max score (ties: catalog order), else 'secondary';
```

`rank` is stored on every instantiated contradiction (one principal). Tier stored. `channel` from catalog.

Outcome check (after cabinet, step 5): if `tier === 'antagonistic' && organisation ≥ 60 && (debtRatio ≥ 2 || coercion < 40)` → `rupture`: `legitimacy −= 10`, `coercion −= 5`, `intensity = 50`, `organisation = 40`, `rulingBloc` reshuffles to the top-3 vote interests, emit `outcome{kind:'rupture'}`. Cooldown 24 months per contradiction (`records.outcomes` last entry guard). `concession`/`repression` are recorded by the cabinet instrument that reduces an antagonistic contradiction by ≥ 8 intensity in one action.

Every contradiction has at least one reducer in §5 (G5 requires it): `extraction-autonomy` ← `build_canals` −3 and `land_reform` −3; `enclosure-mobility` ← `spend_relief` −4 and `land_reform` −4; `centre-periphery` ← `offices` −4 and `build_canals` −3; `church-state` ← `church_subvention` −6; `world-subordination` ← `build_canals` −2 and `tax_cut` −2.

**Abolition mutation (the only mid-run roster change):** `abolition_act` sets `classes.coerced = 0` (renormalised into `peasants`), deletes the `planters` and `coerced` interest keys, deletes `coercion-freedom`, recomputes `power` for surviving interests from the new shares, re-ranks the register (catalog order) and re-derives `rulingBloc`. No other path mutates the roster; `decodeV4` validates the invariant "contradiction interest-poles ⊆ roster" after this mutation.

## 5. Instruments (§ `instruments.js`)

`costOut` = debt increase as a fraction of annual output; `dLeg` = legitimacy delta; `dCoer` = coercion delta; `cd` = cooldown months. `loyalty` deltas apply on execution; `intensity/org/expression` deltas apply to the _principal_ contradiction unless the instrument names one. `serves` tokens feed alignment: `align(i,a) = Σ_t demandWeight(i,t)·serves(a,t)` with demand weights `1.0` for the interest's primary token, `0.5` secondary (pinned per interest below).

| id                    | family         | costOut | dLeg | dCoer | cd  | serves                                         | loyalty (+)                           | loyalty (−)                      | contradiction effects                                                                   |
| --------------------- | -------------- | ------- | ---- | ----- | --- | ---------------------------------------------- | ------------------------------------- | -------------------------------- | --------------------------------------------------------------------------------------- |
| tax_raise             | fiscal         | 0       | −3   | 0     | 0   | salaries +1, low_land_tax −1                   | —                                     | peasantry 4, labour 4, capital 3 | fiscal-consent +5, rights-dependence +2                                                 |
| tax_cut               | fiscal         | 0.01    | +2   | 0     | 0   | low_land_tax +1                                | landed 4, capital 4                   | —                                | fiscal-consent −4, world-subordination −2                                               |
| spend_relief          | fiscal         | 0.02    | +3   | 0     | 0   | land_access +1, wages +1, grazing_access +1    | peasantry 5, labour 5, pastoralists 3 | —                                | surplus-tenure −3, fiscal-consent −3, enclosure-mobility −4                             |
| borrow                | fiscal         | 0.05    | 0    | 0     | 0   | legal_security +1                              | capital 3                             | —                                | fiscal-consent +2                                                                       |
| police_expand         | coercive       | 0.01    | −1   | +3    | 0   | property_security +1                           | landed 2                              | labour 3                         | principal expression −6, organisation +2                                                |
| emergency_powers      | coercive       | 0.01    | −5   | +5    | 0   | command_autonomy +1                            | military 4                            | labour 4, peasantry 4            | principal expression −12, organisation +6                                               |
| army_expand           | coercive       | 0.03    | −1   | +6    | 0   | budget_share +1                                | military 6, officials 2               | —                                | fiscal-consent +3                                                                       |
| land_reform           | legislative    | 0.02    | +2   | 0     | 6   | land_access +1, low_rent +1, grazing_access +1 | peasantry 8, pastoralists 4           | landed 8                         | surplus-tenure −10, rights-dependence −3, extraction-autonomy −3, enclosure-mobility −4 |
| labour_rights         | legislative    | 0.01    | +1   | 0     | 6   | combination_rights +1, wages +1                | labour 8                              | capital 6                        | accumulation-labour −8, rights-dependence −4; labour legal +0.05                        |
| representation_expand | legislative    | 0.01    | +3   | 0     | 12  | legal_security +1, combination_rights +1       | artisans 4, capital 2, labour 3       | landed 2                         | rights-dependence −6; access labour/peasantry/artisans +0.05                            |
| abolition_act         | legislative    | 0.04    | +4   | 0     | 24  | abolition +1, compensation +1                  | —                                     | planters 20                      | coercion-freedom −25; see mutation (§4)                                                 |
| offices               | patronage      | 0.01    | +2   | 0     | 0   | offices +1, salaries +1                        | officials 6, capital 3                | —                                | fiscal-consent +2, centre-periphery −4                                                  |
| church_subvention     | patronage      | 0.01    | +3   | 0     | 0   | establishment +1, moral_regulation +1          | clergy 8                              | —                                | church-state −6                                                                         |
| press_control         | patronage      | 0.01    | −1   | 0     | 6   | moral_regulation +1                            | clergy 2                              | artisans 2                       | principal expression −8, organisation +3                                                |
| build_canals          | infrastructure | 0.03    | 0    | 0     | 12  | infrastructure +1, market_access +1            | capital 5, labour 1                   | —                                | world-subordination −2, extraction-autonomy −3, centre-periphery −3; dev +1, urban +0.5 |

Alignment: `align(i,a) = Σ_t demandWeight(i,t)·serves(a,t)`, where `serves(a,t) ∈ {−1,0,1}` (presence/sign only — no 0.5 column values), `demandWeight` = 1.0 for the primary token and 0.5 for the secondary. Every instrument must have ≥ 1 non-zero (interest, token) pair; `press_control` aligns with clergy via `moral_regulation`, `tax_raise` with officials via `salaries`, `representation_expand` with capital via `legal_security`.

Primary/secondary demand tokens per interest:

| interest     | primary           | secondary          |
| ------------ | ----------------- | ------------------ |
| landed       | property_security | low_land_tax       |
| planters     | labour_retention  | market_access      |
| peasantry    | land_access       | low_rent           |
| artisans     | tariff_protection | legal_security     |
| labour       | wages             | combination_rights |
| capital      | legal_security    | infrastructure     |
| officials    | offices           | salaries           |
| clergy       | establishment     | moral_regulation   |
| military     | budget_share      | command_autonomy   |
| pastoralists | grazing_access    | mobility           |
| coerced      | abolition         | compensation       |

Feasibility:

```js
familyMult = { fiscal: fiscal ? 1 : 0, coercive: coercion/100, legislative: capacity/100,
               patronage: legitimacy/100, infrastructure: (capacity/100)·(1 − clamp(debtRatio/3, 0, 1)) };
affordability = (!fiscal || costOut === 0) ? 1
              : max(0.15, clamp(1 − (debt + costOut·output)/(3·annualRevenue), 0, 1));
f = clamp(familyMult · affordability, 0, 1);
```

The 0.15 affordability floor keeps costed instruments reachable when debt sits at the 3× ceiling (without it, cabinets collapse to zero-cost `tax_raise` at 86 % of fiscal actions). Non-fiscal nations ignore `costOut` (their debt stays 0) and cannot use `fiscal` instruments; they retain the other 11. Empty-roster nations (Antarctica) skip the cabinet entirely. Every executed instrument increments `records.instrumentCounts[id]` (all nations, deterministic), the data source for G5/G7.

Utility: `u = Σᵢ voteᵢ·align(i,a) · f · ideologyBias[family] · pressure · saturation + 0.02·capacity/100`, `saturation = 0.85^k` (`k` = times that nation executed the instrument in the last 6 months; without it, one instrument takes 41–86 % of actions). `pressure = 1 + 0.5·(principalIntensity/100)` if the instrument's contradiction effects name the principal contradiction, else 1. Cooldowns block repeat use; cost is applied as `debt += costOut·output`.

Cabinet: compute utilities for all feasible instruments, sort desc, spend budget on the top `budget` distinct instruments; near-ties within 5 % of the next-highest utility are broken by `rng.nextFloat()` (one draw per tie, from the world RNG; `clock.rngState` advances and is included in `worldHash`). **Diversity rotation:** the last action slot each month is spent on the highest-utility feasible instrument **not executed by that nation in the previous 12 months** (top-utility if all were used); this is what makes all 15 instruments reachable (G5). Player nation (`world.player`): `options.playerActions` entries `{instrument, target?}` validated (feasible, cooldown, budget); if fewer than `budget` actions, fill with the conservative default = the same utility + rotation policy as AI nations (ideology bias applied twice), so an ignored player nation drifts like its regime rather than repeating one fiscal trio.

Outcome mapping: a `coercive` instrument that reduces an **antagonistic** contradiction's expression by ≥ 6 records `outcome{kind:'repression'}`; a `fiscal|legislative` instrument reducing intensity by ≥ 8 records `outcome{kind:'concession'}`; both 12-month per-contradiction cooldown. `stakes` = `'{kind}: {principalId} ({nation})'`; digest = `'digest: n situations'`. Cooldowns persist per nation in `nation.cooldowns = { [instrumentId]: lastTick }`.

## 6. Bulletins (§ `bulletins.js`)

Kinds and deadlines: `contradiction_tier` (tier rose, 2), `rank_shift` (principal changed, 6), `demand_petition` (loyalty < 30, 3), `material_shortfall` (debtRatio ≥ 2.5 or revenue < expense 3 consecutive months, streak in `nation.shortfallMonths`, 2), `outcome` (rupture/concession/repression, 1), `digest` (1), `deadline_lapsed` (none; terminal).

Bulletin: `{ id:'b:<nation>:<seq>', date:{year,month}, source:'nation'|'world', target:nationId, kind, contradictions[], interests[], stakes, deadline:1|2|3|6, dueAt:{year,month}, instruments[], severity }`.
`severity = maxTierRank(cited) + (any cited is principal ? 1 : 0) + maxOrganisation(cited)/100`, with `maxTierRank` over the cited contradictions (latent 1, trenchant 2, antagonistic 3) and `0` for none; `digest.severity = max` of its constituents.
Citations: every non-digest bulletin cites ≥ 1 existing contradiction or roster interest (material_shortfall cites its nation's principal contradiction). `instruments[]` = the §5 instruments whose effects name a cited contradiction.

Persistence: only the player nation's bulletins are stored — `records.bulletins` (pending, max 12, evict lowest `severity` then oldest id when full; principal-citing bulletins evicted last) and `records.history` (ring 120 months). All nations' outcomes go to `records.outcomes` (ring 240). Surfacings: at most 4 bulletins per month + at most 1 `digest` summarising the rest = **≤ 5 inserts/month**. Expiry is checked for the player's pending queue: when `clock ≥ dueAt`, the bulletin is removed, `deadline_lapsed` is emitted, and its principal contradiction gains +4 intensity.

## 7. Corrections (§ `profiles.js`)

Population rows (millions, applied after `profileAt`): `Kingdom of Hawaiʻi 0.15`, `Jamaica 0.35`, `Bahama Islands 0.03`, `Trinidad and Tobago 0.03`, `Martinique 0.20`, `Guadeloupe 0.20`, `Santo Domingo 0.15`, `Suriname 0.05`, `French Guiana 0.02`.

Coerced override: US 16, Haiti 5, Brazil 28 (unchanged) plus `Jamaica 60, Bahama Islands 55, Martinique 55, Suriname 60, Guadeloupe 50, Trinidad and Tobago 45, French Guiana 40, Santo Domingo 30, New Granada 3, Peru 4, New Spain 2, Río de la Plata 2`. Default for `archetype === 'plantation'` becomes 20 (was 0). Non-plantation nations keep 0. All values renormalised through `makeClasses`. The default is a guard only: all 15 plantation entities are covered by the override rows, so it fires for none at 1804 (G3 is identical with it set to 0).

## 8. State schema v4

```js
WorldState { version:4, engine:2, clock, nations, player:'United Kingdom',
  meta:{profileHash, provenanceCounts},
  records:{ bulletins:[], history:[], outcomes:[], instrumentCounts:{} } }

NationState += coercion, regime, ideology, rulingBloc:[interestId], shortfallMonths,
  cooldowns:{ [instrumentId]: lastTick }, recentActions:[tick·16 + instrumentIndex],  // ≤ 18 entries, 6-month saturation ring
  interests:{ [id]:{ power, access, legal, organisation, loyalty, demandFulfil } },
  contradictions:{ [id]:{ intensity, organisation } }
```

Derived, **not persisted** (helpers in `interests.js`/`contradictions.js`): `expression`, `tier`, `rank`, `stance`, `channel`, `vote`. Dropping them is what holds the save gate (the named-key form with all fields measured 857 KB @1804). `access` and `legal` are stored and mutated (initial values from the §3.2 regime tables); `power` is stored and recomputed each tick from the current shares.

Values 6 dp. `interests`/`contradictions` keys sorted; roster ⊆ catalog; contradiction interest-poles ⊆ roster; `Σpower > 0` iff roster non-empty; roster empty iff `unexplored` or `pop ≤ 0`; roster mutation only via `abolition_act` (§4).

`encodeV4` canonical JSON; `decodeV4` validates version/engine/ids/invariants; `migrateV3(v3)` → v4 with the roster re-derived from the **stored v3 values at the save date** (not recomputed from 1804; that changes 121/333 rosters and makes G1 unassertable), `demandFulfil`/`loyalty` initialised at target, contradictions at their targets, clock/UI fields preserved.

## 9. Tests and gates

| Gate                  | Measure                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1 schema             | 333 nations; roster/contradiction invariants; enums; 6 dp; roster consistent with the stored class shares/pop (migrated saves included); roster mutation only via `abolition_act`                                                                                                                                                                                                                                                                                                             |
| G2 determinism        | identical `worldHash` at 1/12/120 ticks (same seed); `rngState` advances with tie draws and survives save/load; save→load→tick identical                                                                                                                                                                                                                                                                                                                                                      |
| G3 histograms         | 1804 roster `{0:1,4:2,5:12,6:26,7:80,8:191,9:20,10:1}`; contradictions `{0:1,2:2,3:12,4:22,5:65,6:111,7:89,8:30,9:1}`; Antarctica 0/0                                                                                                                                                                                                                                                                                                                                                         |
| G4 power anchors      | Qing landed power 0.8435 > peasantry 0.4342; Qing votes 6.61× peasantry (gate ≥ 3×); Qing peasantry 15.98 % of national power (gate < 20 %); UK landed votes 0.1874 > labour 0.0953; Jamaica coerced power 0.0112 > 0                                                                                                                                                                                                                                                                         |
| G5 dynamics           | each of the 15 instruments moves ≥ 1 interest and ≥ 1 contradiction in a scripted scenario; suppression raises organisation while lowering expression; all 15 have `instrumentCounts[id] ≥ 1` after 2400 ticks under the §5 rotation rule (204 fiscal nations)                                                                                                                                                                                                                                |
| G6 contradictions     | ≥ 20 % of nations have ≥ 1 rank shift over 2400 ticks; ≥ 1 nation-month (any of the 333) carries ≥ 2 contradictions at intensity > 60 (overdetermination is a world property; when the player nation carries them, the bulletin bundles the cited contradictions); no outcome without a threshold crossing; both concession and repression outcomes occur in 2400 ticks; 12 % of instantiated contradictions start ≥ 70, antagonistic share 5–40 % of contradiction-months t=1..2400 (logged) |
| G7 cabinet            | budget respected; cooldowns respected; ≥ 8 distinct instruments chosen; top instrument < 40 % of the 204 fiscal nations' actions over 2400 ticks (fiscal denominator; global counts are the coverage source)                                                                                                                                                                                                                                                                                  |     |
| G8 bulletins          | ≤ 4 + ≤ 1 digest inserts/month; pending ≤ 12 with the eviction rule; history ≤ 120; non-digest bulletins cite an existing contradiction/interest; expiry emits `deadline_lapsed`                                                                                                                                                                                                                                                                                                              |
| G9 persistence        | v4 round-trip exact; v3 migration deterministic; size < 800 KB @1804 and < 800 KB @2004 with full rings and a compact numeric saturation ring (derived-field drop from the measured 857 KB/934 KB: estimate ≈ 570 KB @1804, ≈ 680 KB @2004)                                                                                                                                                                                                                                                   |
| G10 performance       | 100 ticks < 3 s; steady-state p95 over 2400 ticks < 15 ms; cold-process warm p95 (5 warm-ups) < 30 ms (ADR player-month target; measured 19.7–28.4 ms); per-tick max (30–43 ms) and first-tick JIT (50–58 ms) logged, not gated. Supersedes spec 013's p95 < 5 ms; 013's fiscal-chatter gate is measured on `tickMaterial`                                                                                                                                                                    |
| G11 no date scripting | calendar comparisons allowed only in `tick.js` month rollover and `bulletins.js` deadline expiry; a grep for year/month comparisons must hit only those two files; a grep for event tables (`EVENTS`, `SCRIPTED`) and for 18xx year literals must hit only the start-year literal `1804`                                                                                                                                                                                                      |
| G12 regression        | 17/17 Playwright; `check` + `format:check`                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

## 10. Dispatch

Two sequential workers. A: `politics.js`, `interests.js`, `contradictions.js`, `profiles.js` corrections, `state.js` v4, `save.js` v4 + migration, tests (interests, contradictions, save-v4). B: `instruments.js`, `cabinet.js`, `bulletins.js`, `tick.js`, `index.js`, tests (cabinet, bulletins, dynamics). Max 2 fix rounds. Fast loop: `npm run test:engine` + `npm run check` + `npm run format:check`; phase close once (`npm run verify` + `npm run qa:grid`).

## 11. Known stage-2 abstraction

Full-tick debt pins at the 3× ceiling for most fiscal nations (the affordability floor keeps cabinets spending; there is no tax base or trade yet). The 013 formula gates (ceiling share ≤ 50 %, chatter ≤ 1 %) are therefore measured on `tickMaterial`; `debt ≤ 3 × annualRevenue` remains a hard gate on the full tick. Logged in HANDOFF residuals for 015 (world coupling) to resolve.

## 12. Open items

None — every value is pinned. Spec-attack must verify the pinned tables numerically (power ordinals, histogram gates, feasibility bounds, save size) before dispatch.
