# Spec 011 — spec-attack report

**Date:** 2026-11-27 · **Spec:** `wiki/specs/011-grid-ownership-layer.md` · **Attacker role:** `general` fallback (no dedicated spec-attack agent type) · **Model:** `opencode-go/deepseek-v4.1-flash`

## Verdict history

| Round                     | Verdict   | Findings                                                                                                                                                                                  |
| ------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Initial historical attack | NOT SOUND | 14 blockers; led to the owner-id/palette redesign                                                                                                                                         |
| Re-attack 1               | NOT SOUND | 10 blockers: raster unit, rasterizer/dependency, political visibility/gradient, event target, sea/unowned, capital exception, coverage, PNG encoding/size, projection API, tooling        |
| Re-attack 2               | NOT SOUND | 7 blockers: offshore Tripoli; floor-sampled capitals; all-unowned random interiors; border-rule/PNG-size mismatch; missing G4 hooks; vacuous seam definition; cache-vs-raster determinism |
| Re-attack 3               | NOT SOUND | 2 blockers: x content edges have no land-land pairs; Comanchería is a nation, not a polity                                                                                                |
| Re-attack 4               | NOT SOUND | 1 blocker: 234/82 seam counts omitted the 1-px x-erosion condition                                                                                                                        |
| Re-attack 5               | **SOUND** | exact erosion formula, 234/82 parity pairs, per-channel mean/max confirmed                                                                                                                |

## Measured anchors

| Measure                     |                        Result |
| --------------------------- | ----------------------------: |
| Raster                      |       1500×760 = 1,140,000 px |
| Raw / closed land           |       262,528 / 262,567 (+39) |
| Raw-vs-closed IoU           |                  0.9998514665 |
| Owned / unowned closed land |              181,741 / 80,826 |
| Visible polity owners       |                       195/204 |
| Owner PNG                   |         197 entries, 22,896 B |
| Political PNG               |          66 entries, 17,858 B |
| Combined base64             |                         53 KB |
| Owned-only border share     |            4,866 px / 2.6774% |
| Tripoli inland probe        | (844,421), land, owner id 130 |
| Direct capitals             |                         12/14 |
| Constantinople fallback     |                   (-1,0), d=1 |
| Batavia fallback            |                 (+1,+1), d=√2 |
| Y-wrap parity pairs         |           234 top / 82 bottom |
| Chromium raster passes      |                        2.70 s |
| Palette owner decode        |                  43 ms median |

Harnesses: `/tmp/opencode/grid-pin/palette-check.mjs`, `/tmp/opencode/grid-attack/`; volatile screenshots/logs are not required for these numeric anchors.

## Residuals accepted by the spec

- Nine polities have no owned closed-land pixel (overdraw or sub-pixel/mask omission); ids remain reserved.
- Pitcairn is the sole raw entity-path coverage exception.
- X content-bbox edges are coast/ocean gaps, not land-land seam probes.
- High-zoom raster pixelation is accepted.
- The initial 17,839-byte political PNG omitted owned top/bottom rows; full-raster indexing paints them and yields 17,858 bytes; owner PNG (22,896 B) and 4,866 border pixels are unchanged.

**Verdict: SOUND — dispatch authorized (2026-11-27).** All prior blockers are resolved; no implementation source was changed during spec-attack.

## Implementation outcome (post-dispatch)

- Final tester verdict: **CLEAN**; 17/17 Playwright tests, `npm run verify` + `npm run qa:grid` green.
- Phase-close evidence: `wiki/evidence/011-phase-close-REPORT.md` (G1–G6, byte/md5 anchors, residuals).
- Policy applied at close: absolute startup (`firstPaintMs`) is recorded and reported with **no hard startup threshold** (user-approved 2026-11-27); G4 gates the pure decode median instead.
- Performance fix in the closeout round: a validated **direct palette-PNG decoder fast path** (atob → `DecompressionStream('deflate')` → PLTE/tRNS index decode) replaced canvas readback for the startup owner decode, with the `createImageBitmap`/canvas path retained as fallback.
