# Spec 010 — Border reconciliation round 3b: Guiana fix + overlay gaps + audit rulings

Status: draft → dispatched → **clean** (tester: 0 unfilled in Balkans/Anatolia/Guiana boxes; 0 FG–Brazil/Suriname overlap at 0.1/0.05/0.02°; 15/15 tests; deterministic build)
Residuals: a small unfilled Bosnia notch just outside the gate boxes (19.74–19.87E/43.58–43.72N and ≥43.8N), recorded but not reopened; French Guiana's coastal fringe is now clean.
Follows spec 009 (references + IoU audit, CLEAN). Bounded final border round before returning to the grid/engine.

## 1. French Guiana / France (user-requested QA)

Root cause: `France` uses `countries: ['France', 'Belgium', 'Luxembourg']`; Natural Earth's France feature is a multipolygon that includes French Guiana (overseas), and `French Guiana` is separately drawn with a coarse 7-vertex polygon. This can paint the colony twice and leave a stray "France" sliver between the colony and Brazil.

**Pinned fix:**

- When merging the `France` country geometry, filter its polygon parts to **metropolitan France only** (centroid/ring test: lon −10…12, lat 41…52; includes Corsica). Do not remove France's custom Rhineland/Piedmont/Parma polys. Exclude every overseas part from the sovereign France fill.
- Replace `French Guiana`'s coarse polygon with an authored 1804 colony outline (~12–18 vertices): west along the Maroni/Marowijne (≈−54.6,5.75 → −54.0,4.8 → −54.2,3.8 → −54.6,2.3), south coast (≈−54.6,2.1 → −53.8,1.9 → −52.8,2.0 → −51.6,2.2), east along the Oyapock (≈−51.6,2.2 → −51.7,3.2 → −51.6,4.2), north coast (≈−51.6,4.2 → −52.5,5.2 → −53.8,5.5 → −54.6,5.75), with a few extra coastal bends. Keep `kind: colony`, `controller: France`, capital Cayenne.
- QA hit tests on the BUILT artifact: Paris→France; Cayenne→French Guiana; Amapá/south of Oyapock→Brazil or unclaimed land, NOT France/French Guiana; central French Guiana→French Guiana only (no duplicate France coverage).

## 2. Ottoman–vassal / Balkans / Anatolia overlay gaps

From the round-2a tester residual: 0.2° scan of 5–33E/41–57N found 349/9,205 unfilled land points (largest cluster W Balkans 18.8–20.4E/42.4–43.4N, plus Anatolia), with 389 doubles of form Ottoman Empire | vassal (Wallachia, Belgrade Pashalik, Ragusa — overlays by design).

- Re-measure and classify the unfilled points: genuine gaps vs points covered only by a de-facto nation's dotted overlay (the nations layer is transparent and does not fill).
- Fix genuine gaps by extending the nominal sovereign/vassal country polygons to cover the land beneath the overlays; keep de-facto/vassal overlays as-is (their doubles are intentional).
- Targets at 0.2° (land points only, coverage = any country OR nation path): **0 unfilled** in the W Balkans box (18.8–20.4E/42.4–43.4N) and Anatolia box (26–45E/37–42N); doubles allowed only where an overlay exists.

## 3. Audit adjudications (documentation, no blind adoption)

Append to `wiki/evidence/004-border-comparison.md` a short rulings section for three suspects:

- **Ottoman Empire** — the reference lumps the Barbary regencies/Egypt; our separate regencies are the correct 1804 granularity (ours kept).
- **Peru** — the reference likely includes Upper Peru, which belonged to Río de la Plata after 1776 (ours kept).
- **Cape Colony** — the Cliopatria feature sits at 13°W/8°N (reference defect; ours kept).
  Only change a geometry if BOTH references agree AND historical evidence confirms our error; report any such change explicitly.

## Gates

- G1 Pipeline: check, format:check, test (15), test:offline, build; published == dist; 204 polities; data <1.5 MB; no page errors.
- G2 French Guiana: hit tests as above; visual screenshot of Suriname/Guyana/Brazil at 1× and 3× (flat); no duplicate France fill in South America; Cayenne inside the colony.
- G3 Overlay gaps: 0 unfilled in the two boxes at 0.2°; doubles only intentional overlays; flat crops of W Balkans/Anatolia show no dark holes.
- G4 Audit: three rulings documented; no automatic adoption of reference artefacts.
- G5 Regressions: 8 modes, hover/select, legend, split view, land clip, no `.group-border` emitted; reference files remain unbundled.

## Files

`scripts/build-world.cjs`, `wiki/evidence/004-border-comparison.md` (rulings only), README only if a new data-source attribution is needed (none expected).
