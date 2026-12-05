# Evidence index

| Evidence                           | Spec / decision | What it establishes                                                      |
| ---------------------------------- | --------------- | ------------------------------------------------------------------------ |
| `001-color-audit-REPORT.md`        | spec 002        | Measured colour/legend mismatch, hash-noise scales, blockiness           |
| `002-phase3-review-REPORT.md`      | spec 002        | Independent review that found the W/H wrap-period defect                 |
| `003-final-verification-REPORT.md` | spec 002        | Post-fix verification of the 2W×2H rotation lattice                      |
| `004-border-comparison.{json,md}`  | specs 009/010   | Cliopatria/OHM IoU audit + round-3b adjudications                        |
| `011-spec-attack-REPORT.md`        | spec 011        | Five-round spec-attack history; SOUND verdict and measured grid anchors  |
| `011-phase-close-REPORT.md`        | spec 011        | Phase-close G1–G6 verdicts, 17-test pipeline, timings, byte/md5 anchors  |
| `012-phase-close-REPORT.md`        | spec 012        | Cache/harness/test-split gates and before/after timings                  |
| `013-spec-attack-REPORT.md`        | spec 013        | Five-round attack history; SOUND verdict and engine anchors              |
| `013-phase-close-REPORT.md`        | spec 013        | G1–G9 verdicts, 34 engine + 17 Playwright tests, artifact/timing anchors |
| `tiling-test.cjs`                  | ADR-001         | Numeric proof of the parity-rotation tiling lattice                      |

Specs **003, 005–010** have no separate archived verdict file; their verdicts live in the spec status headers and the session record. Specs 007–010 are summarised in `wiki/HANDOFF.md` and `wiki/goals.md`. New phases should archive `wiki/evidence/NNN-<round>-REPORT.md` at phase close.

Screenshots and logs referenced inside these reports lived under `/tmp/opencode/` (volatile across reboots); the key numbers are quoted within the reports themselves.

| 014 | interests-cabinets | spec-attack + phase close | 19 defects amended; 120 engine tests; G1–G12 green |
| 015 | security-coupling | pre-dispatch spike | 121 adjacency pairs, 6 KB artifact, 6 corrections applied |
| 015 | security-coupling | phase close | CLEAN; G1–G11; 159 engine + 17 Playwright; v5 1.17/1.23 MB; amendments listed |
| 016 | trade-blockade | pre-dispatch spike | ν 2.0 rejected (13.27× world output); 1,965 pairs / 7,346 triples; tariff scale 0.10; unrest channel corrected |
| 016 | trade-blockade | spec attack | two rounds, 12 blockers + 19 non-blocking, all resolved |
| 016 | trade-blockade | phase close | CLEAN; G1–G12; 199 engine + 17 Playwright; v6 1.34/1.41 MB |
| 017 | ideas-technology | spike | B-prime 1804 anchors; reactionary 2400 equilibrium; 3C 42/42; save 1.61 MB @2004 |
| 017 | ideas-technology | spec attack | two rounds, 7 + 6 blockers and 15 + 16 non-blocking, all resolved |
| 017 | ideas-technology | phase close | CLEAN; G1–G15; full engine + 17 Playwright; v7 save 1.61 MB |
