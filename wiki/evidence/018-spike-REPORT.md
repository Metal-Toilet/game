# Spec 018 — doctrine-score spike report

**Date:** 2026-12-05 · **Repo:** `/home/henry/sheets` (read-only) · **Scratch:** `/tmp/opencode/018-spike/`
**Substrate:** shipped v7 engine (`state`, `tick`, `ideas`, `interests`, `contradictions`, `cabinet`, `relations`, `world`) unmodified. The spike adds only a scratch `nation.doctrine` field, a live top-3 ruling-bloc overlay, doctrine access drift, and post-`tickMonth` transition detection/application.
**Baseline:** `spec-017-clean` v7: 315 reaction adopted / 83.58 mean. 017 spike: 323 / 86.8. First 018 attack (50 % idea gate): 77 captures, 0 ruptures, 323 adopted / 89.54.
**Method:** 1804→2004 = 2400 ticks; one heavy process at a time; `NODE_OPTIONS=--max-old-space-size=768`; no repo edits. Gate constants pinned as instructed: floor 0.35, margin 0.10, hold 6, min tick 12, capture cooldown 24, rupture cooldown 120, consolidation 24, concession floor 0.30 / margin 0.05, rupture score 0.40, restoration score 0.35.
**Verdict:** **TUNE** — the material base is the first variant that lets non-reaction doctrines capture and hold (9 reactionary states concede to mercantile and hold; 2 customary states convert to mercantile then liberal; 26 mercantile and 11 liberal survive at 2004), but the idea equilibrium still ends reaction-dominant (321/332), with 0 ruptures and 0 autonomy. The gate constants are not the blocker; the reactionary base column and the base-only non-idea tables are.

---

## 0. What was actually run

Two models were measured on the same substrate.

| Model                                                      | Affinity for the four idea-doctrines               | Non-idea doctrines                                  |
| ---------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------- |
| **Presence-only** (accepted early result)                  | stored per-interest presence / 100                 | §2.2 base table                                     |
| **Material-project** (user-pinned, this report's main run) | `0.6 × BASE(i,d) + 0.4 × presence(i, idea(d))/100` | §2.2 base table only (no 0.6 discount, no presence) |

Both use the same detection order (capture → concession → rupture → restoration), live top-3 bloc by `voteFor`, and deferred application. `nation.ideology` is set to the doctrine so the §2.4 doctrine weights drive the engine idea step. The 013 `checkRupture` is left in place; it only shocks legitimacy/coercion/contradiction intensity and never changes regime, so it does not affect transition counts (documented deviation: the scratch does not implement the 018 step-5 skip).

**Bug found and corrected before the reported material run.** A first material pass applied the `0.6` material weight to the non-idea doctrines as well, artificially weakening mercantile/theocratic/customary. That pass was discarded. The reported material run uses `BASE` directly for mercantile/theocratic/customary. Evidence: with the bug, 224/332 nations passed the gate at 1804 and 211 reaction captures fired at tick 17; with the fix, 16/332 pass at 1804 and Bengal's mercantile score is 0.441 vs reaction 0.471 (lead 0.03, below margin).

Files: `sim.mjs` (run harness), `polity.mjs` (tables/gate), `material.mjs` (material score + decomposition), `probe-material-t0.mjs`, `run-*.json` / `run-*.log`, `sweep.sh`, `tables.py`.

---

## 1. Presence-only result and sweep (context)

Candidate 0.35/0.10/6: 188 captures + 67 concessions, **0 ruptures, 0 restorations (237 attempts, all failed), 0 autonomy grants**. Final doctrine mix: reactionary 316, liberal 9, mercantile 6, customary 1; reaction mean **89.08**, adopted 323, dominant 323; non-reaction by idea **9**, by doctrine 16. Max 2 transitions/nation; 0 reversals within 60 months; 0 NaN; transition overlay **3.41 ms/tick**.

Timeline: decade 0 = 31 transitions (20 mercantile, 11 reactionary); decade 1 = 5 reactionary; decade 2 = **91 reactionary**; then a slow reactionary ratchet. The early mercantile captures are all reconquered after 20–120 years.

Sweep (all 2400 ticks; every row has 0 ruptures, 0 restorations, 0 autonomy, 323 adopted):

| floor / margin | captures | concessions | final R/L/M/C   | reaction mean | max/nation |
| -------------- | -------- | ----------- | --------------- | ------------- | ---------- |
| 0.30 / 0.10    | 188      | 67          | 316 / 9 / 6 / 1 | 89.08         | 2          |
| 0.35 / 0.10    | 188      | 67          | 316 / 9 / 6 / 1 | 89.08         | 2          |
| 0.40 / 0.10    | 188      | 67          | 316 / 9 / 6 / 1 | 89.08         | 2          |
| 0.35 / 0.05    | 202      | 60          | 321 / 9 / 1 / 1 | 89.46         | 4          |
| 0.35 / 0.15    | 179      | 72          | 313 / 9 / 9 / 1 | 88.89         | 2          |

0.30 and 0.40 produce identical transition counts and endpoints to 0.35 because the minimum challenger score at a capture is 0.411: the floor is non-binding in this range. Margin changes counts, not the endpoint. Final score distribution (2004): reaction p50 **0.774**, liberal 0.111, nationalist 0.113, labour 0.034, mercantile 0.375, theocratic 0.270, customary 0.342. Only reaction's score grows; incumbent collapse (`<0.40`) never fires.

**Cause (accepted):** presence-only affinity inherits 017's reaction saturation. Reaction presence in ruling groups rises from ~0.41 to ~0.77 while the other idea-doctrines stay near 0.10; the gate therefore hands the state to reaction and the doctrine self-weight (1.5) re-entrenches it.

---

## 2. Material-project result (main run)

### 2.1 1804 gate seeding

Material affinity at t=0 (332 populated):

| seed doctrine | n   | pass floor+margin | reaction challenger with lead ≥0.10 | other challenger          |
| ------------- | --- | ----------------- | ----------------------------------- | ------------------------- |
| reactionary   | 99  | 3                 | 0                                   | mercantile 3              |
| customary     | 134 | 2                 | 0                                   | liberal 2                 |
| mercantile    | 86  | 7                 | 7                                   | —                         |
| liberal       | 9   | 0                 | 0                                   | mercantile 9 (lead <0.10) |
| theocratic    | 4   | 4                 | 4                                   | —                         |
| **total**     | 332 | **16**            | **11**                              | 5                         |

Score distributions at 1804: reaction p50 0.465 (p25 0.414, p90 0.535); mercantile p50 0.375 (max 0.580); customary p50 0.342; liberal p50 0.297; nationalist 0.310; theocratic 0.270; labour 0.098.

Unlike the buggy first pass, the corrected material base does **not** seed an immediate avalanche: only 16 nations are over the gate, 11 of them reactionary. The early transition wave is therefore modest — 13 captures at tick 17 and 58 transitions in decade 0 — and most non-reaction states hold at first.

### 2.2 2400-tick outcomes

| metric                                               | material 0.35/0.10/6                                                                                    |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| captures                                             | **126** (reactionary 124, mercantile 2)                                                                 |
| concessions                                          | **91** (reactionary 80, mercantile 9, liberal 2)                                                        |
| ruptures                                             | **0**                                                                                                   |
| restorations                                         | **0** (208 attempts, all failed)                                                                        |
| autonomy grants                                      | **0**                                                                                                   |
| final regime mix                                     | absolutist 99, communal 134, colonial 84, constitutional 9, plantation 2, theocratic 4 (unchanged seed) |
| final doctrine mix                                   | reactionary **294**, mercantile **26**, liberal **11**, customary **1**                                 |
| reaction mean state share                            | **87.27**                                                                                               |
| reaction adopted (≥50)                               | **321**                                                                                                 |
| reaction dominant                                    | **321**                                                                                                 |
| non-reaction by idea (`ideaDominant !== 'reaction'`) | **11**                                                                                                  |
| non-reaction by doctrine                             | **38**                                                                                                  |
| max transitions / nation                             | **2** (Serbia, Hanover)                                                                                 |
| reversals within 60 months                           | **0**                                                                                                   |
| returns to a previously held doctrine                | **0**                                                                                                   |
| NaN                                                  | **0**                                                                                                   |
| transition overlay                                   | **3.58 ms/tick** (≈0.36 s / 100 ticks)                                                                  |

The 38 non-reaction doctrine states decompose exactly:

- **Mercantile 26** = 17 seed mercantile that never transitioned + 9 reactionary→mercantile concessions (Omani, Baden, Sicily, Denmark–Norway, Hesse-Kassel, Prussia, Bavaria, Sweden, Habsburg).
- **Liberal 11** = 9 seed liberal + 2 customary→mercantile→liberal converts (Serbia at tick 630, Hanover at tick 868).
- **Customary 1** = one seed customary state that never transitioned.
- **Reactionary 294** = 90 reactionary seed + 91 customary captures + 40 customary concessions + 29 mercantile captures + 40 mercantile concessions + 4 theocratic captures.

The 26 mercantile states are the "balance of forces" success case: capital/official coalitions govern reaction-dominant societies. But only the 11 liberal states are non-reaction by the _idea_ measure; the mercantile states still have reaction-dominant idea shares, which is why non-reaction-by-idea is 11 while non-reaction-by-doctrine is 38.

### 2.3 Timeline

| decade        | transitions | destination                   |
| ------------- | ----------- | ----------------------------- |
| 0 (1804–1814) | 58          | 47 reactionary, 11 mercantile |
| 1 (1814–1824) | 96          | all reactionary               |
| 2 (1824–1834) | 36          | all reactionary               |
| 3–11          | 27          | 25 reactionary, 2 liberal     |

The reaction wave is still a delayed ratchet (58 captures + 38 concessions in decade 1; 31 captures + 5 concessions in decade 2), then a trickle of 24 captures to 1918–1923. It slows at the capital-core: 26 mercantile and 11 liberal survive to 2004. The 9 reactionary→mercantile concessions at ticks 12–50 are the material base's distinctive effect; the 2 mercantile→liberal concessions at ticks 630/868 are the liberal core deepening.

### 2.4 2004 score distribution

| doctrine    | min   | p25   | p50       | p75   | p90   | max   |
| ----------- | ----- | ----- | --------- | ----- | ----- | ----- |
| reactionary | 0.489 | 0.640 | **0.647** | 0.700 | 0.723 | 0.822 |
| mercantile  | 0.163 | 0.249 | 0.375     | 0.428 | 0.501 | 0.580 |
| customary   | 0.246 | 0.324 | 0.342     | 0.406 | 0.407 | 0.455 |
| nationalist | 0.266 | 0.289 | 0.311     | 0.331 | 0.338 | 0.403 |
| liberal     | 0.160 | 0.213 | 0.284     | 0.322 | 0.403 | 0.679 |
| theocratic  | 0.240 | 0.253 | 0.270     | 0.283 | 0.283 | 0.403 |
| labour      | 0.039 | 0.083 | 0.098     | 0.099 | 0.102 | 0.151 |

Reaction is the only doctrine whose median score is above the 0.40 rupture threshold. The highest non-reaction max is liberal 0.679 (France and the liberal core); mercantile maxes at 0.580. The rupture incumbent-collapse condition (`<0.40`) is therefore unreachable for 294 reactionary incumbents and for the sovereign mercantile survivors (0.44–0.58); 0 collapses out of 31,411 rupture candidates.

### 2.5 Score decomposition — base vs presence

`base` is the vote-weighted `0.6 × BASE` for idea-doctrines (or `BASE` for non-idea); `presence` is the vote-weighted `0.4 × presence/100`. Per-interest rows are `vote / base / presence`.

**1804 (t=0)**

| state                                | doctrine    | score | base  | presence | decisive rows                                                                          |
| ------------------------------------ | ----------- | ----- | ----- | -------- | -------------------------------------------------------------------------------------- |
| Russian Empire (absolutist)          | reactionary | 0.538 | 0.370 | 0.168    | landed 0.324 / 0.80 / 0.56; officials 0.139 / 0.40 / 0.28; capital 0.092 / 0.30 / 0.14 |
| Bengal Presidency (colonial/company) | mercantile  | 0.441 | 0.441 | 0        | landed 0.25 / 0.20 / 0; officials 0.21 / 0.50 / 0; capital 0.13 / 0.80 / 0             |
| Bengal — reaction challenger         | reactionary | 0.471 | 0.328 | 0.143    | landed 0.25 / 0.80 / 0.54; officials 0.21 / 0.40 / 0.27; capital 0.13 / 0.30 / 0.14    |
| France (constitutional)              | liberal     | 0.466 | 0.328 | 0.139    | capital 0.272 / 0.80 / 0.55; landed 0.226 / 0.20 / 0.11; officials 0.173 / 0.60 / 0.33 |
| France — mercantile challenger       | mercantile  | 0.521 | 0.521 | 0        | capital 0.272 / 0.80; landed 0.226 / 0.20; officials 0.173 / 0.50                      |

**2004**

| state                          | doctrine    | score | base  | presence | decisive rows                                                                          |
| ------------------------------ | ----------- | ----- | ----- | -------- | -------------------------------------------------------------------------------------- |
| Russian Empire                 | reactionary | 0.708 | 0.370 | 0.339    | landed 0.436 / 0.80 / 1.00; officials 0.187 / 0.40 / 0.75; capital 0.124 / 0.30 / 0.46 |
| Bengal Presidency              | reactionary | 0.628 | 0.336 | 0.291    | landed 0.381 / 0.80 / 1.00; officials 0.276 / 0.40 / 0.61; capital 0.180 / 0.30 / 0.34 |
| Bengal — mercantile challenger | mercantile  | 0.428 | 0.428 | 0        | capital 0.180 / 0.80; officials 0.276 / 0.50; landed 0.381 / 0.20                      |
| France                         | liberal     | 0.506 | 0.328 | 0.178    | capital 0.367 / 0.80 / 0.65; landed 0.304 / 0.20 / 0.18; officials 0.233 / 0.60 / 0.46 |
| France — reaction challenger   | reactionary | 0.589 | 0.296 | 0.293    | derived from the same bloc: capital 0.3, landed 0.8, officials 0.4 base                |
| France — mercantile challenger | mercantile  | 0.521 | 0.521 | 0        | capital 0.367 / 0.80; officials 0.233 / 0.50; landed 0.304 / 0.20                      |

The base term is constant for every doctrine; only the presence term grows. Reaction's base is already 0.37 in the Russian bloc and 0.33 in Bengal; its presence term doubles over the century (0.168→0.339 in Russia, 0.143→0.291 in Bengal). Mercantile has no presence term at all, so its score is frozen at its base (0.441 Bengal, 0.521 France). Liberal's base is high only where capital dominates (France 0.328), and its presence term grows modestly (0.139→0.178); that is enough for a durable capital-core niche, not enough to expand.

---

## 3. Causal chains

**Chain 1 — France: the 0.10 margin holds a liberal government against a reactionary society.**
1804 bloc: capital 0.272 vote (liberal affinity 0.80/0.55 → 0.701), landed 0.226 (0.20/0.11 → 0.164), officials 0.173 (0.60/0.33 → 0.492) → liberal **0.466**. Challengers: mercantile **0.521** (lead 0.055), reaction **0.368**. Both leads are below 0.10, so France does not transition. At 2004 the bloc is capital 0.367 (0.80/0.65 → 0.742), landed 0.304 (0.20/0.18 → 0.193), officials 0.233 (0.60/0.46 → 0.544) → liberal **0.506**. Reaction is now **0.589** (lead 0.082) and mercantile **0.521** (lead 0.015). The 0.10 margin, not the base, is what keeps France liberal; at margin 0.05 it would flip.

**Chain 2 — Bengal: a base-only mercantile government holds for 114 years, then reaction's presence overtakes it.**
1804 bloc: landed 0.25, officials 0.21, capital 0.13. Mercantile **0.441** (landed 0.20, officials 0.50, capital 0.80; no presence). Reaction **0.471** (landed 0.80+0.54, officials 0.40+0.27, capital 0.30+0.14). Reaction leads by only **0.030**, below the margin, so Bengal stays mercantile. Reaction presence keeps growing while mercantile's base is frozen; at tick **1369 (1918)** reaction reaches **0.541** and captures. At 2004 reaction is **0.628** vs mercantile **0.428**. This is the core material-base defect: non-idea doctrines cannot grow, so they are eventually overtaken wherever the bloc is landed/officials-heavy.

**Chain 3 — Omani Empire: a reactionary state defects to mercantile through the crisis path and holds.**
Tick 12, bloc officials/capital/landed. Mercantile score **0.540** (officials 0.50, capital 0.80, landed 0.20) vs incumbent reaction; legitimacy is below the concession threshold (<40) with an antagonistic contradiction, so the incumbent concedes. Mercantile access (capital +0.15, officials +0.05) reinforces the same bloc; the state remains mercantile to 2004. The same chain fires in Baden (14), Sicily (15), Denmark–Norway (20), Hesse-Kassel (20), Prussia (20), Bavaria (21), Sweden (22), Habsburg (50). This is the material base's success case: a capital/official coalition changes the doctrine of a reactionary state without a majority and without an avalanche.

A fourth, quieter chain: **Russian Empire** stays reactionary throughout; reaction score 0.538 (0.370 base + 0.168 presence) in 1804 → 0.708 (0.370 + 0.339) in 2004, with no challenger ever within 0.10. Reaction's base plus its presence growth is self-sufficient in the landed/officials/capital bloc.

---

## 4. Gate binding: floor, margin or hold?

| gate                          | measured                                                                                                                     | verdict                                                                                                            |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `DOCTRINE_FLOOR` 0.35         | minimum challenger score at a capture **0.502**; minimum at a concession **0.453**                                           | **non-binding**. The floor could be raised to 0.45–0.50 without changing the material run; it cannot discriminate. |
| `DOCTRINE_MARGIN` 0.10 / 0.05 | minimum capture lead **0.100**, median 0.106; minimum concession lead **0.050**, median 0.051                                | **binding brake**. The margin is what protects France, Bengal until 1918, and the 26 mercantile survivors.         |
| `DOCTRINE_HOLD` 6             | first capture tick 17 (13 captures); 102 of 126 captures in the first 3 decades; the remaining 24 are a trickle to tick 1432 | **delay only**. It shifts the first wave from tick 12 to tick 17; it does not change the endpoint.                 |

So the answer to "floor/margin/hold or base table?" is: **the base table**. The gate is doing what it was designed to do; the material base decides who wins, and the reactionary column is too strong in the typical ruling bloc. The 0.10 margin is the one constant worth keeping; it is the only reason the liberal core and the mercantile bloc survive.

---

## 5. Comparison

| model                    | captures    | concessions | ruptures | restorations     | autonomy | final doctrine mix        | reaction mean | adopted | non-reaction idea | non-reaction doctrine |
| ------------------------ | ----------- | ----------- | -------- | ---------------- | -------- | ------------------------- | ------------- | ------- | ----------------- | --------------------- |
| v7 baseline              | —           | —           | —        | —                | —        | —                         | **83.58**     | 315     | —                 | —                     |
| 017 spike                | —           | —           | —        | —                | —        | —                         | 86.8          | 323     | —                 | —                     |
| first attack (50 % idea) | 77 (tick 1) | 9           | 0        | 0                | 0        | reaction 323              | 89.54         | 323     | —                 | —                     |
| presence-only 0.35/0.10  | 188         | 67          | 0        | 0 (237 fail)     | 0        | R316 / L9 / M6 / C1       | 89.08         | 323     | 9                 | 16                    |
| **material 0.35/0.10**   | **126**     | **91**      | **0**    | **0 (208 fail)** | **0**    | **R294 / M26 / L11 / C1** | **87.27**     | **321** | **11**            | **38**                |

The material base is the best of the three gate variants on doctrine diversity (38 vs 16 vs 0) and on reaction mean (87.27 vs 89.08 vs 89.54), but it is still **3.7 points worse than the v7 baseline** on the idea measure and only 2 nations better on non-reaction-by-idea (11 vs 9 seed liberal). The reason is the doctrine self-weight: 294 states now carry the reactionary weight 1.5, versus 99 in v7; the capture wave raises the country-wide reaction share even as it creates 26 mercantile governments.

**Non-vacuity:** non-reaction capture ✓ (mercantile 2 + liberal 2), restoration attempt ✓ (208), rupture ✗ (0 of 31,411 candidates; no incumbent below 0.40), autonomy ✗ (0; no nationalist capture, nationalist max 0.403 and never leads by 0.10). The two misses are structural, not sampling noise.

---

## 6. Why the idea equilibrium still does not move

1. **The reactionary base is the strongest material project in the typical bloc.** Landed 0.8, clergy 0.8, military 0.7, planters 0.7; the typical ruling bloc is landed + officials + capital/military, so reaction wins the weighted average at 1804 and grows from there. The non-reaction columns are strong only in capital-heavy blocs (liberal capital 0.8, mercantile capital 0.8) or labour-heavy blocs (labour 0.9), which are rare in 1804.
2. **The non-idea doctrines are base-only and static.** Mercantile/theocratic/customary cannot grow with presence; reaction can. Bengal is the clean proof: mercantile 0.441 is frozen, reaction 0.471 grows to 0.541 by 1918.
3. **The doctrine self-weight is a second amplifier.** A reactionary capture sets the state's idea weight to reaction 1.5, which raises its own idea share and accelerates the next capture. With 294 reactionary states at 2004, the country-wide mean is 87.27; v7's 99 reactionary states give 83.58. The gate cannot lower the mean while reaction wins the base contest.
4. **Rupture is unreachable at `RUPTURE_SCORE = 0.40`.** No eligible sovereign incumbent fell below 0.40 in the run (`ruptureInc = 0` of 31,411 candidates; reaction incumbents sit at 0.65 and the sovereign mercantile survivors at 0.44–0.58; the low mercantile scores belong to dependent colonies, which are rupture-ineligible). A relative-collapse rule or a threshold near 0.50–0.55 is required if ruptures are to be non-vacuous.
5. **Restoration is stacked.** 208 attempts, 0 successes: the new order's score and bloc organisation always exceed the displaced bloc's. The contest needs a lower `RESTORATION_RATIO` or a stronger organisation term.
6. **Autonomy is unreachable through a nationalist capture.** Nationalist max 0.403, p50 0.311; it never leads by 0.10. A nationalist _score_ trigger or a base-table boost in military/officials is needed before the autonomy gate can fire.

---

## 7. Recommendation

**Keep the gate constants** 0.35 / 0.10 / 6. The floor is non-binding, the margin is the useful brake, and the hold only delays. The next spike should change the **base table**, not the gate:

1. Lower the reactionary base in the agrarian groups (landed 0.8→0.6, clergy 0.8→0.5, military 0.7→0.5, planters 0.7→0.5) and/or raise the liberal/nationalist/labour base in landed/officials/military, so reaction does not win every landed/officials bloc by construction.
2. Give mercantile/theocratic/customary a growth term (e.g., a presence-like term tied to capital share/organisation) or they will always be frozen and eventually overtaken, as Bengal shows.
3. Re-pin `RUPTURE_SCORE` to ~0.50–0.55, or use relative incumbent collapse (`score < 0.8 × its 5-year max`), because no sovereign incumbent fell below 0.40. This is the only way to get a non-vacuous rupture.
4. Relax the restoration contest (`RESTORATION_RATIO` 1.0→0.8, or weight organisation more) to move the success rate off 0/208.
5. Decide whether autonomy is tied to a nationalist _capture_ or to a nationalist _score_; as written, the material base never delivers a nationalist capture.

Only one material run was commissioned, so the "best constants" claim is limited to the tested set. The binding analysis says the next run should not sweep the floor (non-binding) or the hold (delay only). If a gate sweep is wanted, test margin 0.15 vs 0.10: 0.15 should preserve more of the 26 mercantile states and may lower the reaction mean slightly, but it cannot create ruptures. The base table is the first-order lever; a gate sweep without a base-table change would only re-time the same endpoint.

**Best tested constants:** the pinned gate 0.35/0.10/6. The material run is the best variant so far, but the base table, not the gate, is the next lever.

---

## 8. Evidence pointer

- `run-0.35-0.10.json` / `.log` — presence-only 2400-tick run.
- `run-0.30-0.10`, `run-0.40-0.10`, `run-0.35-0.05`, `run-0.35-0.15` — presence sweep (identical/limited variation; see §1).
- `run-material-0.35-0.10.json` / `.log` — corrected material-project 2400-tick run (all tables in §2).
- `probe-material-t0.mjs` — 1804/12 gate-seeding and decomposition probe.
- `material.mjs` — material tables, scoring, decomposition; `polity.mjs` — shared tables/gate; `sim.mjs` — harness.
- `tables.py` — summary/sweep table generator.

No repo file was modified; everything above is scratch evidence under `/tmp/opencode/018-spike/`.

---

**Verdict:** the material-project score solves the narrow capture/hold question (mercantile and liberal governments capture or concede and hold; 38 doctrine-non-reaction states at 2004), but it does not break the idea equilibrium (321/332 reaction-dominant, mean 87.27 vs baseline 83.58) and produces no ruptures or autonomy. The blocker is the base table (reactionary column + base-only non-idea doctrines) and the rupture threshold, not the gate constants.

SPIKE: TUNE

---

## Part C — tuned base + `RUPTURE_SCORE=0.50` (supersedes the Part B verdict)

**Run:** one 2400-tick simulation, `TUNED=1 MODEL=material RUPTURE_SCORE=0.50`, file `run-material-tuned-0.35-0.10-r0.50.json` / `.log`. Same v7 substrate, same gate (0.35 / 0.10 / 6; 12 min tick; 24/120 cooldowns; 24 consolidation; 0.30/0.05 concession; 0.35 restoration score), same memory protocol. Only the idea-doctrine base table and `RUPTURE_SCORE` changed; non-idea bases are the spec §2.2 tables unchanged.

### C.1 2004 outcome

| metric                      | tuned material 0.35/0.10/6, RUPTURE 0.50                                                                |
| --------------------------- | ------------------------------------------------------------------------------------------------------- |
| captures                    | **144** (reactionary 136, mercantile 8)                                                                 |
| concessions                 | **60** (reactionary 54, mercantile 3, liberal 2, nationalist 1)                                         |
| ruptures                    | **0**                                                                                                   |
| restorations                | **0** (185 attempts, all failed)                                                                        |
| autonomy grants             | **0**                                                                                                   |
| final regime mix            | absolutist 99, communal 134, colonial 84, constitutional 9, plantation 2, theocratic 4 (unchanged seed) |
| final doctrine mix          | reactionary **280**, mercantile **40**, liberal **11**, customary **1**                                 |
| reaction mean               | **86.60**                                                                                               |
| reaction adopted / dominant | **321 / 321**                                                                                           |
| non-reaction by idea        | **11**                                                                                                  |
| non-reaction by doctrine    | **52**                                                                                                  |
| max transitions / nation    | **2**                                                                                                   |
| reversals within 60 months  | **0**                                                                                                   |
| NaN                         | **0**                                                                                                   |
| transition overlay          | **3.60 ms/tick**                                                                                        |

The tuned base is the best doctrine mix so far: **52 non-reaction doctrine governments** (40 mercantile + 11 liberal + 1 customary), up from 38. It also delays the reaction wave: decade 0 has 23 transitions (11 mercantile, 11 reactionary, 1 nationalist), then only 3 + 4 reactionary in decades 1–2; the big reaction wave is **1870s–1890s** (34 + 41 + 29 = 104 transitions in decades 6–8), and 40 mercantile states survive to 2004. Bengal remains mercantile (reaction 0.517 vs mercantile 0.441, lead 0.076 < 0.10); France remains liberal (0.534 vs mercantile 0.521, reaction 0.510).

But the idea equilibrium is unchanged: 321/332 reaction-dominant, mean **86.60** vs the v7 baseline **83.58**. The reason is arithmetic: 281 states now carry the reaction weight 1.5 (280 reactionary + 1 customary), versus 238 in v7 (99 absolutist + 135 customary + 4 theocratic). The net reaction-weight count rises by 43, driven mainly by the 54 mercantile→reaction conversions (mercantile weight 1.0 → reaction 1.5); the 131 customary→reaction conversions do not change the weight because customary is already 1.5. The base tuning reduced the reaction destinations from 204 to 190, but not enough to offset the loss of mercantile weight.

Score distribution (2004): reaction p50 **0.580** (min 0.422, max 0.737); liberal 0.304 (max 0.711); nationalist 0.336 (max 0.428); mercantile 0.375 (max 0.580); customary 0.342; theocratic 0.270; labour 0.109. Reaction's median fell from 0.647 (Part B) to 0.580, but it is still the only doctrine with a median above the rupture threshold.

### C.2 Restoration diagnostics

| metric                                                 | value                                                                |
| ------------------------------------------------------ | -------------------------------------------------------------------- |
| restoration-eligible windows                           | 851                                                                  |
| skipped because `oldScore < 0.35`                      | **666** (78.3%)                                                      |
| attempts                                               | 185                                                                  |
| successes                                              | **0**                                                                |
| failures                                               | 185                                                                  |
| `oldScore` distribution                                | min 0.275, p25 0.304, p50 **0.317**, p75 0.348, p90 0.406, max 0.579 |
| `oldStrength` distribution                             | p50 **0.429** (p25 0.427, p90 0.475, max 0.671)                      |
| `newStrength` distribution                             | p50 **0.549** (p25 0.548, p90 0.585, max 0.766)                      |
| `oldStrength / newStrength`                            | min 0.675, p25 0.778, p50 **0.778**, p75 0.845, p90 0.860, max 0.916 |
| org multiplier ratio                                   | p50 **1.000** (min 0.991, max 1.000)                                 |
| old score wins / loses                                 | 0 wins / **185 losses** (oldScore < newScore every time)             |
| score wins but org loses                               | 0                                                                    |
| successes at `RESTORATION_RATIO` 0.9 / 0.8 / 0.7 / 0.5 | 1 / **53** / 184 / 185                                               |

**Binding constraint:** the **ratio**, not the org multiplier. The org multiplier is neutral (p50 1.000), and the old score is below the current score in all 185 attempts (p50 ratio 0.778). At `RESTORATION_RATIO=1.0` nothing succeeds; at **0.8**, 53/185 = **28.6%** succeed (inside the spec's 10–50% band); at 0.7, 184/185. The `RESTORATION_SCORE=0.35` gate is also binding in a different sense: it excludes 666/851 windows. Lowering the score gate alone would not create successes (at ratio 1.0 even the 0.35–0.58 old scores lose); the next restoration lever is **`RESTORATION_RATIO` 1.0 → 0.8**.

### C.3 Autonomy diagnostics

| metric                                                 | value                                                           |
| ------------------------------------------------------ | --------------------------------------------------------------- |
| nationalist captures                                   | **0**                                                           |
| nationalist concessions                                | **1** (Ligurian Republic, tick 12, `kind=client`, score 0.4565) |
| nations ever with `doctrineScore(nationalist) >= 0.40` | **13**                                                          |
| nations ever with nationalist challenger lead >= 0.10  | **7**                                                           |
| max nationalist score observed                         | **0.461**                                                       |
| autonomy grants                                        | **0**                                                           |

**Binding constraint:** capture scarcity / lead persistence, not the 0.40 score gate. Thirteen nations clear 0.40 and seven nations at some point have a nationalist lead ≥0.10, but nationalist never wins a capture; the only nationalist transition is a concession. The autonomy rule is capture-only, so the Ligurian concession grants nothing. The 0.40 gate is not the blocker; the next autonomy lever is either granting autonomy on a nationalist **concession** or lowering the nationalist capture condition (and recording the seven lead-nations' metropole weakness, which this run did not capture because no nationalist capture fired).

### C.4 Rupture diagnostics

| metric                                    | value                                                                      |
| ----------------------------------------- | -------------------------------------------------------------------------- |
| rupture candidates                        | **28,747**                                                                 |
| incumbent score distribution              | min **0.5071**, p25 0.5114, p50 0.5592, p75 0.5985, p90 0.7083, max 0.7368 |
| candidates with `incumbent < 0.50`        | **0** (0.50 misses the minimum by 0.0071)                                  |
| candidates with crisis                    | **27,604** (96.0%)                                                         |
| crisis by debt / coercion / contradiction | 27,500 / 0 / 23,327                                                        |
| candidates with challenger lead >= 0.10   | **0**                                                                      |
| ready (incumbent < 0.50 + lead + crisis)  | **0**                                                                      |
| ruptures fired                            | **0**                                                                      |
| 6C destinations                           | none                                                                       |

**Binding constraint:** the **challenger lead condition**, not the incumbent threshold. The incumbent scores are tightly clustered just above 0.50 (min 0.507), so `RUPTURE_SCORE=0.50` is a near-miss; but even a 0.51/0.52 threshold would not fire because **no candidate has a challenger lead ≥0.10** (`leadOK=0`). The incumbent has just won a capture or concession, so the runner-up is behind it; the "incumbent collapse" and "challenger rises by 0.10" conditions do not coincide. The crisis half is nearly universal (96%), so it is not the blocker. The next rupture lever is the **rupture-specific challenger condition** (lower 0.10 to ~0.03, or require `challengerScore >= 0.35` with the incumbent collapse + crisis), not a higher `RUPTURE_SCORE`.

### C.5 Tuned 2004 decomposition

| state             | doctrine    | score | base  | presence | contrast                                                                                          |
| ----------------- | ----------- | ----- | ----- | -------- | ------------------------------------------------------------------------------------------------- |
| Russian Empire    | reactionary | 0.631 | 0.292 | 0.339    | base fell from 0.370 (Part B) to 0.292; presence unchanged; reaction still dominant               |
| Bengal Presidency | mercantile  | 0.441 | 0.441 | 0        | reaction 0.517, liberal 0.399, nationalist 0.352; reaction lead 0.076 < 0.10, so Bengal **holds** |
| France            | liberal     | 0.534 | 0.356 | 0.178    | mercantile 0.521, reaction 0.510; liberal is now top; France **holds**                            |

The tuned base does what it was designed to do in the capital-core: it lowers the reaction base enough that Bengal and France stay non-reaction, and it delays the reaction wave to the late century. It does not change the country-wide idea equilibrium, because the reaction presence term still doubles over the century and the doctrine weight 1.5 still amplifies every reactionary capture.

### C.6 Verdict

- **PASS test:** the mix is plausible (280 reactionary, 40 mercantile, 11 liberal, 1 customary; 52 non-reaction doctrine governments), but there is **0 rupture and 0 restoration**, so this is not PASS.
- **Idea-equilibrium test:** the idea equilibrium still dominates — **321/332 reaction-dominant**, mean **86.60** vs 83.58 baseline, adopted 321 vs 315 baseline. The tuned base improves the doctrine axis (52 vs 38 non-reaction governments) but makes the idea axis slightly worse than v7, because the net reaction-weight-1.5 count rises from 238 to 281 (+43), driven mainly by the 54 mercantile→reaction conversions (customary→reaction does not change the weight).
- **Why:** the base table is no longer the first-order blocker for the doctrine mix; the idea mean is driven by the **doctrine weight table** (reaction 1.5, customary 1.5) and the number of states the gate converts to reactionary. Base tuning delays the wave but cannot prevent 190 reactionary conversions.
- **Next levers, in order:** (1) rupture-specific challenger condition (0.10 → ~0.03 or `challengerScore >= 0.35`), because `leadOK=0` is the actual rupture blocker; (2) `RESTORATION_RATIO` 1.0 → 0.8, which yields 53/185 = 28.6% restoration success; (3) the **doctrine weight table** (or the number of reactionary conversions) is the next lever for the idea equilibrium itself — no base-table tweak will move 321/332 while 281 states carry reaction weight 1.5.

**SPIKE: FAIL** — the tuned base is the best doctrine mix so far, but the idea equilibrium still dominates (321/332, mean 86.60 vs 83.58), and there are still zero ruptures and zero restorations. The rupture and restoration gaps have precise mechanical fixes, but the idea axis needs a doctrine-weight or conversion-count change, not another base-table tune.

---

## Part D — Part C calibration: weights + incumbent-only suppression + conversion (decisive spike)

**Supersedes the Part C verdict.** Two 2400-tick runs on the v7 substrate, same memory protocol, no repo edits. Scratch copies of `ideas`, `instruments`, `cabinet`, `world` and `tick` were made so the calibrated suppression/weights propagate through the whole tick (`ideas-patched.mjs`, `instruments-patched.mjs`, `cabinet-patched.mjs`, `world-patched.mjs`, `tick-custom.mjs`). The tuned material base and the gate constants are unchanged; the mechanical fixes are applied in both runs.

**Calibration applied**

- `IDEOLOGY_WEIGHT`: reactionary reaction **1.2**; theocratic and customary reaction **1.25**; all other rows unchanged.
- **Incumbent-only suppression exemption:** `suppression(idea)=0` for the incumbent doctrine's idea (`DOCTRINE_INCUMBENT_IDEA`: reactionary→reaction, liberal→liberalism, nationalist→nationalism, labour→labour_organisation, mercantile→liberalism, theocratic→reaction, customary→reaction); normal `clamp(0.5*coercion/100 + SUPPRESSION_BONUS[regime], 0, 1)` for every other idea. `hide=1` for the incumbent idea, `1-0.5*suppression` for others.
- **Mechanical fixes (both runs):** `RUPTURE_SCORE=0.50`, `RUPTURE_CHALLENGER=0.35`, rupture requires `challengerScore >= incumbentScore` (no 0.10 lead), with 24-month consolidation, crisis and sovereign-only; `RESTORATION_RATIO=0.8`; autonomy on a nationalist **capture or concession** in a dependent nation with metropole weakness or `doctrineScore(nationalist) >= 0.40`.
- **Optional conversion** (second run only): on capture/concession/rupture, each ruling-bloc interest's presence in the new doctrine's idea becomes `clamp(max(presence,10)+10, 0, 100)`.

Files: `run-material-tuned-cal-0.35-0.10-r0.50.json` (no conversion), `run-material-tuned-cal-conv-0.35-0.10-r0.50.json` (with conversion).

### D.1 1804 idea anchor after calibration

| measure                | calibrated (both runs) | spec/uncalibrated reference |
| ---------------------- | ---------------------- | --------------------------- |
| reaction adopted (≥50) | **314**                | 314                         |
| reaction dominant      | **315**                | 319                         |
| liberal adopted (≥50)  | **10**                 | 9                           |
| liberal dominant       | **17**                 | 13                          |

The incumbent-only suppression and the lower reaction weights move four dominant nations from reaction to liberal at t=0, but the adopted counts are nearly unchanged. The big move is over the century.

### D.2 2004 outcome — both runs

| metric                      | no conversion         | **with conversion (recommended)** |
| --------------------------- | --------------------- | --------------------------------- |
| captures                    | 99                    | 81                                |
| concessions                 | 602                   | 130                               |
| ruptures                    | **0**                 | **0**                             |
| restorations                | 530 (151 fail)        | 34 (159 fail)                     |
| autonomy grants             | 1                     | 1                                 |
| doctrine mix                | R230 / M70 / L29 / C3 | **R231 / M65 / L33 / C2 / N1**    |
| reaction mean               | **69.18**             | **69.32**                         |
| reaction adopted / dominant | 233 / 233             | 233 / 233                         |
| liberal adopted / dominant  | 80 / 99               | 77 / 98                           |
| non-reaction by idea        | **99**                | **99**                            |
| non-reaction by doctrine    | 102                   | 101                               |
| max transitions / nation    | **32**                | **6**                             |
| returns to a prior doctrine | 965                   | 53                                |
| reversals <60 months        | 0                     | 0                                 |
| NaN                         | 0                     | 0                                 |
| overlay                     | 3.64 ms/tick          | 3.77 ms/tick                      |

The calibration breaks the idea equilibrium: reaction mean falls from 86.60 (Part C) to **69.18/69.32**, reaction adopted from 321 to **233**, non-reaction by idea from 11 to **99**. The distribution is bimodal: reaction states still sit near 88–91, the liberal/mercantile bloc sits near 35–40; the mean is 69. In the no-conversion run the 99 non-reaction-idea nations are the 70 mercantile + 29 liberal governments (mercantile's incumbent idea is liberalism, so the state idea is liberal); in the conversion run they are 65 mercantile + 33 liberal + 1 nationalist.

The conversion run is the keeper: it preserves the idea shift (69.32 vs 69.18) and removes the churn (max 6 vs 32; 53 vs 965 returns). The no-conversion run violates the spec's 6-transition soft band; the conversion run has **no nation above 6**.

### D.3 Restoration

| metric                                | no conversion | with conversion |
| ------------------------------------- | ------------- | --------------- |
| eligible windows                      | 1,347         | 859             |
| skipped because `oldScore < 0.35`     | 666           | 666             |
| attempts                              | 681           | 193             |
| successes                             | 530 (77.8%)   | 34 (17.6%)      |
| failures                              | 151           | 159             |
| `oldStrength/newStrength` p50         | 0.818         | 0.775           |
| org multiplier p50                    | 1.000         | 1.000           |
| old score loses (oldScore < newScore) | 681/681       | 193/193         |
| successes at ratio 0.8                | 530           | 34              |

The ratio fix works: `RESTORATION_RATIO=0.8` produces 530 restoration successes without conversion and 34 with conversion. The old score is still below the current score in every attempt, and the org multiplier is neutral (p50 1.000), so the restoration is a pure score contest. The no-conversion success rate (77.8%) is above the spec's 10–50% band and drives the churn; the conversion's 17.6% is inside the band and stable.

### D.4 Autonomy

| metric                                   | no conversion | with conversion |
| ---------------------------------------- | ------------- | --------------- |
| nationalist captures                     | 0             | 0               |
| nationalist concessions                  | 2             | 1               |
| nations ever `nationalist score >= 0.40` | 15            | 17              |
| nations ever nationalist lead >= 0.10    | 7             | 7               |
| max nationalist score                    | 0.465         | 0.614           |
| autonomy grants                          | **1**         | **1**           |

The one grant is **Ligurian Republic** at tick 12: a mercantile→nationalist **concession**, `kind=client`, score 0.4565, metropole weakness true via the `doctrineScore(nationalist) >= 0.40` clause; autonomy granted. The capture-or-concession fix is what makes this fire. Nationalist still never wins a capture (0/0), so the grant is a concession-path event. The 0.40 gate is not the blocker; nationalist capture scarcity is.

### D.5 Rupture

| metric                                        | no conversion   | with conversion |
| --------------------------------------------- | --------------- | --------------- |
| candidates                                    | 13,956          | 26,397          |
| incumbent score min                           | **0.5071**      | **0.5071**      |
| incumbent p25 / p50                           | 0.6477 / 0.6633 | 0.6682 / 0.6808 |
| candidates with `incumbent < 0.50`            | **0**           | **0**           |
| candidates with challenger ≥ incumbent        | **1,931**       | **1,933**       |
| candidates with crisis                        | 13,271 (95.1%)  | 25,611 (97.0%)  |
| ready (incumbent <0.50 + challenger + crisis) | **0**           | **0**           |
| ruptures fired                                | **0**           | **0**           |
| 6C destinations                               | none            | none            |

The mechanical lead fix is working — `RUPTURE_CHALLENGER=0.35` + challenger ≥ incumbent gives 1,931/1,933 eligible leads, and crisis is 95–97%. The remaining blocker is the **incumbent threshold**: the minimum incumbent score is 0.5071, and `RUPTURE_SCORE=0.50` misses it by **0.0071**. No incumbent is below 0.50, so `ready=0`. Raising the threshold to 0.55 (or 0.52 for a minimal tail) should produce the first ruptures; the 6C destinations would be the feasible set of the incumbent doctrine (mercantile → constitutional/absolutist, liberal → constitutional/military, reactionary → absolutist/military/theocratic).

### D.6 Causal chains

**1. France — incumbent suppression + weights.** France remains liberal all century. At 2004: liberal **0.659** (base 0.356 + presence 0.303), reaction **0.313**, mercantile 0.521 (no-conversion: 0.662 / 0.309). The liberal incumbent's idea is exempt from suppression, reaction is suppressed at the normal constitutional rate, and the liberal weight is 1.5 vs reaction 0.5 (reactionary weight also down to 1.2). In the Part C tuned run France was liberal 0.534 vs reaction 0.510; the calibration widens the gap to 0.662 vs 0.309. The state idea is non-reaction and France never transitions.

**2. Bengal — suppression changes the challenger, margin keeps the government.** At 2004: mercantile **0.441**, liberal **0.483**, reaction **0.350**. In Part C (reaction exempt) Bengal was reaction 0.517 vs mercantile 0.441; the incumbent-only suppression cuts reaction to 0.350 and raises liberal to 0.483. The liberal challenger leads mercantile by only 0.041, below the 0.10 capture margin, so Bengal stays mercantile. This is the calibration working as intended: reaction is no longer the automatic challenger; the capital/official bloc's liberal conviction is now the runner-up, and the margin preserves the mercantile government.

**3. Kingdom of Sicily — restoration ratio 0.8 in action.** Sicily: reaction→mercantile concession tick 16 (0.540), mercantile→liberal concession tick 217 (0.610), then restoration at tick 241: old mercantile score 0.562, `oldStrength=0.6715`, `newStrength=0.7827`; at ratio 1.0 the old order loses (0.6715 < 0.7827), at **0.8** it wins (0.6715 > 0.6262) and mercantile restores. A second restoration at tick 385 is a near-tie (0.6803 vs 0.8482×0.8=0.6786) and restores again. This is exactly the restoration mechanic firing, and it is also the source of the no-conversion churn (Sicily has 32 transitions without conversion, 6 with conversion).

A fourth chain, for autonomy: **Ligurian Republic** concedes to nationalist at tick 12 (score 0.4565, client), the `doctrineScore(nationalist) >= 0.40` clause makes the metropole weak, and autonomy is granted. This is the one autonomy grant in both runs.

### D.7 Verdict

- **Idea axis:** the mean falls to **69.18/69.32**, well below the 80 target; reaction adopted falls to 233; non-reaction by idea rises to 99. **PASS on the idea axis.**
- **Mechanical events:** restoration fires (530 / 34), autonomy fires (1), but **rupture is 0** in both runs. The mechanical fixes for rupture are working (`leadOK=1,931/1,933`, crisis 95–97%); only the `RUPTURE_SCORE=0.50` threshold is blocking (minimum incumbent 0.5071, a 0.0071 miss). This is **one missing event**, not a mechanism failure.
- **Stability:** the no-conversion run is unstable (max 32 transitions/nation, 965 returns); the conversion run is stable (max 6, 53 returns) and keeps the idea gain. The conversion run is the recommended configuration.
- **Next single lever:** raise `RUPTURE_SCORE` from 0.50 to **0.55** in the conversion configuration (0.52 is the minimal alternative). Keep the conversion, the calibrated weights/suppression, the tuned base and the other gate constants. The expected result is the first ruptures, with 6C destinations inside the incumbent doctrine's feasible set; if 0.55 over-fires, step back to 0.52.

**SPIKE: TUNE** — the calibration breaks the idea equilibrium (mean 69.2, non-reaction idea 99) and fires restorations and autonomy, with a stable conversion variant; only the rupture threshold remains, and it is a single 0.05 constant step (0.50 → 0.55).

---

## Part E — final calibrated spike: conversion + `RUPTURE_SCORE=0.55`

**Supersedes the Part D verdict.** One 2400-tick run, conversion variant, calibrated weights (reactionary 1.2; theocratic/customary 1.25), incumbent-only suppression, tuned material base, +10 post-capture conversion, floor 0.35, margin 0.10, hold 6, min tick 12, 24/120 cooldowns, consolidation 24, concession 0.30/0.05, `RUPTURE_CHALLENGER=0.35` with `challengerScore >= incumbentScore`, restoration ratio 0.8, autonomy on capture or concession. The only change from Part D is `RUPTURE_SCORE` 0.50 → **0.55**. File: `run-material-tuned-cal-conv-0.35-0.10-r0.55.json`.

### E.1 Ruptures

| metric                | value                        |
| --------------------- | ---------------------------- |
| ruptures              | **6**                        |
| tick range            | **55–64** (1808–1809)        |
| by incumbent doctrine | mercantile **6**             |
| by 6C destination     | constitutional **6**         |
| destination feasible  | **6/6 (`allFeasible=true`)** |
| validator violations  | **0**                        |

All six are mercantile incumbents with a liberal challenger, in a debt + contradiction crisis, with `incumbentScore < 0.55` and `challengerScore >= incumbentScore`:

| tick | nation                | incumbent (mercantile) | challenger (liberal) | crisis               | destination    |
| ---- | --------------------- | ---------------------- | -------------------- | -------------------- | -------------- |
| 55   | Habsburg Monarchy     | 0.509478               | 0.509839             | debt + contradiction | constitutional |
| 55   | Prussia               | 0.509686               | 0.509989             | debt + contradiction | constitutional |
| 57   | Hesse-Kassel          | 0.509871               | 0.509877             | debt + contradiction | constitutional |
| 60   | Denmark–Norway        | 0.509956               | 0.510043             | debt + contradiction | constitutional |
| 62   | Sweden                | 0.510108               | 0.510412             | debt + contradiction | constitutional |
| 64   | Electorate of Bavaria | 0.510246               | 0.510354             | debt + contradiction | constitutional |

The challenger leads are tiny (0.000006–0.000361), so these are near-tie ruptures enabled by the `challengerScore >= incumbentScore` rule, not by a large opposition surge. The 6C destination is always in `FEASIBLE_REGIMES[mercantile] = [constitutional, absolutist]`. The validator checks kind (sovereign), prior capture/concession, 24-month consolidation, feasibility, cooldown and one-transition-per-tick: **0 violations**.

**Persistence caveat:** all six ruptures are followed by restorations within the 24–60 window; the 2004 regime mix is unchanged from the seed (constitutional remains 9, not 15), and the run has 12 reversals <60 months. This is a rupture → counterrevolution cycle, not a durable institutional change. It satisfies the stated “at least one rupture” test; if durable regime change is required, the next lever is the post-rupture restoration window/ratio (or a rupture-specific restoration cooldown), not the rupture trigger.

### E.2 2004 outcome

| metric                      | value                                                                                         |
| --------------------------- | --------------------------------------------------------------------------------------------- |
| idea mean                   | **69.26**                                                                                     |
| reaction adopted / dominant | **233 / 233**                                                                                 |
| non-reaction by idea        | **99**                                                                                        |
| non-reaction by doctrine    | **101**                                                                                       |
| doctrine mix                | reactionary **231**, mercantile **65**, liberal **33**, customary **2**, nationalist **1**    |
| regime mix                  | absolutist 99, communal 134, colonial 84, constitutional 9, plantation 2, theocratic 4 (seed) |
| captures                    | **81**                                                                                        |
| concessions                 | **130**                                                                                       |
| restorations                | **40** (159 failed)                                                                           |
| autonomy grants             | **1**                                                                                         |
| max transitions / nation    | **6**                                                                                         |
| returns to a prior doctrine | 65                                                                                            |
| reversals <60 months        | **12**                                                                                        |
| NaN                         | **0**                                                                                         |
| overlay                     | **3.82 ms/tick**                                                                              |

The idea mean is stable at **69.26** (Part D: 69.32), well below 80. The 99 non-reaction-idea nations are the 65 mercantile + 33 liberal + 1 nationalist governments. The reaction distribution remains bimodal: reaction states near 89–91, the liberal/mercantile bloc near 36–40; the mean is the block average, not a uniform decline.

### E.3 Pass criteria

| criterion                         | measured | pass     |
| --------------------------------- | -------- | -------- |
| idea mean <80                     | 69.26    | ✓        |
| at least one rupture              | 6        | ✓        |
| at least one restoration          | 40       | ✓        |
| at least one autonomy grant       | 1        | ✓        |
| max transitions ≤6                | 6        | ✓        |
| 0 NaN                             | 0        | ✓        |
| 0 cooldown/eligibility violations | 0        | ✓        |
| **overall**                       |          | **PASS** |

### E.4 Rupture/restoration chain

**Habsburg Monarchy, tick 55.** Mercantile incumbent score 0.509478; liberal challenger 0.509839; debt above 2 and an antagonistic contradiction, legitimacy below the crisis thresholds; incumbent below the 0.55 rupture threshold and challenger at/above the incumbent. `pickRegime` chooses constitutional (feasible for mercantile; capital/officials top-2). The regime changes, organisation is recomputed, cooldown is 120 months, and the event is recorded. Within the restoration window the old mercantile order restores (the run has 40 restorations, 36 from mercantile), which is why the final regime mix is unchanged and the reversals counter is 12. This is the intended rupture/counterrevolution cycle firing end to end.

### E.5 Verdict

The final calibration meets every stated pass criterion: idea mean **69.26** (<80), **6 ruptures** (all feasible, 6C constitutional), **40 restorations**, **1 autonomy grant**, max **6** transitions/nation, 0 NaN, and 0 cooldown/eligibility/feasibility violations. The 6 ruptures are near-tie and all are later restored, so the 2004 regime mix is unchanged; this is a residual for the spec (durable rupture would need a post-rupture restoration brake), but it is not a trigger failure. No further base/weight/gate change is required for the pass criteria.

**SPIKE: PASS**

---

## Part F — durable-rupture tune: rupture-specific restoration ratio 1.0

**Supersedes the Part E verdict.** One 2400-tick run, Part E configuration exactly (conversion, calibrated weights 1.2/1.25, incumbent-only suppression, tuned material base, +10 conversion, floor 0.35, margin 0.10, hold 6, min tick 12, 24/120 cooldowns, consolidation 24, concession 0.30/0.05, `RUPTURE_SCORE=0.55`, `RUPTURE_CHALLENGER=0.35` with challenger ≥ incumbent, autonomy on capture/concession). **Only change:** transitions whose cause is `rupture` use `RUPTURE_RESTORATION_RATIO=1.0`; captures and concessions keep 0.8. File: `run-material-tuned-cal-conv-0.35-0.10-r0.55-rr1.0.json`.

### F.1 Ruptures and durability

| metric                | value                 |
| --------------------- | --------------------- |
| ruptures              | **6**                 |
| tick range            | **55–64** (1808–1809) |
| by incumbent doctrine | mercantile **6**      |
| 6C destination        | constitutional **6**  |
| destination feasible  | **6/6**               |
| survive 60 months     | **6/6**               |
| survive to 2004       | **6/6**               |
| restored              | **0**                 |

| tick | nation                | incumbent (mercantile) | challenger (liberal) | oldStrength | newStrength | ratio    | durable 60 / 2004 |
| ---- | --------------------- | ---------------------- | -------------------- | ----------- | ----------- | -------- | ----------------- |
| 55   | Habsburg Monarchy     | 0.509478               | 0.509839             | 0.691252    | 0.691252    | 1.000000 | yes / yes         |
| 55   | Prussia               | 0.509686               | 0.509989             | 0.690868    | 0.690868    | 1.000000 | yes / yes         |
| 57   | Hesse-Kassel          | 0.509871               | 0.509877             | 0.691309    | 0.691309    | 1.000000 | yes / yes         |
| 60   | Denmark–Norway        | 0.509956               | 0.510043             | 0.691354    | 0.691354    | 1.000000 | yes / yes         |
| 62   | Sweden                | 0.510108               | 0.510412             | 0.688484    | 0.688484    | 1.000000 | yes / yes         |
| 64   | Electorate of Bavaria | 0.510246               | 0.510354             | 0.687714    | 0.687714    | 1.000000 | yes / yes         |

The six rupture restorations are **exact ties**: `oldStrength == newStrength` (ratio 1.000000) for every one, because a rupture changes the regime but not the doctrine, so both sides have the same score and the same organisation. At `RESTORATION_RATIO=0.8` the strict `>` succeeds and all six restore (Part E); at the rupture-specific **1.0** the strict `>` fails and all six survive. The later restorations recorded for these nations (ticks 1192–1454) restore to the _same_ constitutional regime and do not undo the rupture; `durable2004=6/6`.

### F.2 2004 outcome

| metric                      | value                                                                                           |
| --------------------------- | ----------------------------------------------------------------------------------------------- |
| idea mean                   | **69.43**                                                                                       |
| reaction adopted / dominant | **233 / 233**                                                                                   |
| non-reaction by idea        | **99**                                                                                          |
| non-reaction by doctrine    | **101**                                                                                         |
| doctrine mix                | reactionary **231**, mercantile **65**, liberal **33**, customary **2**, nationalist **1**      |
| regime mix                  | absolutist **93**, communal 134, colonial 84, **constitutional 15**, plantation 2, theocratic 4 |
| captures                    | **93**                                                                                          |
| concessions                 | **118**                                                                                         |
| restorations                | **34** (165 failed)                                                                             |
| autonomy grants             | **1**                                                                                           |
| max transitions / nation    | **6**                                                                                           |
| returns to a prior doctrine | 59                                                                                              |
| reversals <60 months        | **6**                                                                                           |
| NaN                         | **0**                                                                                           |
| validator violations        | **0**                                                                                           |
| overlay                     | **4.26 ms/tick**                                                                                |

The 6 durable ruptures move six absolutist states to constitutional: absolutist 99 → **93**, constitutional 9 → **15**. No restored rupture appears in the 2004 mix; `restoredRegimes` is empty. The six rupture nations remain mercantile in doctrine, now under constitutional institutions.

The 34 restorations are captures/concessions at ratio 0.8; the six rupture attempts at ratio 1.0 are excluded from that count (they fail by the exact tie). The `successAtRatio 0.8 = 40` counterfactual includes the six; actual restorations are 34. This is the audit trail for the brake.

### F.3 6C destinations and the absence of military/one_party

All six durable ruptures chose **constitutional**. `FEASIBLE_REGIMES[mercantile] = [constitutional, absolutist]`; the capital/officials bloc is top-2, so rule 5 selects constitutional. No `military` state appears because the military destination requires military top-2 and (legitimacy < 35 or coercion ≥ 60), which none of the six met; no `one_party` appears because it requires labour/artisans/peasantry top-2, incumbent score ≥ 0.50 and ruling-bloc organisation ≥ 25, which none met. The 2004 regime mix has **no military and no one_party** states.

### F.4 Pass criteria

| criterion                                     | measured | pass     |
| --------------------------------------------- | -------- | -------- |
| idea mean <80                                 | 69.43    | ✓        |
| at least one rupture                          | 6        | ✓        |
| at least one rupture survives 60 months       | 6/6      | ✓        |
| rupture survives to 2004 (ideal)              | 6/6      | ✓        |
| at least one restoration                      | 34       | ✓        |
| at least one autonomy grant                   | 1        | ✓        |
| max transitions ≤6                            | 6        | ✓        |
| 0 NaN                                         | 0        | ✓        |
| 0 cooldown/eligibility/feasibility violations | 0        | ✓        |
| **overall**                                   |          | **PASS** |

### F.5 Verdict

The rupture-specific restoration ratio 1.0 is the exact, minimal brake: it turns all six rupture restorations from wins at 0.8 into exact ties, so the strict contest fails and all six ruptures survive 60 months and to 2004. The idea mean remains 69.43 (<80), max transitions 6, no NaN, no violations, and the 2004 regime mix gains six constitutional states (absolutist 93, constitutional 15) with no military/one_party. The tune is durable and stable.

**SPIKE: PASS**
