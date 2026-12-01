# Spec 017 — pre-dispatch spike report

Status: **spikes complete, duplicate-war fix in progress** · Date: 2026-11-30 · Spec: `wiki/specs/017-ideas-technology.md`

All scripts live in `/tmp/opencode/qa017/`; they run against the live engine and do not modify repo state.

## 1. 1804 seed and state anchors

Model B-prime, no seed floor, reaction exempt from suppression, regime-bonus reproduction.

| Measure                     | Result                                                   |
| --------------------------- | -------------------------------------------------------- |
| populated trade nodes       | 332 (333 entities)                                       |
| positive per-group presence | 332 nations for every idea (latent carriers at floor 10) |
| social adoption (≥40)       | nationalism 3; liberalism 0; labour 0; reaction 0        |
| state shares: reaction      | dominant 314, mean **71.384504**                         |
| state shares: liberalism    | dominant 9, mean **12.255317**                           |
| state shares: nationalism   | mean **15.503966**, no dominant                          |
| state shares: labour        | mean **0.856214**, no dominant                           |
| UK / France                 | liberal share dominant                                   |
| Russia / Qing / Haiti       | reaction share dominant                                  |

Scripts: `poscounts-nofloor.mjs`, `calib2400i.mjs` (t=0 log).

## 2. 2400-tick logged trajectory (B-prime)

Spec-pinned model (B-prime, symmetric trade, reaction exempt, regime-scaled reproduction, no seed floor).

| Year | Reaction adopted / mean share | Liberal adopted / mean | Nationalist mean | Labour mean |
| ---- | ----------------------------- | ---------------------- | ---------------- | ----------- |
| 1804 | 314 / 71.38                   | 9 / 12.26              | 15.50            | 0.86        |
| 1854 | 323 / 86.21                   | 9 / 7.26               | 6.01             | 0.52        |
| 1954 | 323 / 86.77                   | 7 / 6.55               | 5.76             | 0.92        |
| 2004 | 323 / 86.81                   | 7 / 6.59               | 5.59             | 1.01        |

Technology at 2004 (gate count / mean level): rail 28 / 0.0843, steamship 37 / 0.1053, telegraph 17 / 0.0382, mass press 31 / 0.0932, steel 2 / 0.0060, chemicals 29 / 0.0867, electrification 2 / 0.0053, oil 1 / 0.0030. Final: `nan 0`, `debtOver 0`, tick 2400, year 2004. Social nationalism reaches ≥40 in 3 nations at t=0 and 0 later; the national-question counter is logged, not gated.

**Reading:** the world-system converges to a reactionary equilibrium because 181 of 332 states start reactionary and regimes never change in 017. B-prime keeps a liberal constitutional minority and meaningful liberal/nationalist/labour shares (≈14 % combined at 2004), so ideas influence policy without capturing most states. This is the scope-honest outcome; regime transitions are 018. Shares are logged, not gated.

## 3. 3C stored-access spike

Scratch copy `/tmp/opencode/qa017/access-spike` with `voteFor` reading stored access:

- `node --test` on `interests`, `cabinet`, `diplomacy`, `world`: **42 tests, 42 pass, 0 fail**.
- `representation_expand` on the UK: labour vote +0.009855, peasantry +0.004879, artisans +0.008560; stored access 0.20/0.10/0.30 vs baseline 0.15/0.05/0.25.

The change is discriminating and does not move the targeted anchors.

## 4. Duplicate-`atWar` bug

A plain 2400-tick run with `assertInvariants` every 120 ticks fails at **tick 720** (`atWar pair Martinique/Regency of Tunis belongs to 2 wars`), again at 840 (`Brazil/Berbice–Demerara–Essequibo is not flagged atWar`) and at 2040 (`New Granada/Portuguese Angola`). No 017 code is involved. A generic `callUpAllies` guard plus a regression test is being committed separately as `fix(015): prevent duplicate atWar call-up`; the fixed 2400 run must complete before phase close.

## 5. Performance risk

The attack measured the 100-tick baseline at 6.95 s and an optimised ideas pass at 12.7 ms/tick; naive `routeShare`/`scarcity` calls are 100× over budget. The spec pins one route pass, one trade context, cached social/state shares, and an ideas+tech budget of **≤ 13 ms/tick**. G11 is raised to **9 s / 80 ms p95 / 250 ms**; the 8 s / 70 ms envelope would be marginal once ideas and technology run every tick.

## 6. Save projection

v6 @2004 is 1,409,140 B; sparse interest ideas ≈100 KB, tech ≈25 KB; projected v7 ≈1.55 MB against the 2 MB gate. Worker C measures the actual `encodeV7` size before phase close.

## Verdict

The B-prime model, 3C access change, technology seed set and save projection are measured. The duplicate-war bug is the only blocking code issue outside 017; its fix is in progress. The 2400 log is a reactionary equilibrium with a liberal minority, as expected from 017’s scope.
