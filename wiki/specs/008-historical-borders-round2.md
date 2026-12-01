# Spec 008 — Historical borders round 2: European seams + African regencies

Status: draft → dispatched → **clean** (tester: European boxes 0/0; Moldavia notch 0/0; African boxes 0/0 except the Egypt gate box's 113 non-African Saudi points; 21/21 + 8/8 probes; 15/15 tests; deterministic rebuild)

### Residuals

- Egypt's gate box unavoidably includes NW Saudi land (113 pts; African residual 0) — box artifact, documented.
- Fezzan's SW desert edges remain straight but border no polity and are outside the fixed seam target.
- Dead CSS `.group-border` rule survives with no element emitted (optional cleanup).
  Follows spec 007 (round 1, CLEAN). B investigation (Cliopatria/OHM) informs a later round; this round is hand-authoring + seam repair.

## Scope

### 1. European seam repair (gate boxes, 0.1° sampling)

- Central Europe 7–14E / 42–46N (Habsburg, Swiss, Italian states, German states, France, Savoy): eliminate unfilled land and double coverage.
- 26–30E / 47–52N and 24–29E / 46.5–49.5 (Habsburg/Ottoman/Russia/Prussia seams): same.
- Moldavia notch 25.3–26.9E / 47.9–48.4N: extend Moldavia's north edge to meet the Ottoman/Habsburg/Russia neighbours (historically Moldavia reached the upper Prut/Dniester; keep ≤48.5N).
- Method: share vertices at seams; same-polity bridging strips are acceptable where coarse rings would otherwise leave slivers; keep outer historical borders materially unchanged.
- Targets: **0 unfilled land points**, **≤5 double-covered points** per box at 0.1° (doubles only if unavoidable slivers <0.02°).

### 2. African regencies — replace modern-country geometry with authored 1804 shapes

Replace `countries:` with authored `polys:` for:

- **Ottoman Egypt** — use the research outline (`/tmp/opencode/research-africa.md`): Nile valley + Delta + Mediterranean coast, southern limit ≈22°N with the Nubian frontier open, western desert to ≈25°E. (Egypt's modern straight southern/eastern lines go.)
- **Regency of Algiers** — Tell + Atlas + Saharan marches: organic south edge ≈28–30°N, west border ≈Tafna/Moulouya (≈2°W), east ≈8.5–9°E; no modern straight lines.
- **Regency of Tunis** — Husainid core: north coast to the Kroumirie, Cape Bon, Sfax/Gabès, organic southern limit ≈32–33°N (no modern Libya border).
- **Regency of Tripoli** — Karamanli Tripolitania + Cyrenaica: coastal + hinterland with organic southern desert edge; Fezzan remains the separate vassal polity.
- **Morocco** — Alaouite core: Atlantic/Mediterranean coasts, Atlas/Souss, eastern limit organic (≈2–4°W); Western Sahara stays with the Sahrawi nations layer; no modern Algeria border.
  Keep Omani Empire, Portuguese Angola/Mozambique, Cape Colony (already custom) unchanged. Do not add new polities.

## Files

`scripts/build-world.cjs` only (plus rebuild/publish).

## Gates (tester re-measures)

- G1 Pipeline: check, format:check, test (15), test:offline, build; fresh artifact.
- G2 European boxes: 0 unfilled, ≤5 double-covered at 0.1° per box; Moldavia notch gone (0 unfilled in 25.3–26.9E/47.9–48.4N).
- G3 Africa: 0 unfilled / ≤5 double-covered at 0.1° over Egypt (24–36E/22–32N), Algeria/Tunis (‑2–10E/30–37N), Tripoli (9–25E/27–33N), Morocco (‑13–‑1E/27–36N), excluding sea; spot probes: Cairo→Ottoman Egypt, Algiers→Regency of Algiers, Tunis→Regency of Tunis, Tripoli→Regency of Tripoli, Fez/Rabat→Morocco, Marrakesh→Morocco; Fezzan separate.
- G4 Visual (built artifact, screenshots): no straight modern lines between the North African regencies; Egypt's southern frontier organic; Morocco's eastern edge organic; Moldavia filled; Central European seams closed (relief/overlays hidden crops as needed).
- G5 Regressions: 8 modes, hover/select, nations, legend, split view, 0 page errors; polity count unchanged (204) unless a polity is intentionally merged; data <1.5 MB.
- G6 Published artifact fresh (`index.html` == `dist/index.html`).

## Out of scope

Cliopatria/OHM integration + attribution (round 3), Sakhalin, the remaining modern unions outside the boxes above.
