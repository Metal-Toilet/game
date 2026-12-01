# Spec 012 — phase-close report

Repo `/home/henry/sheets` · 2026-11-27 · independent tester (read-only)

## Gate results

| Gate                         | Measured                                                                                                                                                                 | Result                        |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- |
| G1 forced rebuild            | 38.18 s; `relief: cache miss (forced)`; 13,742 cells / 5 buckets / 147 features                                                                                          | PASS                          |
| G1 cache hit                 | 0.66 s; `relief: cache hit`                                                                                                                                              | PASS                          |
| G1 identity                  | force vs hit byte-identical; md5 `b2b81a418b306044c7cdabfaf61456f2`, 755,482 B                                                                                           | PASS                          |
| G1 cache validation          | schema/key/required fields; absent/truncated/wrong-key/missing-field all recompute (worker A evidence)                                                                   | PASS                          |
| G1 atomic writes             | unique `.<pid>.tmp` + rename for cache and `src/world-data.js`                                                                                                           | PASS                          |
| G2 static/dynamic split      | political edit = hit; ridge edit = miss; compare-borders still reports 204/129                                                                                           | PASS                          |
| G3 QA harness                | built-dist smoke 6/6, exit 0, 11.06 s wall / 9.94 s report; `file://` artifact; no page errors                                                                           | PASS                          |
| G3 setView on built artifact | region [-5,42,10,52], zoom 2.5 → view {x:786.3,y:359.3,w:260,h:132}; screenshot captured                                                                                 | PASS                          |
| G4 full pipeline             | `npm run verify` exit 0, 141.47 s; 15/15 tests; test:offline 0 external requests                                                                                         | PASS                          |
| G4 targeted map suite        | 4 passed, 51.3 s (52.91 s wall)                                                                                                                                          | PASS                          |
| G5 protocol/docs             | fast loop, one-time phase close, scope discipline, risk-based attack, fresh-session rule present                                                                         | PASS after AGENTS wording fix |
| G6 artifact/regressions      | post-cleanup published == dist (md5 `27f36580d8977d589c4fa862af985060`, 855,441 B, fresh); 204 polities; 8 modes; land clip present; references unbundled; 0 page errors | PASS                          |
| G7 timings                   | see below                                                                                                                                                                | PASS                          |

## Before → after

| Operation                               | Before             | Now                               |
| --------------------------------------- | ------------------ | --------------------------------- |
| World generation after a political edit | ~38.2 s every run  | **0.66 s** cache hit              |
| Relief-input change / forced rebuild    | ~38.2 s            | **38.18 s**                       |
| Built-artifact QA                       | manual scripts     | **9.94 s** reusable harness (6/6) |
| Map test scope                          | 15 tests / 132 s   | **4 tests / 51.3 s**              |
| Full phase close                        | repeated per round | **141.47 s once**                 |

Worker C's separate suite timings: map 4/62.38 s, shell 8/119.40 s, state 3/35.99 s (independent runs); combined 15/139.88 s.

## Issues found and resolved in the trivial cleanup round

1. AGENTS.md phase-close clause said `verify + build` (double build) — corrected to `verify` (already builds) + built-artifact QA.
2. Dead `.group-border` CSS rule shipped with no element — removed; artifact refreshed.

## Evidence

- Logs: `/tmp/opencode/qa-phase-close/{force,hit,verify,qa-smoke,qa-view,test-map}.log`
- Smoke: `/tmp/opencode/qa/2026-11-27T17-54-32-030Z-44e6ad/report.md`
- Built setView: `/tmp/opencode/qa/2026-11-27T17-54-48-390Z-8ec5c6/01-setview-france.png`
- No servers left running.

**Verdict: all measured gates G1–G7 PASS; two trivial cleanup issues resolved separately.**
