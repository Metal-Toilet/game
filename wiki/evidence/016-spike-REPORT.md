# Spec 016 spike report — trade calibration against the shipped 1804 world

Date: 2026-11-28 · Read-only spike, scripts under `/tmp/opencode/trade-*.mjs` · No repo file touched.
Inputs: `src/engine/state.js` `createWorld({})` (333 entities, 332 with `pop > 0`), world output **2,150.0**, population 2,185.8, median national output 4.37.

## 1. Purpose

Validate the approved 016 constants before dispatch: the ν normaliser, the partner-set size, the save cost, the tariff revenue magnitude, and the unrest channel.

## 2. Results

| Check                           | Method                                                    | Result                                                                              | Consequence                                    |
| ------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------- |
| ν = 2.0 (approved row 7)        | full gravity pass over all pairs, top-6 union             | trade value **13.27× world output**                                                 | **fails** the 6–12 % anchor by ~147×           |
| Fixed ν for 9 % share           | same pass                                                 | **ν = 0.0136**                                                                      | equivalent to the derived ν now pinned in §3.4 |
| K = 6 union                     | union of per-nation top-6                                 | **1,965 pairs** (not 996)                                                           | state estimate corrected                       |
| K = 6 mutual                    | intersection of top-6 sets                                | **27 pairs**                                                                        | rejected: gravity is hub-and-spoke             |
| K = 4 union                     | union of per-nation top-4                                 | 1,316 pairs                                                                         | not used (K = 6 is pinned)                     |
| Floor `1e-4 × max(output)`      | prune triples below the floor                             | **19,650 → 7,592 triples**, ≈133 KB                                                 | save gate < 2 MB holds                         |
| Realised trade share with floor | value of stored triples / world output                    | **7.2 %**                                                                           | inside the 6–12 % anchor                       |
| Approved tariff formula         | imports × rate × 0.5 × capacity, rate 15 %, capacity 50 % | **1.39× monthly tax revenue**                                                       | **fails**: tariffs would dominate the fisc     |
| Tariff scale 0.10               | same, multiplied                                          | **13.9 % of monthly tax revenue** (flat probe; superseded by the 12.5 % real probe) | `TARIFF_REVENUE_SCALE`                         |
| Direct `unrest +=`              | inspection of `tickNation`                                | unrest is re-derived from legitimacy every month                                    | channel amended to the legitimacy target       |

## 3. Reference numbers for the gates

- World output: 2,150.0 · nations with `pop > 0`: 332 · world population: 2,185.8.
- Top outputs: Qing 342.0, Bengal Presidency 84.6, Maratha 60.0, France 52.4, Russia 48.7, Tokugawa Japan 39.6.
- Realised trade value at t=0: 154.8 (7.2 % of world output) with 9 % ν target and the floor applied.
- Stored triples at t=0: 7,592 (G3 tolerance ±5 %).
- UK–France blockade strength at t=0: `(67.4 − 51.4) / (16 + 40) = 0.2857`.

## 4. Verdict

Constants are dispatchable after the three amendments recorded in spec 016 §0/§3.4/§5.2/§6.3. No further spike is required before the spec attack; the attack re-derives these numbers independently.

## 5. Post-attack re-measure (amended configuration)

After the 8 blockers and 10 non-blocking findings were resolved (`wiki/evidence/016-spec-attack-REPORT.md`), the amended configuration was measured again: ν **0.015077** (target 0.10), **1,965 pairs**, **7,346 triples**, trade **148.76** = **6.92 %** of world output, top commodity grain **54.39 %**, **0** nations without a route, France blockade **0.285385**, tariff revenue **12.5 %** of tax revenue on the real probe (§5.2 of the spec). These are the values gated in spec 016 §11.
