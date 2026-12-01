# Spec 016 — Trade coupling: commodities, gravity routes, prices, tariffs, blockade

Status: **CLEAN** (phase close 2026-11-28) · Author: orchestration session 2026-11-28 · Evidence: `wiki/evidence/016-spike-REPORT.md`, `wiki/evidence/016-spec-attack-REPORT.md`, `wiki/evidence/016-phase-close-REPORT.md`
Related: ADR-005 (framework), ADR-006 §2/§3/§6/§8 (world state, tick, instruments, harness), spec 013 (engine core, CLEAN), spec 014 (interests/cabinets, CLEAN), spec 015 (relations/diplomacy/war, CLEAN), spec 011 (grid ownership).
Scope: ADR-006 stage 3, **trade half only**. Production by commodity, gravity trade routes, prices and per-nation scarcity, tariffs as instruments and revenue, blockade, peacetime sanctions, abolition of the captive trade, save v6. Headless `src/engine/` only.
**Out of scope:** idea and technology diffusion (017); player actions, UI wiring, save/load UI (018); territorial transfer, secession, merge; regime transitions; any ownership change; any DOM or Node builtin in `src/engine/`.

## 0. Confirmed decisions

All values were pinned by the user on 2026-11-28. Values changed after measurement or by the spec attack are marked **AMENDED** with the reason; they are part of the pinned set.

| Decision      | Choice                                                                                                                      |
| ------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Player        | Passive: the player nation uses the same AI policy (no player actions in 016)                                               |
| Spec split    | 016 = trade/blockade only; 017 = ideas/technology                                                                           |
| 015 residual  | White-peace non-aggression expiry absorbed as `world.nonAggression` (§9.2)                                                  |
| Goods         | 10 commodities, per-commodity flows and per-commodity tariffs                                                               |
| Nodes         | All nations with `pop > 0` and `kind !== 'unexplored'` (332 at 1804)                                                        |
| Partners      | `PARTNER_K = 6` union of per-nation top-6; **1,965 pairs** at t=0                                                           |
| Refresh       | **AMENDED (attack #9):** annual, `ROUTE_REFRESH_MONTHS = 12` (ranking ≈109 ms)                                              |
| Flow          | Output gravity × complementarity × policy; self-calibrating ν at **0.10** of world output                                   |
| Prices        | Global index per commodity + per-nation import-cover scarcity multiplier                                                    |
| Tariffs       | 10 rates per nation; 10 raise/cut instrument pairs (instrument count 15 → 35)                                               |
| Blockade      | Navy-ratio strength during war; `impose_sanction` sets `tradeSanction` (bit 128)                                            |
| 1804 seed     | Gravity routes + `tradeAgreement` on the two seeded alliances + UK–France blockade                                          |
| Captives      | Tradeable; abolition through `abolition_act` in 016, ideas in 017 (§7)                                                      |
| Gates         | Save < 2 MB @2004; **AMENDED (attack #9, phase close):** 100 ticks < 8 s, p95 < 70 ms (non-refresh), refresh month < 250 ms |
| Concentration | **AMENDED (attack #3):** top commodity ≤ 60 % of trade value                                                                |
| Floor         | **AMENDED (attack #2/#4):** `1e-4 × max(nation output)`, each nation keeps its largest route                                |
| Records       | Player bulletins `trade_shock`, `blockade`; blockade entries in `records.worldLog`                                          |
| Interfaces    | 016 pre-pins the carriers 017 will consume (§8)                                                                             |
| Constants     | 37-row approval table, amended at rows 7, 19, 24 and by the attack findings below                                           |

## 1. Architecture

New: `src/engine/trade.js` (commodity output, routes, gravity, export cap), `prices.js` (price index, scarcity, trade revenue), `blockade.js` (per-war strengths and effects).
Changed: `src/engine/state.js` (v6 schema, tariffs/abolition init, invariants), `save.js` (`encodeV6`/`decodeV6`/`migrateV5` + a v5-only legacy validation path, all three re-exported from the barrel), `tick.js` (blockade snapshot, flows at the top of the tick, trade hooks), `world.js` (trade step before war resolution), `war.js` (non-aggression expiry on peace, sanction clearing, `blockade_end` log), `instruments.js` (20 tariff instruments, abolition hook, 6-bit `recentActions` packing), `relations.js` (`FLAGS.tradeSanction`, mask 255, expiry check), `diplomacy.js` (sanction sets the bit; alliance acceptance clears it), `bulletins.js` (two kinds), `index.js` (exports), `package.json` (check list).
Updated tests: `tests/engine/{state,cabinet,tick,world,dynamics,instruments,perf,save-v5}.test.js` (v6 codec, 35 instruments, amended perf envelope, v5 mask stays 127).
New tests: `tests/engine/{trade,prices,tariffs,blockade,save-v6}.test.js`.

Tick order (ADR-006 §3): material → interests → contradictions → cabinets → outcomes → **world** → records.
Flows are computed **once at the top of `tickMonth`**, after the blockade snapshot and before step 1, from the persisted partner set and current tariffs/blockades/sanctions (attack #12/#13). The material step uses them for `tradeRevenue`; `worldStep` then does relation drift → diplomacy → **trade (prices, scarcity, records)** → war resolution → peace terms → records. This keeps revenue same-tick, avoids a one-tick lag, and makes save→load→tick identical without persisting flows.

Blockade strengths are computed **once at the top of `tickMonth`, before step 1**, from the war list as it stands at that moment, and reused by the material step (§6.2 revenue) and the trade step. A war declared during this tick's diplomacy step blockades from the next tick onward. The same snapshot feeds both steps.

Determinism: sorted ids everywhere; one RNG stream (`clock.rngState`) with **no new draws in 016**; all trade arithmetic is deterministic and 6 dp (`round6`).

## 2. Commodities and production

`COMMODITY_IDS` (canonical order, index 0–9): `grain, timber, textiles, metals, sugar, spices, furs, tea, ivory, captives`.

Production uses `archetype` and `region`, both already on `NationState` (12 regions: europe, mena, north-america, latin-america, arctic, east-asia, south-asia, southeast-asia, central-asia, oceania, africa, antarctica).

### 2.1 Production matrix (each row sums to 1.000000)

| archetype  | grain | timber | textiles | metals | sugar | spices | furs | tea  | ivory | captives |
| ---------- | ----- | ------ | -------- | ------ | ----- | ------ | ---- | ---- | ----- | -------- |
| agrarian   | 0.50  | 0.16   | 0.10     | 0.04   | 0.06  | 0.02   | 0.02 | 0.04 | 0.02  | 0.04     |
| industrial | 0.20  | 0.12   | 0.32     | 0.24   | 0.04  | 0.02   | 0.02 | 0.02 | 0.02  | 0.00     |
| plantation | 0.05  | 0.05   | 0.02     | 0.00   | 0.45  | 0.08   | 0.00 | 0.10 | 0.00  | 0.25     |
| pastoral   | 0.10  | 0.05   | 0.10     | 0.03   | 0.02  | 0.02   | 0.35 | 0.02 | 0.28  | 0.03     |
| mercantile | 0.15  | 0.10   | 0.25     | 0.15   | 0.10  | 0.10   | 0.03 | 0.08 | 0.02  | 0.02     |

Measured archetype counts (333 entities): agrarian 260, pastoral 29, plantation 15, mercantile 9, industrial 20. The `agrarian` row is the fallback (no other archetype occurs; harmless).

### 2.2 Region affinity

| commodity | affinity regions                                   |
| --------- | -------------------------------------------------- |
| grain     | europe, north-america, south-asia, east-asia, mena |
| timber    | europe, north-america, arctic, central-asia        |
| textiles  | europe, south-asia, east-asia                      |
| metals    | europe, latin-america, africa                      |
| sugar     | latin-america, africa, oceania, southeast-asia     |
| spices    | southeast-asia, south-asia, africa                 |
| furs      | arctic, north-america, central-asia                |
| tea       | east-asia, south-asia, southeast-asia              |
| ivory     | africa, south-asia                                 |
| captives  | africa, latin-america                              |

### 2.3 Output

```js
outC(n, c) = n.output · PRODUCTION[archetype(n)][c] · (AFFINITY[c].includes(n.region) ? 1.5 : 1.0);
```

No post-normalisation. Measured total multiplier over the 332 nodes: **1.030–1.440, mean 1.186** (AMENDED, attack #18). Unexplored nations hold `outC = 0`.

### 2.4 Export cap

```js
total(n,c) = Σ partners flow(n, partner, c);
edgeScale(n,c) = total > 0 ? min(1, EXPORT_SHARE_CAP · outC(n,c) / total) : 1;
flow(n,partner,c) *= min(edgeScale(n,c), edgeScale(partner,c));   // AMENDED, attack #10
```

`EXPORT_SHARE_CAP = 0.60`. The per-route `min` rule is pinned because a route is one number shared by both endpoints. **Order is pinned** (attack #5): compute all pair flows → apply the export cap over the full flow set → apply the floor → retain each nation's largest post-cap triple. Measured in that order at t=0: the cap binds on **18** `(nation, commodity)` cases, worst scale **0.7237** (1.382× the limit).

## 3. Routes, gravity and normalisation

### 3.1 Gravity mass

```js
mass(a, b, c) = outC(a,c) · outC(b,c) / (outC(a,c) + outC(b,c));   // 0 when both are 0
comp(a, b)    = 1 + 0.5 · (1 − |devA − devB| / 100);
```

### 3.2 Policy factors

```js
treaty(a,b)       = (flags(a,b) & tradeAgreement) ? 1.25 : 1.00;
tariffImport(n,c) = 1 − 0.5 · tariffs[n][c] / 100;
blockadeFlow(n)   = 1 − 0.7 · blockadeStrength(n);          // §6
sanction(a,b)     = (flags(a,b) & tradeSanction) ? 0 : 1;

policy(a,b,c) = treaty · tariffImport(a,c) · tariffImport(b,c) · blockadeFlow(a) · blockadeFlow(b) · sanction;
```

Every factor is pair-symmetric, so `flow(a,b,c) ≡ flow(b,a,c)` (gate G4).

### 3.3 Partner set and refresh

- Rank every nation's partners by `Σ_c mass(a,b,c) · comp(a,b)` (descending, ties by ascending partner id).
- Keep the top `PARTNER_K = 6` per nation; the route set is the **union** (measured **1,965** pairs at t=0; mutual top-K collapses to 27 and is rejected).
- Seed the partner set in `createWorld` (tick 0); inside `tickMonth` refresh when `clock.tick % ROUTE_REFRESH_MONTHS === 0` with `ROUTE_REFRESH_MONTHS = 12` (AMENDED, attack #9/#10: `tickMonth` increments the clock before the world step, so `tick === 0` is unreachable there).
- Between refreshes the **persisted** partner set is used, even if a partner becomes blockaded or sanctioned (§9.1 `trade.pairs`).
- Nations with `pop === 0` or `kind === 'unexplored'` have no routes.

### 3.4 Self-calibrating ν (AMENDED row 7 and attack #1)

The approved fixed normaliser 2.0 produced trade value 13.27× world output. ν is derived at every refresh from the unpolicied mass, targeting **10 %** so the realised share clears the 6 % floor with margin:

```js
potential = Σ_{kept pairs} Σ_c mass(a,b,c) · comp(a,b);      // policy = 1
ν = 0.10 · worldOutput / potential;                          // worldOutput = Σ_n n.output
flow(a,b,c) = ν · mass(a,b,c) · comp(a,b) · policy(a,b,c);
```

- Measured at t=0: **ν = 0.01507732**, realised trade **148.762** = **6.919 %** of world output.
- ν is stored and used at **full precision** (not rounded to 6 dp; attack #5: 6-dp ν loses one triple). Only flows, prices and revenues are 6 dp.
- ν is persisted (`trade.nu`); the realised share is below the 10 % target by design (policy factors and the floor).
- Gate G3 measures the realised share, not ν.

### 3.5 Floor, retention and storage

- A triple is stored iff `flow ≥ MIN_ROUTE_FLOW · max(nationOutput(a), nationOutput(b))` with `MIN_ROUTE_FLOW = 1e-4` (AMENDED, attack #2: nation output, **not** commodity output).
- **Retention rule (attack #4):** over the post-cap flows, each nation keeps its single largest triple even if it is under the floor. Guaranteed at t=0 and whenever the nation has at least one positive-flow triple (measured: 0 nations without a route; French Guiana keeps 1 of 44). If every partner is sanctioned (policy 0), the nation has no positive flow and no route; the gate is worded accordingly (attack #11).
- Measured at t=0: **7,346 stored triples**, ≈137 KB of save.
- Storage: `trade.routes = [[pairIndex, commodityIndex, flow], ...]`, sorted by `(pairIndex, commodityIndex)`, unique, `flow > 0`.

`pairIndex = min(i,j)·333 + max(i,j)` over sorted `universeIds()`; max valid value **110,555** (331·333 + 332) (AMENDED, attack #13).

## 4. Prices and scarcity

### 4.1 Price index

- `prices[c]` starts at `PRICE_BASE = 100`; persisted; clamped `PRICE_CLAMP = [40, 250]`; 6 dp.
- `trade.ref[c]` = total **unpruned** post-cap flow mass over the persisted partner set, **re-derived at every route refresh** (AMENDED, attack #14 and phase-close fix: the numerator and `ref` must share one basis, which makes `activity = 1` exactly at t=0; a frozen reference turns the index into a growth trend, ≈195 by tick 2400). Guard `ref = 0 → activity = 1`.

```js
activity(c) = Σ_routes flow_c / ref(c);
target(c)   = clamp(100 · (1 + 0.4 · (activity(c) − 1)), 40, 250);   // PRICE_ELASTICITY = 0.4
prices[c]  += 0.15 · (target(c) − prices[c]);                        // PRICE_REVERSION = 0.15
prices[c]   = clamp(prices[c], 40, 250);
```

### 4.2 Per-nation scarcity (AMENDED, attack #5)

The approved formula was identically dead because one stored number per pair makes `importVolume ≡ exportVolume` and the export cap keeps `domesticUse + importVolume ≡ outC`. Fixed with import cover (no new constants):

```js
importVolume(n,c) = Σ partners flow(n, partner, c);
selfSuff(n,c)     = outC(n,c) + importVolume(n,c) > 0
                    ? outC(n,c) / (outC(n,c) + importVolume(n,c))
                    : 1;                                    // import cover
scarcity(n,c)     = clamp(1 + 0.5 · blockadeStrength(n) + 0.25 · (1 − selfSuff(n,c)), 1, 2.0);
```

- `importValue(n,c) = importVolume(n,c) · prices[c]/100 · scarcity(n,c)`.
- `exportValue(n,c) = exportVolume(n,c) · prices[c]/100`.
- Import-dependent nations carry a higher scarcity multiplier; a blockaded, import-dependent nation carries both terms.

## 5. Tariffs

### 5.1 State and initial rates

`NationState.tariffs = [10]`, integer 0–40. Initial by archetype: `industrial 20, mercantile 20, plantation 15, agrarian 10, pastoral 10, other 5, unexplored 0`. Unexplored nations keep `tradeRevenue = 0`.

### 5.2 Revenue (AMENDED row 19, attack #11)

```js
tradeRevenue(n) = 0.10 · Σ_c importValue(n,c) · tariffs[n][c]/100 · 0.5 · capacity(n)/100;
```

- `TARIFF_REVENUE_SCALE = 0.10`.
- **Pinned probe (attack #6):** stored triples at t=0, initial archetype rates, actual capacities, blockade on, import-cover scarcity → **12.5 % of monthly tax revenue** (independent re-derivations: 12.50 %, 12.63 %, 12.81 %; gate 10–18 %). The earlier 13.9 % came from a flat rate-15/capacity-50 probe and is withdrawn.
- **Insertion point is pinned** (attack #12): `tradeRevenue` is computed from the top-of-tick flows (§1), then added to `revenue` after the tax computation. `annualRevenue` used for `taxRate`, austerity and the 3× debt ceiling stays **tax-only**, so spec 013's fiscal mechanics and anchors are unchanged in form.
- `tradeRevenue` is stored (6 dp); non-fiscal nations keep `revenue = tradeRevenue = 0`.

### 5.3 Instruments (15 → 35)

For each commodity `c`, two fiscal instruments appended after `build_canals` in `COMMODITY_IDS` order (raise before cut):

| id                 | family | costOut | dLeg | cd  | effect data                         | serves                                 | loyalty + / −           |
| ------------------ | ------ | ------- | ---- | --- | ----------------------------------- | -------------------------------------- | ----------------------- |
| `tariff_raise_<c>` | fiscal | 0.005   | −1   | 6   | `tariff: { commodity:c, delta:+3 }` | `tariff_protection` (artisans primary) | artisans +1, capital −1 |
| `tariff_cut_<c>`   | fiscal | 0.005   | +1   | 6   | `tariff: { commodity:c, delta:−3 }` | `market_access` (planters secondary)   | capital +2, artisans −1 |

- `executeInstrument` gains one data field `tariff: {commodity, delta}` applied to `nation.tariffs[commodity]`, clamped 0–40 (AMENDED, attack #17).
- `tariff_cut` serves `market_access`, **not** `trade_access` (AMENDED, attack #15: `trade_access` is a diplomacy-only token and would score 0).
- **`recentActions` packing is 6-bit** (AMENDED, attack #6): `tick*64 + index`, mask `%64`, shift `floor(/64)`. The 4-bit packing overflows at index ≥ 16 and records future ticks; 35 instruments require 6 bits. `migrateV5` clears `recentActions` (v5 entries are ×16).
- Existing budget (`2 + (capacity ≥ 70 ? 1 : 0)`), cooldowns and `instrumentCounts` are unchanged; 35 instruments compete under the same utility.
- `INSTRUMENT_IDS` (35) is the single source; assertions of 15 in `instruments.test.js` and `dynamics.test.js` are updated to 35.

## 6. Blockade and sanctions

### 6.1 Strength

```js
Δ = |maxNavy(A) − maxNavy(B)|;
if (Δ >= 15 && max(maxNavy) >= 20)
  strength(blockaded side) = clamp(Δ / (Δ + 40), 0, 0.8);
```

- `BLOCKADE_MIN_NAVY = 20`, `BLOCKADE_MIN_ADVANTAGE = 15`; landlocked nations (navy 0) never blockade.
- A nation on the blockaded side of several wars takes the **maximum** strength; a nation on the blockading side of a war is never blockaded by that war.
- Computed once at the top of `tickMonth`, reused by the material and trade steps; not persisted.
- Measured at t=0: UK navy **67.370128**, France **51.395960**, Δ **15.974168**, France strength **0.285385** (gate tolerance ±1e-6) (AMENDED, attack #12).

### 6.2 Effects (per blockaded nation, per tick)

| channel    | effect                                                         |
| ---------- | -------------------------------------------------------------- |
| flow       | all its route volumes × `(1 − 0.7 · strength)` (§3.2)          |
| revenue    | `revenue −= 0.5 · strength · tradeRevenue` (floored at 0)      |
| legitimacy | `targetLegitimacy −= 5 · strength` in the material step (§6.3) |
| prices     | via `activity` (§4.1) plus the local scarcity term (§4.2)      |

### 6.3 AMENDED row 24 (unrest)

`tickNation` re-derives `unrest` from `legitimacy` every month, so a direct `unrest +=` is discarded. The approved unrest channel is applied where it survives: the legitimacy target becomes `40 + 0.4·dev − 5·strength`, raising derived unrest by up to 5 points (France at t=0: target −1.427, per-tick ≈ −0.012).

### 6.4 Sanctions

- `FLAGS.tradeSanction = 128`; `FLAG_MASK = 255`; flag validation accepts the bit; a sanctioned pair has `flags ≠ 0`, so it satisfies the 015 sparse-storage rule.
- `diplomacy.impose_sanction` sets the bit (in addition to its 015 effects).
- Cleared when the pair signs peace, an alliance proposal is accepted, or `stance ≥ 0`.
- While set, `policy(...) = 0` for every commodity on that pair. No other penalty is added.

## 7. 1804 start and abolition

### 7.1 Seeded trade configuration

- Routes: computed from §3 at tick 0 (1,965 pairs).
- `tradeAgreement` flag added to the two seeded alliances (France–Spain, UK–Portugal). At t=0 neither pair is in the top-6 route set, so the 1.25 factor is inert until a later refresh (AMENDED, attack #19: stated, not a contract break).
- Blockade: the seeded UK–France war yields France strength **0.285385** (§6.1).
- Prices all 100; `ref` from the seeded routes; `captivesAbolished = false` everywhere.

### 7.2 Abolition

- `NationState.captivesAbolished` boolean, default `false`.
- `abolition_act` additionally sets it `true` (one-off); the existing effects (`applyAbolition`, which **removes the planters interest** from the roster, and the instrument's own planter loyalty −20) are unchanged.
- While `true` for nation `n`: captives flows involving `n` are 0, and `outC(n, sugar)` is scaled **per evaluation** (§2.3 formula gains a `· (n.captivesAbolished ? 0.85 : 1)` factor; never a mutation of a cached value — attack #7).
- **AMENDED (phase close, 2026-11-28):** the approved "planter loyalty −10 once" is withdrawn. 014's `applyAbolition` deletes the planters interest outright, so a further loyalty delta has no target; the deletion is the stronger, measurable effect.
- Idea-driven abolition is **017**; 016 exposes only the flag and the door.

## 8. Interfaces pre-pinned for 017

```js
routeShare(a, b)       = flowValue(a,b) / totalFlowValue(a);   // idea spread weight
colonialExportShare(n) = exportValue(n) / output(n);           // extraction measure
commodityOutput(n)     = [outC(n,0..9)];                       // tech demand input
scarcity(n,c)          = §4.2 (now informative: import cover)
```

- 017 adds `nation.ideas` and `nation.tech`; it does not alter `trade.routes`, `trade.pairs`, `tariffs`, `prices` or `ref`.
- Idea spread reads `routeShare` and `scarcity`; suppression may alter `tariffs` only through existing instruments.

## 9. State schema v6 and save

### 9.1 Schema

```js
WorldState {
  version: 6, engine: 4, clock, nations, player,
  meta: { profileHash, provenanceCounts, gridMetaHash },
  relations: [ [pairIndex, stance, trust, flags], ... ],
  wars: [ War, ... ],
  nonAggression: [ [pairIndex, {year, month}], ... ],     // §9.2, sorted by pairIndex
  trade: {
    nu: number,
    pairs: [pairIndex, ...],                              // persisted partner set, sorted
    ref: [10],
    prices: [10],
    routes: [[pairIndex, commodityIndex, flow], ...]
  },
  records: { bulletins, history, outcomes, worldLog, instrumentCounts }
}

NationState += tariffs:[10] (int 0–40), tradeRevenue (6 dp), captivesAbolished (bool)
```

Invariants added to `assertInvariants`:

- `tariffs.length === 10`, every entry an integer 0–40;
- `trade.prices` and `trade.ref` length 10; prices in 40–250 at 6 dp; refs ≥ 0 at 6 dp;
- `trade.pairs` sorted, unique, each a valid pairIndex ≤ 110,555;
- `trade.routes` sorted by `(pairIndex, commodityIndex)`, unique, `0 ≤ commodityIndex ≤ 9`, `flow > 0` at 6 dp, every route's `pairIndex` present in `trade.pairs`;
- `trade.nu` finite and > 0;
- `nonAggression` sorted, unique, each pairIndex valid, each expiry `{year, month}` an integer;
- flags mask 255; 013–015 invariants retained.

### 9.2 Non-aggression expiry (AMENDED, attack #7)

`war.js` splices a concluded `War` out of `world.wars`, and relations have no non-aggression floor, so the expiry cannot live on a `War` object. Pinned design: `world.nonAggression` (above).

- White peace appends/updates `[pairIndex, {year, month}]` 24 months ahead using `clock.year` and the **0-based** `clock.month`; the `nonAggression` flag on the relation is set under the same condition that sets it today (`applied.length === 0`, `war.js:551`), so a decisive peace with no legal terms also gets the expiry.
- `driftRelations` treats a pair as non-aggressive while `year*12 + month <= expYear*12 + expMonth`; on the first tick past it, it removes the entry and clears the flag (attack #8: the boundary is inclusive, matching `addMonths` in `bulletins.js`). War-declaration blocking (`diplomacy.js:312`) is the enforcement; no stance floor is added.
- `migrateV5` synthesises `{year, month} + 24` for every relation carrying the `nonAggression` flag, so migrated v5 saves cannot acquire a permanent or undefined expiry.
- This is the only new date comparison in the engine and is covered by G12.

### 9.3 Save v6

`encodeV6`/`decodeV6` canonical JSON, 6 dp, sorted keys; `migrateV5(v5)`:

- tariffs from §5.1; `tradeRevenue = 0`; `captivesAbolished = false`;
- `trade.pairs` and routes recomputed from §3 at the migrated tick; `prices = [100 × 10]`; `ref` from those routes; `nu` from §3.4;
- `recentActions` cleared (4-bit → 6-bit packing); `nonAggression` synthesised for existing flagged pairs (§9.2);
- **v5 codec untouched** (attack #1/#2): `encodeV5`/`decodeV5` keep their own v5 validation profile (v5 field set, `FLAG_MASK = 127`), so a bit-128 flag remains malformed in a v5 save and the six existing v5 round-trip tests keep passing; v6 uses the 255 mask.
- `tradeSanction` bits preserved from v5 flags (none exist in v5);
- clock/player/profileHash/wars/relations preserved; migration deterministic (two runs byte-identical).
- Gate: v6 < 2 MB @2004 with full rings. Measured projection: v5 1,228,266 B + ≈137 KB routes + 12 KB pairs + 17 KB tariffs ≈ **1.40 MB** (margin ≈695 KB).

## 10. Bulletins and world log

| kind          | source | constructor                                                          | severity | deadline |
| ------------- | ------ | -------------------------------------------------------------------- | -------- | -------- |
| `trade_shock` | world  | target = player; emitted when any commodity price moves > 15 %/month | 1        | 1        |
| `blockade`    | world  | target = player; a new blockade starts against them                  | 2        | 2        |

- Both kinds are appended to `BULLETIN_KINDS`, `BULLETIN_DEADLINES` and `WORLD_SEVERITY`; `createBulletin` sets severity from the citation set, so severity is supplied by a dedicated constructor (AMENDED, attack #16: `source` is `nation`/`world` only, and severity is never taken from the caller).
- `records.worldLog` gains `{ tick, kind:'blockade', actor, target, strength }` when a war first appears with strength > 0 (`war.months === 0` at the trade step) and `kind:'blockade_end'` inside `concludeWar`, using the top-of-tick strength (attack #9: the blockaded set is not persisted, so transitions follow the war lifecycle, not a previous-month diff).
- Per-month surfacing, pending cap, eviction and history rings inherit 014 §6 / 015 §11.

## 11. Tests and gates

| Gate                  | Measure                                                                                                                                                                                                                                                                                                                           |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1 schema             | 333 nations; tariffs length 10, ints 0–40; prices 40–250 at 6 dp; refs ≥ 0; pairs sorted/unique ≤110,555; routes sorted/unique/positive and present in pairs; nonAggression sorted; flag mask 255; 6 dp; 013–015 invariants retained                                                                                              |
| G2 determinism        | identical `worldHash` at 1/12/120 ticks; save→load→tick identical (including a sanctioned pair held in `trade.pairs`); `migrateV5` deterministic and byte-identical                                                                                                                                                               |
| G3 trade anchor       | realised trade value **6.92 %** of world output at t=0 (gate 6–12 %); **7,346 triples ±5 %** (6,979–7,713); top commodity grain **54.4 %** ≤ 60 %; every `pop > 0` nation has ≥ 1 route at t=0 (largest-route retention); no self-route                                                                                           |
| G4 gravity            | `flow(a,b,c) === flow(b,a,c)`; flow 0 for a sanctioned pair; monotone non-decreasing in partner output at fixed other inputs; `min(edgeScale)` cap respected                                                                                                                                                                      |
| G5 prices             | t=0 all 100; stay in 40–250; a blockade lowers `activity` and the target while raising `scarcity`; ref re-derived at each refresh so a 2400-tick material replay stays within ±25 % of 100 without a blockade                                                                                                                     |
| G6 tariffs            | 35 instruments; tariff revenue **12.5 %** of monthly tax revenue (gate 10–18 %) on the pinned probe; rates stay 0–40 after ±3; cooldown 6 enforced; `recentActions` round-trips at index 34 without future ticks                                                                                                                  |
| G7 blockade           | strength 0–0.8; France **0.285385 ±1e-6** at t=0; landlocked never blockades; zero effect after peace; revenue/legitimacy deltas bounded                                                                                                                                                                                          |
| G8 abolition          | captives flows 0 after `abolition_act`; sugar output ×0.85 per evaluation; planters interest removed by `applyAbolition` (the −10 is withdrawn); no re-application                                                                                                                                                                |
| G9 records            | bulletin kinds valid, ids live, rings respected; blockade start/end pairs in `worldLog`                                                                                                                                                                                                                                           |
| G10 performance       | **AMENDED:** 100 ticks < 8 s; p95 over non-refresh months < 70 ms; refresh month < 250 ms (refresh months are excluded from the p95 sample and gated separately, in both `perf.test.js` and `dynamics.test.js`); the stored partner set (≤1,965 pairs) is iterated every tick, but the 332×332 ranking runs only on refresh ticks |
| G11 regression        | 159 existing engine tests (with the eight files above updated for v6/35 instruments/amended perf) + new trade/prices/tariffs/blockade/save-v6 gates; 17 Playwright untouched; `check` + `format:check`                                                                                                                            |
| G12 no date scripting | calendar comparisons only in `tick.js` rollover, `bulletins.js` expiry, `war.js` months, and `relations.js` non-aggression expiry (§9.2); no year literal other than 1804                                                                                                                                                         |

## 12. Spike and attack (validation, not deferral)

Pre-attack spike: `/tmp/opencode/trade-*.mjs`, results in `wiki/evidence/016-spike-REPORT.md`.
Spec attack: `/tmp/opencode/atk-*.mjs`, 8 blockers + 10 non-blocking, all resolved in this revision; full list in `wiki/evidence/016-spec-attack-REPORT.md`.

Post-amendment re-measure (ν 0.10, nation floor, `min` cap rule, largest-route retention, import-cover scarcity):

| Check                        | Result                           |
| ---------------------------- | -------------------------------- |
| ν derived                    | **0.015077**                     |
| pairs / triples              | **1,965 / 7,346**                |
| realised trade value / share | **148.76 / 6.92 %**              |
| top commodity                | grain **54.39 %** (ceiling 60 %) |
| nations with no route        | **0** (French Guiana keeps 1)    |
| France blockade strength     | **0.285385**                     |
| tariff revenue / tax revenue | **12.5 %**                       |
| v6 save projection @2004     | **≈1.40 MB** (gate 2 MB)         |

## 13. Dispatch

Three sequential workers (fast fix loop, targeted checks only):

- **A:** `trade.js` + `prices.js` (commodity output, routes, gravity, ν, cap/floor/retention order, prices, import-cover scarcity, trade revenue), `state.js` v6 nation fields + invariants, `trade.test.js`, `prices.test.js`, and `state.test.js` (v6/engine 4).
- **B:** `instruments.js` 20 tariff instruments + `tariff` effect data + 6-bit `recentActions` + abolition hook, `relations.js` sanction bit, `diplomacy.js` sanction/alliance clearing, `tariffs.test.js`, `instruments.test.js` + `dynamics.test.js` (35 instruments), `save.js` v6 + `migrateV5` (clears `recentActions`, synthesises expiries) + v5 legacy profile, `save-v6.test.js`, `cabinet.test.js` + `tick.test.js` + `world.test.js` (v6 codec), `save-v5.test.js` (unchanged behaviour, mask 127).
- **C:** `blockade.js`, `world.js` trade step, `tick.js` flow snapshot/revenue/legitimacy hook, `war.js` (non-aggression expiry, sanction clearing, `blockade_end`), `relations.js` expiry check, `bulletins.js` two kinds + constructors, `index.js` exports, `blockade.test.js`, `perf.test.js` (8 s / 70 ms), gate pass G1–G12.

An amended spec is dispatched only after the attack findings are re-checked in code review. Phase close once: `npm run test:engine` + `npm run verify` + `npm run qa:grid`, then archive `016-phase-close-REPORT.md`.

### Attack round 2 (2026-11-28)

4 blockers + 9 non-blocking, all resolved in this revision (details in `wiki/evidence/016-spec-attack-REPORT.md §Round 2`):

- **v6 bump breaks existing tests:** eight test files are now assigned to workers (§1), and `decodeV5` keeps a v5-only mask/profile so 128 stays malformed in v5.
- **`war.js` ownership:** added to worker C for the three peace-path edits (non-aggression expiry, sanction clearing, `blockade_end`).
- **`perf.test.js`:** thresholds updated to the amended envelope in worker C.
- **Precision/order:** cap-first order, ν at full precision, 12.5 % tariff probe, per-evaluation sugar factor, inclusive expiry boundary with 0-based month, refresh on `tick % 12 === 0`, flows once at the top of the tick.
