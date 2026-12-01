# Spec 009 — Border reconciliation round 3a: vendor references + IoU audit

Status: draft → dispatched → **clean** (G1–G4 PASS; audit committed)

### Provenance correction

The pre-extracted `/tmp` subsets were **degenerate** (every ring reduced to 2 identical points by closed-ring simplification). The worker re-exported both subsets from the pinned full sources with unchanged selection/tolerance/counts (124/169 features), now valid closed rings; sizes are 686 KB / 1.42 MB (the earlier 66/125 KB figures were from the degenerate files). Documented in `scripts/reference/README.md`.
Follows spec 008 (CLEAN). B investigation: adopt Cliopatria v0.2.2 (CC BY 4.0) + OHM 1804 (CC0) as references; Africa was hand-authored in round 2.

## Scope (audit only — NO geometry changes in this pass)

1. **Vendor the 1804 reference subsets** (already extracted, analysis copies):
   - `/tmp/opencode/clio/clio1804_subset_latest.geojson` → `scripts/reference/cliopatria-1804.geojson` (124 features, ~66 KB)
   - `/tmp/opencode/clio/ohm1804_subset.geojson` → `scripts/reference/ohm-1804.geojson` (169 features, ~125 KB)
   - `scripts/reference/README.md`: source URLs, versions/tags, DOIs, licenses (Cliopatria CC BY 4.0 — `Cliopatria, Bennett et al., doi:10.5281/zenodo.13363121`; OHM CC0), the 1804 selection method, resolution/simplification notes, and the rule "reference only — not bundled into the app".
   - Add attribution lines to the app `README.md` (CC BY 4.0 citation; OHM CC0).
2. **Comparison audit** (`scripts/compare-borders.cjs`, Node, run manually — not part of the app build):
   - For each of our 204 polities: find the best-matching reference feature (max IoU over 0.25° land cells; try both datasets; name-normalised matching plus geometry IoU), compute IoU and coverage, and flag `iou < 0.6` or no-match polities.
   - Rank by `area × (1 − IoU)`; report the top 15 offenders with their current geometry source (authored `polys` vs modern `countries` union) so round 3b knows where the remaining modern borders actually are.
   - Also report: our polities absent from both datasets; reference features with no match.
   - Output `wiki/evidence/004-border-comparison.json` + `wiki/evidence/004-border-comparison.md` (table + method + caveats).
3. **No product code changes** except the reference directory + README attribution. Do not modify `scripts/build-world.cjs` in this pass. Do not bundle the references (confirm `src/world-data.js` size unchanged).

## Gates

- G1 Vendor: both files present, valid GeoJSON, licenses/DOIs recorded; README attribution present; app bundle unchanged (`world-data.js` size/hash unchanged; `npm run build` still passes).
- G2 Audit: script runs end-to-end; report lists ≥1 matched feature per major polity; method reproducible (seed-free, deterministic); top-15 table includes geometry source; JSON + MD committed under `wiki/evidence/`.
- G3 Pipeline: `npm run check`, `npm run format:check`, `npm test` (15), `npm run test:offline`; published artifact unchanged (no runtime effect).
- G4 Sanity: no reference data in `dist/`/root build; no page/runtime errors.

## Files

`scripts/reference/*` (new), `scripts/compare-borders.cjs` (new), `wiki/evidence/004-*` (new), `README.md` (attribution lines only).
