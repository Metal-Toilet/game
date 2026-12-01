# Spec 015 — Security coupling: relations, diplomacy, alliances, war

Status: **CLEAN (2026-11-28)** · Author: orchestration session 2026-11-28 · Evidence: `wiki/evidence/015-spike-REPORT.md`, `wiki/evidence/015-phase-close-REPORT.md`
Related: ADR-005 (framework), ADR-006 §2/§4/§6/§7 (world state, cabinets, instruments, trade), spec 013 (engine core), spec 014 (interests/cabinets, CLEAN), spec 011 (grid ownership).
Scope: ADR-006 stage 3, **security half only**. Relations, recognition, navy, diplomacy actions and budget, alliances/cascades, casus belli, theatres/fronts, war resolution, non-territorial peace terms, world bulletins/log, save v5.
**Out of scope:** trade and blockade, idea/technology diffusion (016); territorial transfer, secession, merge (017); player actions, UI (018); regime transitions; any ownership change.

## 0. Confirmed decisions

| Decision     | Choice                                                                              |
| ------------ | ----------------------------------------------------------------------------------- |
| Player       | Passive: the player nation uses the same AI policy (no player actions in 015)       |
| War          | Theatres/fronts with abstract `control`; no cell ownership changes                  |
| Belligerents | All nations with `pop > 0` and kind ≠ unexplored (332 at 1804; Antarctica excluded) |
| Save         | v5 + `migrateV4`; gate < 1.5 MB @2004                                               |
| Diplomacy    | Separate `diploBudget` (1–2), target-first scoring, own cooldowns                   |
| Theatres     | Derived from a new build-time adjacency artifact (no authoring)                     |
| Navy         | New `navy` index per nation (0–100)                                                 |
| 1804 start   | UK–France at war; France–Spain and UK–Portugal allied; all else peace               |

## 1. Architecture

New: `src/engine/relations.js`, `diplomacy.js`, `war.js`, `world.js`.
Changed: `src/engine/state.js` (v5 schema, navy/recognition init), `save.js` (`encodeV5`/`decodeV5`/`migrateV4`), `instruments.js` (relations hook only), `bulletins.js` (world kinds), `tick.js` (step 6), `index.js`, `scripts/build-grid.cjs` (+ adjacency/ownerMeta artifact), `package.json`.
New tests: `tests/engine/{relations,diplomacy,war,world,save-v5}.test.js`.

Tick order (ADR-006 §3): material → interests → contradictions → cabinets → outcomes → **world** → records.
`world(world)` order: relation drift → diplomacy actions → alliance cascades → war resolution → peace terms → world records.

No DOM imports; no Node builtins in `src/engine/`; deterministic iteration over sorted ids.

## 2. Build artifact (adjacency + owner meta)

`scripts/build-grid.cjs` already rasterises the 1500×760 owner-id PNG. It additionally emits and caches (same cache key as the grid):

```js
GRID_META = {
  owners: { [polityId]: { centroid:[x, y], areaPx, coastalPx, region } },
  adjacency: [ [a, b, sharedBorderPx], ... ],   // a < b lexicographic; sharedBorderPx >= 8
};
```

- `centroid` = mean pixel of the polity's owner pixels (1 dp).
- `coastalPx` = owner pixels adjacent (4-neighbour) to transparent sea.
- `adjacency` counts 4-neighbour pixel pairs with different owner ids; entries below 8 px dropped. Symmetric, no self-pairs, no duplicates.
- Emitted size target ≤ 60 KB; build time increase ≤ 1 s.
- `world-data.js` gains the `gridMeta` field; geometry, owner PNG and political PNG bytes unchanged (spec 011 gates hold).

## 3. State schema v5

```js
WorldState {
  version: 5, engine: 3, clock, nations, player,
  meta: { profileHash, provenanceCounts, gridMetaHash },
  relations: [ [pairIndex, stance, trust, flags], ... ],   // sorted by pairIndex
  wars: [ War, ... ],                                      // sorted by id
  records: { bulletins, history, outcomes, worldLog, instrumentCounts }
}

NationState += navy, recognition, warStatus, clientOf, diploCd: { [action]: lastTick }
```

- `pairIndex = min(i,j)·333 + max(i,j)`, `i,j` = index in sorted `universeIds()`.
- Sparse: a pair is stored iff `flags !== 0 || abs(stance) >= 10`. Absent pairs read `{stance:0, trust:35, flags:0}` (trust 35 equals `trust0` at stance 0). Event deltas on non-stored pairs are dropped; their stance is re-derived from structure each tick (sparse approximation). Threshold 10 measured: 1,088 stored pairs at t=0, v5 ≈ 0.72 MB @2004.
- `flags` bits: `alliance=1, nonAggression=2, tradeAgreement=4, claimA=8, claimB=16, client=32, atWar=64`.
- `stance ∈ [−100,100]`, `trust ∈ [0,100]`, 6 dp.
- `recognition ∈ {recognized, limited, contested, none}`.
- `warStatus ∈ {peace, war, armistice}`; `clientOf = null | nationId`.
- `navy ∈ [0,100]`, 6 dp.

Invariants (`assertInvariants`): relations sorted, unique, symmetric by construction, flags valid, no self-pair; every `atWar` pair belongs to exactly one war; every war has ≥ 2 belligerents, a casus-belli chain and no duplicate nation across sides; every belligerent `canFight`; alliance edges ≤ 4 per nation and no self-alliance; `clientOf` chains depth ≤ 1 with no cycles; all values in bounds; existing 013/014 invariants retained.

## 4. Relations

### 4.1 Domains, initial stance and trust

`domain(n)` is normalised at build time from the free-text `controller`: strip a trailing parenthetical, map aliases (`Britain`, `Great Britain`, `England` → `United Kingdom`), treat `—`/empty as self, and fall back to self if the result is not a polity id. The emitted `GRID_META.owners[id].domain` is validated: every non-self domain resolves to a polity and no domain contains its own metropole. `homeRegion(n) = n.region`; `domainHome(d)` = region of the polity named `d`.

Measured after normalisation: 120 domain roots (UK 23 members, France 23, Ottoman 10, Siam 9, Spain 8); 3 pairs ≤ −40 (UK–France −42, France–Habsburg, Russia–Ottoman); 614 ≤ −20; 1,088 stored at |stance| ≥ 10.

**Re-measured 2026-11-28 with the ideology term applied to the 013 regimes:** UK–France −42.2, France–Habsburg −62.2, Russia–Ottoman −30.05, France–Spain −49.4, UK–Portugal −22.6; 13 pairs ≤ −40, 1,651 ≤ −20, 22,930 stored. The spike numbers above predate the live ideology/regime inputs; G6's gated inequalities are unchanged. See `wiki/evidence/015-phase-close-REPORT.md` §Amendments.

`domainArea[d][r]` = total owner pixels of all polities whose domain is `d`, per region (from `GRID_META`).

```js
structural(a, b) = clamp(
  −10 · borderAdjacency      // 1 if the pair is in GRID_META.adjacency
  −20 · colonialOverlap      // 1 if domains differ and both domainArea[d][R] >= 200
                             //   for some R != domainHome(dA) and R != domainHome(dB)
  −15 · ideologyDistance     // IDEOLOGY_INDEX distance / 3 (absolutism 0, theocratic 1,
                             //   customary 2, mercantilism 3, constitutionalism 4)
  −10 · worldPositionGap     // |devA − devB| / 50
  −15 · greatPowerRivalry    // 1 if both dev >= 45 and capacity >= 50
  −30 · seededRivalry        // 1 if the pair is in RIVALRIES
  +15 · tradeComplementarity // |devA − devB| / 100, zero when regions match
  +5  · sameRegion           // 1 if regionA === regionB
, −100, 100);
trust0 = clamp(35 + 0.4 · stance, 15, 70);
```

`RIVALRIES = [['United Kingdom','France'], ['Russian Empire','Ottoman Empire'], ['France','Habsburg Monarchy'], ['Spain','Portugal']]`. These are **structural inputs** (persistent 1804 rivalries), not calendar conditions; no year/month test reads them.

### 4.2 Drift

Each tick, for every stored or active pair:

```js
target = structural(a,b);
trustT = 0.5·stance + 35;
if (flags & alliance) { target = max(target, 31); trustT = max(trustT, 55); }
if (flags & client)   { target = max(target, 10); trustT = max(trustT, 45); }
stance += (target − stance)/36;
trust  += (trustT − trust)/36;
```

Event deltas apply immediately and decay through the same pull. War pins `stance = min(stance, −30)` until peace; peace sets `stance = min(stance, −10)`.

### 4.3 Storage and defaults

A pair is stored iff `flags !== 0 || |stance| >= 5`. Absent pairs read `{stance:0, trust:35, flags:0}` (trust 35 matches `trust0` at stance 0, so absence is not observable in acceptance).

### 4.4 Initial flags and claims

- **Claims:** every `contested` or `partitioned` polity claims against the adjacent owner with the largest `sharedBorderPx` (lowest id on a tie); no adjacency, no claim. `claimA` when the claimant has the lower index, else `claimB`.
- **Alliances/NA:** only the seeded 1804 configuration (§10).
- **Seeded 1804:** UK–France at war (`casusBelli: rivalry + trade_dispute`, from UK, target France; stance −60, trust 10, `atWar`); France–Spain alliance (stance 40, trust 55); UK–Portugal alliance (stance 45, trust 60). All other pairs follow §4.1.

## 5. Recognition, navy and belligerency

Recognition by kind: `sovereign → recognized`; `client, vassal, tributary, partitioned, colony, company → limited`; `contested → contested`; `de-facto, customary, unexplored → none`.

Navy:

```js
coastalShare = coastalPx / max(areaPx, 1);            // 0 for landlocked
coastalScore = coastalPx / (coastalPx + 400);         // saturating coastline
bonus = { 'United Kingdom': 25, Netherlands: 18, Portugal: 12, France: 15, Spain: 12,
          'United States': 5 }[name] ?? 0;
navyTarget = (kind === 'unexplored' || coastalShare === 0) ? 0
           : clamp(50·coastalScore + 40·(capacity/100) + bonus, 0, 100);
navy0 = round6(navyTarget);
navy += (navyTarget − navy)/120 per tick;             // 120-month harbour/rebuild lag
```

Measured: UK 67.4 (rank 1), Russia 54.4, Denmark–Norway 52.4, France 51.4, US 49.1, Qing 47.1; 5 landlocked polities at 0; Antarctica 0 at every tick.

**Belligerency:** `canFight(n) = pop > 0 && kind !== 'unexplored'` (332 nations at 1804). Unrecognised nations may fight but cannot join formal alliances.

## 6. Diplomacy (separate budget)

`diploBudget = 1 + (capacity ≥ 60 ? 1 : 0)`; `diploCd` per action; the domestic cabinet budget is untouched.

### 6.1 Action table

| action             | cost             | cd  | preconditions                                                                                                                   | effects                                                                                                                                  |
| ------------------ | ---------------- | --- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `declare_war`      | leg −4           | 24  | both `canFight`; not already at war; not allied; `Σ casus-belli weight ≥ 0.4`; and (`stance ≤ −20` or claim or `seededRivalry`) | creates `War` (§8); stance −30; trust −20; breaks nonAggression/trade; calls up the defender's allies (§8.4); dependents join both sides |
| `propose_alliance` | leg −1           | 12  | both recognition ≥ limited; `stance ≥ 0`; `trust ≥ 35`; alliance count < 4; ≥ 1 common hostile (stance ≤ −20 from both)         | on accept: `alliance` flag, trust +10; on refuse: trust −5, cooldown only                                                                |
| `sue_for_peace`    | leg −2           | 6   | in an active war                                                                                                                | on accept: armistice (§8.5)                                                                                                              |
| `impose_sanction`  | 0.01·output debt | 6   | stance ≤ −10; not allied                                                                                                        | stance −10; trust −5; `tradeAgreement` cleared; 016 reads the hook                                                                       |
| `concede_claim`    | leg −3           | 12  | a claim flag on the pair                                                                                                        | claim cleared; stance +10; trust +5                                                                                                      |

There is no separate strength precondition for war: cabinets may attack stronger opponents (1805-style), and `ACTION_VALUE` already penalises unfavourable ratios.

### 6.2 Scoring and target selection

```js
blocPreference = Σᵢ voteᵢ · align(i, action, target)
strategicValue = ACTION_VALUE[action](actor, target)
sharedEnemy(a,b) = min(1, commonHostiles/6)   // c with stance(a,c) ≤ −20 and stance(b,c) ≤ −20
u_d = 0.55·blocPreference + 0.30·strategicValue + 0.15·ideologyBias['diplomacy'] − costNormalised
```

New demand tokens: `security` (landed, officials), `prestige` (military, officials), `peace` (peasantry, labour, capital, artisans, coerced), `trade_access` (capital, planters), with 1.0 primary / 0.5 secondary.

Target selection: rank all nations by `strategicValue`, evaluate the top 5 feasible targets, take the highest `u_d`; near-ties within 5 % seeded from the world RNG (one draw per tie). A second slot repeats the procedure excluding the chosen pair. One declaration per nation per 24 months.

### 6.3 `ACTION_VALUE` (pinned)

| action           | formula                                                                    |
| ---------------- | -------------------------------------------------------------------------- |
| declare_war      | `0.6·(1 − strengthRatio(attacker,target)) + 0.3·claim + 0.1·(−stance/100)` |
| propose_alliance | `0.5·sharedEnemy + 0.3·(1 − abs(stance − 30)/100) + 0.2·trust/100`         |
| sue_for_peace    | `0.6·(1 − score/100) + 0.4·exhaustion/100`                                 |
| impose_sanction  | `0.5·(−stance/100) + 0.5·(1 − strengthRatio(actor,target))`                |
| concede_claim    | `0.6·exhaustion/100 + 0.4·(1 − strengthRatio(actor,target))`               |

`strengthRatio(x,y) = strength(x)/(strength(x)+strength(y))`, `strength` per §8.3.

### 6.4 Tokens per interest (new rows only)

| interest     | primary           | secondary        |
| ------------ | ----------------- | ---------------- |
| landed       | property_security | security         |
| military     | budget_share      | prestige         |
| peasantry    | land_access       | peace            |
| labour       | wages             | peace            |
| capital      | legal_security    | trade_access     |
| planters     | labour_retention  | trade_access     |
| officials    | offices           | security         |
| clergy       | establishment     | moral_regulation |
| artisans     | tariff_protection | peace            |
| pastoralists | grazing_access    | security         |
| coerced      | abolition         | peace            |

### 6.5 Acceptance (target side)

- Alliance: `a = 0.3·(stance/100) + 0.4·(trust/100) + 0.3·sharedEnemy`; accept iff `a > 0.35`.
- Peace: `p = 0.4·(exhaustion/100) + 0.3·(1 − score/100) + 0.2·(trust/100) + 0.1·(−stance/100)`; accept iff `p > 0.45`.
- Sanction and concession are unilateral.

## 7. Casus belli

| kind             | condition                                                                | weight |
| ---------------- | ------------------------------------------------------------------------ | ------ |
| claim            | claim flag on the pair                                                   | 1.0    |
| treaty_violation | defender when attacked by a treaty partner                               | 1.0    |
| alliance_callup  | defender called in by an ally under attack                               | 1.0    |
| rivalry          | pair is in `RIVALRIES`                                                   | 0.9    |
| colonial_rivalry | domains differ and both domains own ≥ 200 px in the same non-home region | 0.7    |
| trade_dispute    | tradeAgreement cleared by sanction, or stance ≤ −40 and both dev ≥ 40    | 0.5    |
| border_incident  | adjacent pair, stance ≤ −30                                              | 0.4    |
| regime_hostility | ideology distance ≥ 2 and stance ≤ −40                                   | 0.3    |

A declaration requires `Σ weights ≥ 0.4` **and** (`stance ≤ −20` or claim or `seededRivalry`), and stores `casusBelli: [{kind, from, target}]` with every available kind. The defender gains `treaty_violation` if the attacker held a treaty with it.

## 8. War

### 8.1 State

```js
War {
  id: 'war:<n>',
  sides: { A: [nationId], B: [nationId] },      // includes dependents (§8.2)
  casusBelli: [{ kind, from, target }],
  aims: [token],
  started: { year, month }, months: 0,
  score: 0,
  theatres: [{ id, kind:'metropolitan'|'colonial'|'naval', home, region,
               control: 0, weight, distance, committedA, committedB }],
  exhaustion: { [nationId]: 0 }
}
```

### 8.2 Sides and theatre derivation

At declaration, each side = its belligerent plus every dependent that `canFight` and is not already at war **with the other side**: `clientOf` takes precedence over `domain`; a polity whose domain/client points to both sides joins neither; a polity already on the other side is excluded.

- **metropolitan** (`home: true`, weight 2.0): all adjacency pairs `(a∈A, b∈B)` where both polities are in `homeRegion(A)` or `homeRegion(B)`; generic strength. **Fallback:** if none, the home theatre is `naval` (`kind:'naval', home:true`, weight 1.5, naval strength) — UK–France at t=0.
- **colonial** (weight `1.0 · areaShare`, `areaShare` = side domain area in the region / total side area, clamped 0.2–1): for each region R ≠ `domainHome` of either side where both sides' domains own ≥ 200 px, take the two largest by combined area. **Fallback:** if no shared non-home region exists (UK–France at t=0), create one naval expedition theatre in the largest non-home region of either side (the other contests with naval strength). A seeded war starts with `theatres: []`; theatres are derived at its first resolution.
- **naval expedition** (weight 0.5, home region excluded): for each non-home region where both sides own polities but no adjacency pair exists, if either side `navy > 20`; take the largest. The same region is never both a colonial and an expedition theatre.
- Cap 3 theatres: home, then colonial by weight, then naval expedition.
- `distance` = centroid distance in raster pixels between the largest polities of each side in the region.

### 8.3 Monthly resolution

```js
strength(x)  = coercion · capacity/100 · (1 − unrest/200) · sqrt(legitimacy/100)
navySide(x)  = max navy over the side's members;   // flagship projection
navalMult(x) = theatre.kind === 'naval' ? 0.5 + 0.5·navySide(x)/100 : 1;
value(t)     = weight(t) · exp(−distance(t)/400);
commit(x,t)  = strength(x) · value(t) / Σ value;  cap at 0.6·strength, redistribute;
localRatio   = committedA·navalMult(A) / (committedA·navalMult(A) + committedB·navalMult(B));
control(t)   = clamp(control(t) + 12·(localRatio − 0.5) + rng(−3, 3), −100, 100);
home         = theatre with home === true;
score        = clamp(Σ weight·control / Σ weight + (|home.control| ≥ 60 ? sign(home.control)·10 : 0), −100, 100);
warRatio     = Σ strength(side) / (Σ strength(A) + Σ strength(B));
exhaustion(x)= clamp(exhaustion(x) + 0.5 + debtRatio(x)/4 + unrest(x)/200
                     + 1.5·(1 − warRatio) + 0.3·overseasShare(x), 0, 100);
```

`overseasShare(x)` = committed share of x in colonial + naval theatres. One `rng.nextFloat()` per theatre per month from the world RNG. Guards: if `Σ strength` is 0 on a side, `localRatio = 0.5`; if a theatre has no committed force, skip its control update.

### 8.4 Alliance call-up (at declaration)

Only the **defender's** allies are called. For each ally with an alliance flag and `canFight`, that is not allied to a belligerent on the other side: `callup = trust + 0.3·sharedEnemy·100 − 0.4·exhaustion − 0.5·unrest`; joins iff `callup > 35`. One hop only; the block of the alliance cap (4 per nation) is the only size limit. Refusal: trust −15; `trust < 25` breaks the alliance. Joiners carry `casusBelli: alliance_callup`.

### 8.5 Termination and peace terms

Armistice when `|score| ≥ 60`, either side `exhaustion ≥ 70`, or `months ≥ 24`; winner = score sign (draw if `|score| < 10`). Terms by `|score|`: `≥ 60` → 2; `30–60` → 1; else 0 (white peace + `nonAggression` 24 months).

| term                 | effect                                                                                                                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| tribute              | loser `debt += 0.5·output`; winner `debt = max(0, debt − 0.5·loserOutput)`                                                                                                           |
| indemnity            | loser debt → 3× annual revenue ceiling; winner legitimacy +5                                                                                                                         |
| recognition          | loser recognition drops one tier; winner rises one (cap recognized)                                                                                                                  |
| client               | loser `clientOf = winner`, recognition → `limited`; legal only if the loser is sovereign (`clientOf === null`) and the winner is not a client of anyone (depth exactly 1, no chains) |
| trade_concession     | `tradeAgreement` flag set                                                                                                                                                            |
| alliance_dissolution | loser's alliance with a third party breaks (trust −20)                                                                                                                               |

All terms also apply: loser legitimacy −5, winner +5; loser `demandFulfil[peace] +0.1`; ±5 intensity on `fiscal-consent` and `world-subordination`. No territorial term exists; a term list containing one throws.

After peace: `atWar` cleared, `warStatus` peace/armistice, `stance = min(stance, −10)`, trust +10 between signatories.

## 9. Alliances

- Cap 4 alliances per nation; alliance flag symmetric; duplicate edges impossible (pair key).
- Formal alliances require both recognition ≥ limited (§5).
- Alliance proposal acceptance per §6.5; a refused proposal sets the cooldown only.
- Call-up as §8.4; breaking an alliance removes the flag and sets stance −10, trust −20.

## 10. 1804 starting configuration

| pair         | state                                                                      |
| ------------ | -------------------------------------------------------------------------- |
| UK–France    | at war, `rivalry + trade_dispute` (from UK), stance −60, trust 10, `atWar` |
| France–Spain | alliance, stance 40, trust 55                                              |
| UK–Portugal  | alliance, stance 45, trust 60                                              |
| all others   | §4.1 structural stance, trust 35, no flags                                 |

This is start-state data, not a script: no later year/month selects any war, alliance or idea (G11).

## 11. Bulletins and world log

Kinds (`source:'world'`): `declaration`, `callup`, `battle`, `peace`, `sanction`, `alliance`.
Severity: declaration 3, callup 2, battle `2 + |controlChange|/100`, peace 3, sanction 1, alliance 2. Per-month surfacing, pending cap and eviction rules inherit spec 014 §6.
`records.worldLog` (ring 120): `{ tick, kind, actor, target, warId, casusBelli[], theatres[], terms[] }` — the divergence journal.

## 12. Save v5

`encodeV5`/`decodeV5` canonical JSON, 6 dp, sorted keys; `migrateV4(v4)`:

- navy from §5 priors; recognition from kind; `warStatus` from the seeded configuration; `clientOf = null`;
- relations from §4.1 plus the §10 seeds; the UK–France war constructed as §8.1 with a home naval theatre; `records.worldLog` starts with its declaration entry (not cleared);
- `records.worldLog = []`; clock/player/profileHash preserved.
  Migration is deterministic (two runs byte-identical). Gate: v5 < 1.5 MB @2004 with full rings.

## 13. Tests and gates

| Gate                  | Measure                                                                                                                                                                                                                                                                               |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1 schema             | 333 nations; relations sorted/unique/symmetric; flags valid; one war per `atWar` pair; every war has ≥ 2 belligerents and a casus-belli chain; alliance cap 4; bounds; 6 dp                                                                                                           |
| G2 determinism        | identical `worldHash` at 1/12/120 ticks (same seed); save→load→tick identical; v4→v5 migration deterministic                                                                                                                                                                          |
| G3 diplomacy          | over 2400 ticks: ≥ 20 wars, ≥ 5 alliances, ≥ 3 call-up cascades; zero declarations with `Σ casus-belli weight < 0.4`; zero declarations violating the §6.1 stance/claim clause; zero date-keyed events                                                                                |
| G4 war                | every war terminates ≤ 24 months; terms applied once; `score`/`exhaustion` bounds; no NaN; loser/winner legitimacy and contradiction deltas applied                                                                                                                                   |
| G5 non-territorial    | owner PNG sha256 and political PNG sha256 unchanged after 2400 ticks; save has no `territories` key; no term can alter ownership                                                                                                                                                      |
| G6 calibration        | stance anchors: UK–France ≤ −40 at t=0 and after 36 months; France–Spain ≥ 31; UK–Portugal ≥ 31; Russia–Ottoman ≤ −20; navy anchors: United Kingdom highest, France top 10, landlocked 0, unexplored 0 at t=0 and t=2400; war share 2–30 % of nation-months (logged only, not a gate) |
| G7 log                | every non-seeded war's `worldLog` chain has casus belli → declaration → call-up (if any) → ≥ 1 battle → peace; the seeded UK–France war has its seed entry; bulletins cite live ids                                                                                                   |
| G8 performance        | 100 ticks < 4 s; p95 tick < 40 ms; only active pairs iterated                                                                                                                                                                                                                         |
| G9 persistence        | v5 round-trip exact; size < 1.5 MB @1804 and @2004; migration deterministic                                                                                                                                                                                                           |
| G10 regression        | 159 engine tests (120 + relations/save-v5/war/diplomacy/world) + 17 Playwright; `check` + `format:check`                                                                                                                                                                              |
| G11 no date scripting | calendar comparisons only in `tick.js` rollover, `bulletins.js` expiry, `war.js` `months` counter; `EVENTS`/`SCRIPTED` 0 hits; 18xx literals only `1804`                                                                                                                              |

## 14. Pre-dispatch spike (validation, not deferral)

Every value above is pinned. A throwaway spike under `/tmp/opencode/` validates before dispatch:

Spike run 2026-11-28 (read-only, shipped raster; `wiki/evidence/015-spike-REPORT.md`): 195/204 owners with pixels; 121 adjacency pairs; artifact 6,026 B; UK–France 0 land adjacency; alliance preconditions were unreachable and are corrected; navy v1 inverted the ranking and is replaced by the saturating coastline score. Remaining validation (2400-tick counts, war termination, save size) runs with the 015 code before phase close.

A failing spike amends this spec; a passing spike is archived as `wiki/evidence/015-spike-REPORT.md`.

## 15. Dispatch

Three sequential workers:

- **A:** `scripts/build-grid.cjs` adjacency/ownerMeta/domain artifact, `relations.js`, `state.js` v5 (navy/recognition/warStatus/clientOf/diploCd + seeded war/relations), `save.js` v5 + `migrateV4`, `relations.test.js`, `save-v5.test.js`.
- **B:** `war.js` (lazy theatre derivation, fronts, terms, seeded war resolution), `war.test.js`.
- **C:** `diplomacy.js` (budget/scoring/acceptance/call-up), `world.js` step 6, `tick.js`, `bulletins.js` world kinds, `index.js`, `diplomacy.test.js`, `world.test.js`.

Spec-attack is mandatory (algorithms, data model, build artifact) before dispatch. Phase close once: `npm run test:engine` + `npm run verify` + `npm run qa:grid`, then archive `015-phase-close-REPORT.md`.
