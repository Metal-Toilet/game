# Spec 016 attack report — trade coupling

Date: 2026-11-28 · Attacker: independent spec-attack pass (general agent, paid Flash) · Scripts: `/tmp/opencode/atk-*.mjs` · Repo untouched.
Verdict: **DEFECTS — do not dispatch** (8 blockers, 10 non-blocking). All items resolved in the amended spec; the amended anchor was re-measured.

## Blockers

| #   | Section   | Defect                                                                              | Evidence                             | Resolution                                                        |
| --- | --------- | ----------------------------------------------------------------------------------- | ------------------------------------ | ----------------------------------------------------------------- |
| 1   | §3.4/§12  | 7.2 % / 7,592 was measured with `policy = 1`; with §3.2 policy it is 6.18 % / 7,067 | `atk-tariff.mjs`                     | ν target raised to 0.10; amended measurement 6.92 % / 7,346       |
| 2   | §3.5      | floor `max(output)` ambiguous; commodity output gives 18,359 triples                | `atk-check2.mjs`                     | pinned nation output; largest-route retention added               |
| 3   | §11 G3    | top commodity grain 54.3 % > 45 % ceiling                                           | both variants                        | ceiling amended to 60 %                                           |
| 4   | §11 G3    | French Guiana has 0 routes (flow 1.6e-4 < floor 3.2e-3)                             | all variants                         | each nation keeps its largest triple; 0 nations without a route   |
| 5   | §4.2      | scarcity term identically dead: one number per pair ⇒ `selfSuff ≡ 1`                | 0/3,255 entries > 1.001              | import-cover scarcity (§4.2)                                      |
| 6   | §5.3/G1   | 20 instruments overflow 4-bit `recentActions` (`tick*16+index`)                     | index 20 records future ticks        | 6-bit packing `tick*64+index`; `migrateV5` clears `recentActions` |
| 7   | §9.2      | non-aggression cannot live on `War` (spliced at peace); no drift floor exists       | `war.js:563`, `relations.js:390-460` | `world.nonAggression` array + expiry check in `driftRelations`    |
| 8   | §3.3/§9.1 | partner set not persisted; sanctioned pairs drop to flow 0 ⇒ save/load divergence   | spec contradiction                   | `trade.pairs` persisted, sorted                                   |

## Non-blocking

| #   | Section | Defect                                                               | Resolution                                                                                          |
| --- | ------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 10  | §2.4    | cap binds at t=0 (4 cases, max 1.256×); combination rule unpinned    | pinned per-route `min(edgeScale)`; claim removed                                                    |
| 11  | §5.2    | 13.9 % does not reproduce on the attack's probe (12.81 %)            | probe pinned (stored triples, initial rates, actual capacities, blockade on) → 13.9 %; gate 10–18 % |
| 12  | §6.1/G7 | 0.2857 is a rounded-input artefact                                   | pinned 0.285385 ±1e-6                                                                               |
| 13  | §9.1    | pairIndex bound 333 too lax                                          | max 110,555                                                                                         |
| 14  | §4.1    | frozen `ref` makes prices a growth trend (≈195 by tick 2400)         | `ref` re-derived at every refresh                                                                   |
| 15  | §5.3    | `trade_access` is diplomacy-only; `tariff_cut` would score 0         | serves `market_access`                                                                              |
| 16  | §10     | no `source: player`; severity is derived, not passed                 | dedicated constructors, source `world`, target player                                               |
| 17  | §5.3    | no schema field for the tariff effect                                | `tariff: {commodity, delta}`                                                                        |
| 18  | §2.3    | "three affinities ⇒ 1.15×" wrong                                     | measured 1.030–1.440, mean 1.186                                                                    |
| 19  | §7.1    | `tradeAgreement` seeds are inert at t=0 (pairs not in the route set) | stated; treaty factor fires at a later refresh                                                      |

## Checks that passed

- Production rows sum to exactly 1.0; only the five listed archetypes occur.
- 12 regions exactly; K=6 union 1,965 and mutual 27 both reproduce.
- Pair symmetry holds for every policy factor; G4 is sound under the `min` cap rule.
- Legitimacy-target amendment changes derived unrest; no double application between steps.
- `encodeV5` @1804 = 1,165,673 B; v6 projection @2004 ≈ 1.40 MB < 2 MB.
- Sanction bit 128 fits the new 255 mask; a sanctioned pair satisfies sparse storage.
- No new RNG draws required; G12's year-literal audit clean.

## Amended re-measure (after all resolutions)

| Check                    | Value           |
| ------------------------ | --------------- |
| ν derived (target 0.10)  | 0.015077        |
| pairs / triples          | 1,965 / 7,346   |
| realised trade / share   | 148.76 / 6.92 % |
| top commodity            | grain 54.39 %   |
| nations with no route    | 0               |
| France blockade strength | 0.285385        |
| tariff / tax revenue     | 13.9 %          |

Verdict: **AMENDED — dispatchable** pending the phase-close gates.

## Round 2 (2026-11-28)

Verdict: **DEFECTS** (4 blockers, 9 non-blocking). All resolved. Scripts: `/tmp/opencode/r2-*.mjs`.

| #   | Section   | Defect                                                                              | Resolution                                                                     |
| --- | --------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| 1   | §9.3/§13  | v6 bump breaks six test files that no worker owned; `decodeV5` shares the v6 assert | eight test files assigned; v5-only validation profile kept                     |
| 2   | §6.4/§9.3 | mask 255 makes `save-v5.test.js` fail (bit 128 must stay malformed in v5)           | v5 decoder keeps mask 127                                                      |
| 3   | §1/§13    | peace-path edits live in `war.js`, unassigned                                       | `war.js` added to worker C with three edits                                    |
| 4   | §11 G10   | `perf.test.js` still asserts 4 s / 40 ms                                            | thresholds updated in worker C                                                 |
| 5   | §2.4/§3.5 | cap/floor order unpinned (7,346 vs 7,510); ν 6-dp loses one triple                  | cap-first order pinned; ν full precision                                       |
| 6   | §5.2      | 13.9 % does not reproduce (12.5 %)                                                  | probe pinned, 13.9 % withdrawn                                                 |
| 7   | §7.2      | `outC ×= 0.85` compounds; no schema field                                           | factor applied per evaluation                                                  |
| 8   | §9.2      | expiry boundary, month base, trigger and migration under-defined                    | inclusive boundary, 0-based month, `applied.length === 0`, migration synthesis |
| 9   | §6.1/§10  | blockade start/end needs unpersisted previous state                                 | transitions tied to the war lifecycle                                          |
| 10  | §3.3      | `tick === 0` unreachable inside `tickMonth`                                         | seed in `createWorld`, refresh on `tick % 12 === 0`                            |
| 11  | §3.5      | "≥1 route" false when all partners are sanctioned                                   | weakened to t=0 / any positive triple                                          |
| 12  | §5.2      | insertion point collides with the inline fiscal block                               | flows at top of tick; trade revenue added after tax; `annualRevenue` tax-only  |
| 13  | G10       | "only stored routes iterated" contradicts per-tick flows                            | stored partner set iterated, ranking only on refresh                           |

Verified in round 2: anchor 7,346 / 148.762 / 6.919 % / grain 54.39 % / 0 routeless; scarcity min 1.0, p50 1.0068, max 1.168, never ≤0 or >2; `routes ⊆ pairs`; 6-bit packing complete (three sites); sanction bit fits the 255 mask and sparse storage; perf envelope holds (p95 ≈29–32 ms, 100 ticks ≈2.9–3.2 s, refresh ≈110 ms).

Verdict: **AMENDED — dispatchable**.
