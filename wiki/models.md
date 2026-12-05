# Models log (session-start routing)

Ritual: ONE models-catalog check at session start; record here only when routing changes.

## 2026-11-26 verdicts

- **Default — all roles incl. orchestration:** `opencode/deepseek-v4.1-flash-free` ($0). Validated in production this session (Phase-1 data transcription, Phase-2 frontend implementation, fix round, independent verification). Paid fallback `opencode-go/deepseek-v4.1-flash` ($0.15/$0.60) only if the free endpoint is unavailable.
- **Build rule:** DeepSeek Flash in ~100% of cases. GLM or other models only if demonstrably insufficient — confirm with the user first.
- **Escalators (ASK USER FIRST):** `deepseek-v4-pro` ($0.66/$1.98), `glm-5.3` full ($1.40/$4.40 opencode-go). Note: GLM-5.3-Flash is $0 via `nvidia/z-ai/glm-5.3-flash`, but per policy build stays on DeepSeek.
- **Trial pool (evaluated 2026-11-26):** `nvidia/z-ai/glm-5.3-flash`, `opencode-go/hungerg-free`, `opencode-go/beam-free`, `nvidia/stepfun-ai/step-5-preview`.
- **Trial protocol (historical 2026-11-26 snapshot, pre-Poland-removal):** one pinned micro-task — parse `WORLD.countries` kinds histogram from `src/world-data.js`, write JSON to `/tmp/opencode/trials/<slug>.json`, reply in EXACTLY two lines, nothing else. Ground truth then: sovereign 113, colony 34, vassal 22, client 14, tributary 8, company 5, contested 5, partitioned 3, unexplored 1 = 205. **Current ground truth is 204 with partitioned 2.** Scored on correctness, format adherence, brevity, scope discipline.

## Routing log

- **2026-11-26 ~15:20 — free endpoint capped.** `opencode/deepseek-v4.1-flash-free` returned "Free usage limit reached". Per constitution §2 the fallback is `opencode-go/deepseek-v4.1-flash` (paid, $0.15/$0.60) until the free endpoint recovers.
- **2026-11-27 — current working route.** Multi-file implementation/verification runs on paid `opencode-go/deepseek-v4.1-flash`. HungerG completed the border-core work accurately but repeatedly hit its 100-step cap before pipeline/cleanup; it is approved for bounded low-step tasks, not multi-file phases. Re-check the free endpoint at a new session start; announce any model switch.

- **2026-11-27 ~22:30 — free endpoint capped mid-spec-014.** Worker B (`ses_ddfd49286ffe...`) died with "Free usage limit reached" after writing 5 engine modules. Resumed the same session on paid `opencode-go/deepseek-v4.1-flash` (constitution §2 fallback). Part A ran free and passed 66/66; no duplicate runs were made.

- **2026-11-28 — free endpoint capped again (spec 015 part A).** Worker A died before writing any file; resumed the same session on paid `opencode-go/deepseek-v4.1-flash`. Free route is no longer reliable for multi-file dispatches; paid Flash is the working default until re-tested.

## Trial results (2026-11-26)

| Model                               | Cost | Correct (vs ground truth)               | Reply format                                                               | Scratch file    | Verdict                                                                     |
| ----------------------------------- | ---- | --------------------------------------- | -------------------------------------------------------------------------- | --------------- | --------------------------------------------------------------------------- |
| `opencode/deepseek-v4.1-flash-free` | $0   | ✅ exact (113/34/22/14/8/5/5/3/1 = 205) | ✅ exact 2 lines, zero padding                                             | ✅              | **PASS 10/10** — default confirmed, free endpoint healthy                   |
| `opencode-go/hungerg-free`          | $0   | ✅ exact                                | ✅ exact 2 lines                                                           | ✅ compact JSON | **PASS 10/10** — approved as build-model alternate per constitution 2a      |
| `opencode-go/beam-free`             | $0   | ✅ exact                                | ✅ exact 2 lines                                                           | ✅              | **PASS 10/10** — approved as build-model alternate                          |
| `nvidia/z-ai/glm-5.3-flash`         | $0   | ✅ exact                                | ✅ exact 2 lines                                                           | ✅              | **PASS 10/10** — approved for any role (policy: build stays DeepSeek-first) |
| `nvidia/stepfun-ai/step-5-preview`  | $0   | ✅ exact values                         | ⚠️ 1 deviation — swapped `company`/`contested` field order vs pinned order | ✅              | **PASS 9/10** — usable, not promoted                                        |

**Routing after trials:** default build/worker stays `opencode/deepseek-v4.1-flash-free`; first alternates `hungerg-free` then `beam-free` (both perfect on this gate); `glm-5.3-flash` free for any role; `step-5-preview` usable but unpromoted.

**Caveat (recorded honestly):** this micro-task validates availability, correctness, instruction adherence, concision, and scoped file writes — not deep multi-file implementation. Promotion to _default_ build model would warrant one larger gated probe (a small pinned feature with the tester loop) before switching `worker`'s pinned model.

## Speed fallback (constitution 2b)

If a free-model task runs **> 1.5×** the paid-endpoint (`opencode-go/deepseek-v4.1-flash`) wall-clock baseline for its task class, revert that task and subsequent runs of the class to the paid endpoint. Per-dispatch override: launch the agent with `model: opencode-go/deepseek-v4.1-flash`. Never run a free and a paid attempt in parallel.

| Task class                                      | Baseline (paid flash) | 1.5× trigger | Basis                                            |
| ----------------------------------------------- | --------------------- | ------------ | ------------------------------------------------ |
| Micro-task / trial / probe                      | ~3 min                | 4.5 min      | 5 trials completed in ~1–3 min each (2026-11-26) |
| Data/script task (one file, gated)              | ~10 min               | 15 min       | Phase-1 region-field round, 2026-11-26           |
| Single-module frontend phase                    | ~25 min               | 37.5 min     | Phase-2 frontend round, 2026-11-26               |
| Full verification phase (`npm run verify` + QA) | ~4.6 min              | ~6.9 min     | spec 011: 17 tests 4.0 min + built QA 34.3 s     |
| Targeted Playwright suite                       | ~1 min                | 1.5 min      | map 4 tests 51.3 s; state 3 tests ~21 s          |
| Grid Playwright suite (2 tests)                 | ~1.4 min              | ~2.1 min     | spec 011 G2/G3 1.0–1.4 min                       |
| Full build + smoke (`test:offline`)             | ~1 min                | 1.5 min      | cached world generation + build/smoke            |

Initial values are **rough estimates** from the 2026-11-26 session (session logs didn't expose per-session durations); the first measured paid run of a class replaces its baseline. `worker`/`tester` are step-capped (100/60) as the structural guard against runaway loops.

## Routing log — 2026-11-28 (spec 015)

- Session ran on paid `opencode-go/deepseek-v4.1-flash` (free endpoint capped at session start per the 2026-11-27 line).
- Tester dispatch on the free default failed with "Free usage limit reached"; re-dispatched the same brief on paid flash (documented fallback, not an escalation).
- 015 implementation + phase close total ≈ 2 h wall clock; full engine suite 9.2 min (159 gates) is the new `npm run test:engine` baseline for this repo.

## Routing log — 2026-11-28 (spec 016)

- Free endpoint `opencode/deepseek-v4.1-flash-free` was listed active at session start and passed the spec-attack dispatches, but failed the first worker dispatch with "Free usage limit reached" (third session in a row).
- Spec 016 worker A re-dispatched on paid `opencode-go/deepseek-v4.1-flash` (documented fallback per constitution 2b). No escalation.
- Spec attacks (rounds 1–2) ran on the paid endpoint for the same reason; both completed with full evidence.

## Routing log — 2026-12-05 (spec 017)

- Spec attacks and workers A/B ran on the paid `opencode-go/deepseek-v4.1-flash`; worker C hit "Free usage limit reached" and was continued on the paid endpoint (documented fallback, no escalation).
- The repeated session restarts were kernel OOM kills, not model failures: LibreWolf (~1.5 GB) plus a save test that deep-compared two 333-nation worlds drove one Node process to 4.1 GB RSS.
- New operational baseline: one heavy process at a time, `NODE_OPTIONS=--max-old-space-size=768`, save tests compare encoded bytes, and the engine suite is **240 tests / ≈22 min**. Full suite ran green once under these controls.
