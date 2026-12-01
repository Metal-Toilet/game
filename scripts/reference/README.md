# Reference datasets (audit only)

These GeoJSON files are **reference only — not bundled into the app**. Nothing in
`scripts/` (except the comparison audit) or `src/` reads them at build or run
time; `src/world-data.js`, the Vite bundle and the published `index.html` stay
byte-identical whether or not this directory exists.

They exist so `scripts/compare-borders.cjs` can measure how our hand-authored
1804 borders compare with two independent scholarly datasets.

## Files

| File                      | Source                                                                                                    | Version / tag             | DOI                                                                | License                                                       | Features |
| ------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------- | -------- |
| `cliopatria-1804.geojson` | [Seshat-Global-History-Databank/cliopatria](https://github.com/Seshat-Global-History-Databank/cliopatria) | v0.2.2 (commit `dd267f4`) | [10.5281/zenodo.13363121](https://doi.org/10.5281/zenodo.13363121) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)     | 124      |
| `ohm-1804.geojson`        | [OpenHistoricalMap](https://www.openhistoricalmap.org/) (Overpass API extract)                            | extract of 2026-11-26     | —                                                                  | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | 169      |

### Cliopatria

- Citation: `Cliopatria, Bennett et al., doi:10.5281/zenodo.13363121` — Seshat
  Global History Databank, v0.2.2.
- Selection: features from the full `cliopatria.geojson` whose lifespan bracket
  the March 1804 snapshot (`properties.from <= 1804 <= properties.to`, the `to`
  year being inclusive in that dataset). Only `Polygon` / `MultiPolygon`
  geometries are kept; every feature carries `name`, `wikidata`, `from`, `to`.
- Geometry is simplified with Douglas–Peucker at 0.03°; rings stay closed and are
  never reduced below three distinct vertices.
- Shapes are hand-drawn atlas polygons, simplified for global display: coastlines
  and inland borders are generalised and do not follow modern survey data.

### OpenHistoricalMap

- Source: `https://www.openhistoricalmap.org/`, queried through the Overpass API
  on 2026-11-26:

  ```text
  [out:json][timeout:300];
  relation["boundary"="administrative"]["admin_level"="2"]["start_date"]
    (if: t["start_date"] < "1805" &&
         (!is_tag("end_date") || t["end_date"] > "1804-01-01"));
  out geom;
  ```

  The returned relations were converted to GeoJSON `FeatureCollection`, keeping
  `name` and the relation geometry (only `Polygon` / `MultiPolygon` relations are
  kept, 169 of 211). Geometry is simplified with Douglas–Peucker at 0.03°; rings
  stay closed and are never reduced below three distinct vertices.

- Shapes are crowd-traced from historical maps and vary in precision and
  completeness by region; overlapping or missing territories are normal.
- OHM data is dedicated to the public domain under CC0 1.0.

## Provenance note

The 1804 subsets were re-exported from the pinned full sources above with the
selection rules stated here. An earlier analysis copy in the investigation
workspace had every ring collapsed to two identical points (the simplifier ran
Douglas–Peucker on closed rings, whose first and last vertices coincide, so every
chord had zero length); the export was regenerated with the same selection and
0.03° tolerance, now guarding degenerate rings. Feature counts are unchanged
(124 Cliopatria, 169 OHM); sizes are larger because the geometry is now valid.

## Attribution (required by CC BY 4.0)

Cliopatria data © Seshat Global History Databank, licensed CC BY 4.0
(doi:10.5281/zenodo.13363121). OpenHistoricalMap data © OpenHistoricalMap
contributors, dedicated to the public domain (CC0 1.0). Both are used here as
comparison references only; no reference geometry is redistributed in the app
bundle.
