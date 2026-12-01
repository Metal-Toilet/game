# Spec 017 — spec attack report

Status: **Round 1 complete, Round 2 pending** · Date: 2026-11-30 · Spec: `wiki/specs/017-ideas-technology.md`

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

## Round 2

Pending. The revision changes the state score to B-prime, adds reproduction and reaction suppression exemption, changes the tick order, the tech gates and the performance envelope. Round 2 attacks those changes and the resolution of B1–B7.
