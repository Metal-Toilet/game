# Spec 011 — phase-close report

**Date:** 2026-11-27 · **Spec:** `wiki/specs/011-grid-ownership-layer.md` · **Verdict:** **CLEAN**

## Pipeline and artifact anchors

| Command / check                   | Result                                                                                            |
| --------------------------------- | ------------------------------------------------------------------------------------------------- |
| `npm run verify`                  | PASS — syntax + format clean; **17/17 Playwright tests** in 4.0 min; offline build + smoke passed |
| Offline smoke                     | `externalRequests: 0`; date/title/advance API intact                                              |
| `npm run qa:grid`                 | PASS — G4/G2/G3/G5 all pass; 34.3 s; 0 page errors                                                |
| `src/world-data.js`               | **811,032 B**; md5 `276c9d6fed62917b97a7d5e22f3037cb`                                             |
| `index.html` == `dist/index.html` | **917,611 B** each; md5 `dda665788d9bc43a09af5e0434254811`; `cmp` identical                       |
| Owner PNG                         | **22,896 B**, 197 palette entries                                                                 |
| Political PNG                     | **17,858 B**, 66 palette entries; combined base64 53 KB                                           |
| Grid determinism                  | two cold runs (grid cache deleted before each) + warm run: identical world-data md5               |
| Grid timing                       | cold generation 2.15–2.49 s; warm `npm run world` 0.95 s                                          |
| Build log                         | `unmatched modern country names: none`                                                            |

## Gate results

| Gate                             | Result | Measured evidence                                                                                                                                                                                                                        |
| -------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **G1** pipeline/size/determinism | PASS   | 17 tests; world-data <1.2 MB; PNG/base64 caps; cold×2 + warm md5 identical; warm ≤1 s                                                                                                                                                    |
| **G2** ownership                 | PASS   | 29/29 probes; 12 direct capitals + Constantinople (−1,0,d=1) + Batavia (+1,+1,d=√2); 1,000/1,000 random raster/SVG matches; 332/333 raw entity coverage (Pitcairn sole exception); 195/204 visible owners with the nine named exceptions |
| **G3** rendering                 | PASS   | 200/200 interior colour points, max Δ1; five-polity map Δ≤1 and chip Δ≤2; border share 4,866/181,741 = 2.68%; land-mask IoU 0.999851                                                                                                     |
| **G4** performance               | PASS   | direct decode median **24.9 ms** <50; ownerAt×1000 **2 ms** <5; counters 1/1/0; decode purity and pan/zoom stability pass; absolute first rAF **867.1 ms** recorded, no hard threshold per user-approved policy                          |
| **G5** regressions               | PASS   | 8 modes; 14 capitals; tooltip/click/outline/precedence; selection Δ1; relief change on **99.53%** of closed land; legend/split/focus/base/save-load pass; 0 errors                                                                       |
| **G5** seam continuity           | PASS   | top 234 = 228 same-owner + 6 legitimate transitions; bottom 82 = 82 same-owner; same-owner max Δ1 at 1×/3×                                                                                                                               |
| **G6** built artifact            | PASS   | `dist/index.html` QA report + four screenshots listed below                                                                                                                                                                              |

## Built-artifact outputs

- Report: `/tmp/opencode/qa/grid/report.md` and `report.json`
- Screenshots: `/tmp/opencode/qa/grid/{political-default,nation-hover,unowned-hover,europe-3x}.png`
- Spec-attack evidence: `wiki/evidence/011-spec-attack-REPORT.md`

## Fix-round history

The first phase-close attempt passed all 17 tests and the offline build but failed built G4/G5. G5 was a measurement bug (relief remained hidden and base pixels were not tile-mapped). G4 exposed load-sensitive first-call timing; the benchmark was moved ahead of screenshot-heavy gates and a validated direct palette-PNG decoder replaced canvas readback on the fast path. The user then approved recording absolute startup without a hard threshold. Final verify and built QA both pass.

## Accepted residuals (non-gating)

- Nine polities have no owned closed-land pixel (overdraw or sub-pixel/mask omission); ids remain reserved.
- Pitcairn is the sole raw entity-path coverage exception.
- High-zoom raster pixelation is accepted.
- Six top-row owner transitions are legitimate political-colour changes, not seam errors.
- Pre-existing nation top-edge slivers remain out of scope.
- Absolute startup is machine/load-dependent and is reported, not gated.

**Verdict: CLEAN — spec 011 is complete and published.**
