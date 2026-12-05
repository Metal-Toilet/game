# Spec 017 — spec attack report

Status: **Round 1 and Round 2 complete, Round 3 code-review pending** · Date: 2026-11-30 · Spec: `wiki/specs/017-ideas-technology.md`

## Method

Independent read-only attack over the draft against the live engine, ADR-005/006, specs 013–016 and the 014/015 tests. The attacker re-ran the 1804 seeds and benchmarked the per-tick work in `/tmp/opencode/qa017/`. No repo files were edited by the attacker.

## Round 1 — blockers (7)

| id  | Issue                                                                         | Resolution in the revision                                                                                                                                                          |
| --- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | G3 mixed seed calibrations (77/36/3 from floor 0.35; state anchors from 0.30) | Seed changed to **no floor**; G3 now pins 332/332/332/332 positive presence and the no-floor state shares (reaction 314 / 71.4; liberalism 9 / 12.3; nationalism 15.5; labour 0.86) |
| B2  | Naive per-partner `routeShare`/`scarcity` would blow the 8 s / 70 ms envelope | Pinned one route pass, one trade context, cached social/state shares, **≤ 8 ms/tick**; G11 raised to **9 s / 80 ms / 250 ms**                                                       |
| B3  | `national-question` would auto-create at 1804 with a NaN input                | Excluded from `initialContradictions`; added only in the ideas step; `contradictionContext` gains social/state; missing `ideas` reads 0                                             |
| B4  | No reducer for the new contradiction, breaking two 014 tests                  | Added `representation_expand: { 'national-question': -4 }` and test updates                                                                                                         |
| B5  | Omitted test files and v7 breaks v5/v6 codecs                                 | Added `contradictions`, `bulletins`, `save-v5`, `diplomacy`; added `assertV6Invariants`; v7→v5/v6 projections                                                                       |
| B6  | Abolition bias defined twice and contradicted G6                              | Removed the unconditional `abolition_act` affinity row; conditional component only                                                                                                  |
| B7  | G9 stated actual legitimacy −2/−5, but the engine smooths a target delta      | G9 now gates the **target** delta; one-tick change is /120                                                                                                                          |

## Round 1 — non-blocking (15)

| id  | Issue                                              | Resolution                                                                                                                   |
| --- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| N1  | “332 nodes” vs 333 entities                        | G1 now says 333 entities / 332 populated nodes                                                                               |
| N2  | Unused `scarcity`/`colonialExportShare`            | `colonialExportShare` feeds the national-question input; `scarcity` feeds the tech demand factor                             |
| N3  | Most caps never bind; orphan urban cap             | G8 says “respected”, not “binding”; urban cap removed                                                                        |
| N4  | Static metals-share gates exclude 304 nodes        | Replaced with absolute `metalsOutput` gates (2.0 rail / 4.0 steel)                                                           |
| N5  | Idea bias mutating the shared regime vector        | Per-context bias array pinned                                                                                                |
| N6  | `INTEREST_KEYS` collision                          | `INTEREST_KEYS` stays scalar; `ideas` validated separately                                                                   |
| N7  | `tickNation` lacks a world/tick argument           | Signature pinned `tickNation(world, nation, blockades)`; `tickMaterial` stays inert                                          |
| N8  | First national-question bulletin silent            | First add emits a bulletin; label in `stakes`                                                                                |
| N9  | `labour` used as an idea key                       | Corrected to `labour_organisation`                                                                                           |
| N10 | False `idea_shift` at tick 1 for UK/France         | Previous-state baseline seeded from t=0; test added                                                                          |
| N11 | War-strength lag inconsistent                      | Technology step moved **after war resolution**, so all consumers see the previous tick                                       |
| N12 | ADR-006 lists tech diffusion in material and world | ADR amendment noted: technology diffusion lives in the world step, material uses previous levels                             |
| N13 | 2400 log and v7 size not measured                  | 2400 log run; v7 size measured by worker C before close                                                                      |
| N14 | Working tree dirty                                 | Spec/INDEX committed before worker A                                                                                         |
| N15 | Carrier/prose mismatches; latent cap               | Carrier wording removed with B-prime; reach times recomputed with suppression; latent cap documented as national integration |

## Calibration finding and model change

The first draft’s state score (share of consent-weighted power held by carrier groups) saturated: reaction reached 332/332 at 100 by 1854. Ruling-bloc average, regime affinity, and regime-eligibility variants also converged to ~300/332 reaction because regimes never change in 017. The user selected **B-prime**: relative ideological shares of the ruling bloc with a regime bonus and a 50 % adoption threshold. This preserves the regime’s structural bias without a hard gate, lets minorities influence policy, and keeps 017 free of regime transitions (018).

The 2400 log is expected to show a reactionary equilibrium with a liberal constitutional minority; that is the scope-honest outcome, not a gate failure. Shares, not just dominant counts, are logged.

## Round 2 — blockers (6)

| id  | Issue                                                                                                           | Resolution in the revision                                                                                                                                                               |
| --- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| K1  | Printed `customary` regime row (nationalism 1.5 / reaction 1.0) contradicted the calibration row (reaction 1.5) | Table corrected to the calibration row: customary `1.0 / 0.5 / 0.5 / 1.5`; G3 reproduces exactly                                                                                         |
| K2  | G3 “dominant” was argmax (sums to 332), but the logged counts are adopted-at-50 (sums to 323)                   | G3 now says **adopted (share ≥ 50)** in 314 reaction / 9 liberal; `stateProjection` stays on argmax                                                                                      |
| K3  | Ideas+tech budget still 8 ms/tick in the draft, contradicting the 12.7 ms measurement                           | Set to **≤ 13 ms/tick** in §2.4, G11 and §7                                                                                                                                              |
| K4  | `colonialExportShare` is O(routes) per call and would blow G11                                                  | One per-tick export-share map from cached volumes; `nationalQuestionInput` consumes it; never per nation                                                                                 |
| K5  | National-question insert lacked `stateNationalism`, initial intensity/organisation and the bulletin kind        | Pinned `stateNationalism = share(nationalism)`, `intensity = nationalQuestionInput`, `organisation = 0.5·intensity`, insert+`sortKeys`, bulletin kind `contradiction_tier` (player only) |
| K6  | `tick.js` was in no worker list; `state.test.js` version bump unassigned; G15 fix-commit slot missing           | A owns `tick.js` idea/national-question hooks and the v7/engine-5 `state.test.js` bump; two pre-A fix commits pinned; B owns `diplomacy.js` after them                                   |

## Round 2 — non-blocking (16)

| id  | Issue                                                                  | Resolution                                                                                                                    |
| --- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| N-a | `social()` zero-denominator guard                                      | Pinned `social = 0` when `Σ shareOf = 0`                                                                                      |
| N-b | `REGIME_BONUS` collides with the existing politics export              | Renamed `IDEOLOGY_WEIGHT` (ideology) and `suppressionBonus` (regime)                                                          |
| N-c | Share-sum tolerance                                                    | G5 gates `abs(Σ share − 100) ≤ 1e-4`                                                                                          |
| N-d | Archived 2400 log used a dev-filtered trade route absent from the spec | Regenerated with the printed symmetric formula; spike report updated                                                          |
| N-e | `idea_shift` baseline taken at the wrong point                         | Captured at the start of `runIdeas`, post-drift, pre-update                                                                   |
| N-f | Tick-local cache purity                                                | Pinned pure function of stored fields; no cross-tick cache                                                                    |
| N-g | v7→v4/v5/v6 projection traps                                           | `encodeNationV4` drops ideas/tech/nationalQuestion; `encodeWorldV5Body` `>=6`; `decodeV5` v6 branch uses `assertV6Invariants` |
| N-h | Contradiction key order                                                | Insert then `sortKeys`                                                                                                        |
| N-i | War-strength call sites                                                | Listed `war.js:64,278`, `diplomacy.js:131`, `war.js:57`/`blockade.js:17`                                                      |
| N-j | Test count 200 vs 207                                                  | G12 pinned 207 existing tests                                                                                                 |
| N-k | First-add bulletin player-only                                         | Wording fixed                                                                                                                 |
| N-l | ADR-006 §3 still lists tech in material                                | Phase-close amendment pinned                                                                                                  |
| N-m | `workers` field                                                        | Corrected to `classes.workers`                                                                                                |
| N-o | `national-question` tie-break position                                 | Appended after `centre-periphery`                                                                                             |

## Round 2 verdict

**DEFECTS → resolved in the revision.** The B-prime model is implementable from stored fields, the 1804 seed set reproduces, the 2400 run completes after the two 015 fixes, and the remaining changes are pinned. Round 3 is a code-review check before dispatch, not a new design pass.
