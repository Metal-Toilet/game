# Spec 015 — pre-dispatch spike

**Date:** 2026-11-28 · **Target:** `wiki/specs/015-security-coupling.md` · **Method:** read-only inline Node over `src/world-data.js` (shipped owner PNG), `profileAt(...,1804)`, no repo edits.
**Verdict:** NOT SOUND at first pass → 6 corrections applied to the spec.

## Measured

| Item                                            | Result                                                                                                                          |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Owner identity                                  | palette id 1 ↔ `WORLD.countries[0]` (United Kingdom); mapping `id = countryIndex + 1`                                           |
| Owners with pixels                              | 195 / 204                                                                                                                       |
| No-pixel polities                               | 9 — matches the known residual (Hesse-Darmstadt, Martinique, Guadeloupe, Ryukyu, Tahiti, Tonga, Canary Is., Mauritius, Réunion) |
| Adjacency ≥ 8 px                                | 121 pairs                                                                                                                       |
| Artifact size                                   | 6,026 B total (adjacency 1,352 B + ownerMeta 4,674 B) — far below the 60 KB pin                                                 |
| UK–France adjacency                             | 0 land px (island)                                                                                                              |
| France–Spain / France–Prussia / France–Habsburg | 18 / 0 / 0                                                                                                                      |
| Structural stance (pre-fix)                     | UK–France +3, France–Spain −9, UK–Portugal −3, Ottoman–Russia 0; 0 pairs ≤ −40                                                  |
| Navy (coastal-share prior)                      | wrong: Banjarmasin 64.9, Boina 62.8 > UK 60.3                                                                                   |
| Claims derived                                  | Hanover→Prussia, Belgrade→Ottoman, Berbice→Brazil, Durrani→Qajar, Kongo→Portuguese Angola; Tonga/Mombasa none                   |

## Corrections applied

1. **Alliance preconditions unreachable.** Structural stance maxes near +20 and old `trust0 = 30 + 0.35·stance` cannot reach 40. Spec now: propose at `stance ≥ 5`, `trust ≥ 35`; `trust0 = clamp(35 + 0.4·stance, 15, 65)`; acceptance `0.3·stance/100 + 0.4·trust/100 + 0.3·sharedEnemy > 0.35`.
2. **No structural hostility.** Zero pairs reached −20. Added `−15·greatPowerRivalry` (both `dev ≥ 45`, `capacity ≥ 50`), `−20·seededRivalry` for `RIVALRIES` (UK–France, Russia–Ottoman, France–Habsburg, Spain–Portugal) and casus belli `rivalry` (0.9).
3. **Navy prior inverted.** Replaced `coastalPx/areaPx` with saturating `coastalScore = coastalPx/(coastalPx+400)`, `50·coastalScore + 40·capacity/100 + bonus`; bonuses UK 25, Netherlands 18, France 15, Spain/Portugal 12/12, US 5; unexplored 0. Re-measured: UK 67.4, Russia 54.4, Denmark–Norway 52.4, France 51.4, US 49.1, Qing 47.1; landlocked 5 at 0.
4. **Metropolitan theatre undefined for non-adjacent belligerents.** UK–France has no land border. Added fallback: home theatre becomes `naval` (weight 1.5) until a continental ally's border folds into the metropolitan theatre.
5. **Seeded alliances eroded.** France–Spain would drift to its −9 structural value. Added allied stance floor +20 / trust floor 50 (client +10/+45).
6. **Unsound G6 anchor.** Ottoman–Russia was neither structural nor seeded. Replaced with the seeded rivalry pair; navy anchors updated (UK highest, France top 10, landlocked 0, unexplored 0).

## Still to validate with the 015 code

- 2400-tick war/alliance/cascade counts against G3.
- Seeded UK–France war termination and term coherence.
- Save v5 size @2004 (< 1.5 MB) and adjacency artifact build time.
- Active-pair count under the sparse storage rule (`|stance| ≥ 5 || flags !== 0`).

## Attack rounds 2–3 (post-spike amendments)

Round 2 found 7 defects, all data-shape or reachability issues: free-text `controller` broke domains (one `'—'` domain held 238 nations and created 5,908 false colonial overlaps), the sparse rule stored too many pairs, `sharedEnemy` saturated, UK–France produced no colonial theatre and a duplicated home naval theatre, `navalMult` had no multi-member aggregation, and three log/invariant contradictions remained.

Corrections applied to the spec: normalised `domain` emitted by the build (raw → strip parenthetical → aliases → root hop, cycle-guarded); sparse threshold `|stance| ≥ 10`; `sharedEnemy = commonHostiles/6` and acceptance `> 0.35`; side membership with `clientOf` precedence and no cross-side duplicates; colonial fallback expedition theatre and home-region exclusion; `navySide = max member navy`; client depth exactly 1; `worldLog` seeded instead of cleared; allied floor 31.

Round 3 self-check with normalised domains (read-only): 120 domain roots (UK 23, France 23, Ottoman 10, Siam 9, Spain 8); stance anchors UK–France −42, France–Habsburg −42, Russia–Ottoman −30, France–Spain −29 (seeded alliance floor 31), UK–Portugal −3 (floor 31); 3 pairs ≤ −40, 614 ≤ −20, 12,275 ≥ 0; 1,088 stored pairs at |stance| ≥ 10; 1,192 declarable oriented pairs; 180 acceptable alliance pairs; v5 estimate ≈ 0.72 MB. The spec is dispatchable.
