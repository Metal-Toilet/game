# Spec 007 — Historical 1804 borders (round 1) + no inherited border ink

Status: draft → dispatched → **clean** (tester re-verified: 0 gaps / 0 double-covered in all pinned boxes at 0.1°; 21/21 spot probes; 15/15 tests; published artifact fresh)

### Residuals carried to round 2 (pre-existing, outside the gate boxes)

- Moldavia notch: blank land 25.3–26.9E / 47.9–48.4N (authored Moldavia tops out at 47.4N).
- Central-European seams: 0.1° grids show 243 gaps / 459 doubles (7–14E/42–46N), 225/40 (26–30E/47–52N), 42/17 (24–29E/46.5–49.5).
- Sakhalin left unfilled (explicitly out of scope).
  Supersedes nothing; consumes ADR-006 (grid will later reuse these polygons).

## Why

49 polities still take their geometry from modern Natural Earth country unions, so their outlines — and the `.group-border` mesh that inks empire boundaries — are modern borders (African colonial straight lines, modern Poland, the Amur, modern Latin-American edges between viceroyalties). The map must show 1804 political shapes; modern data stays only for geography (land, coast, relief).

## Pinned changes

### C — stop inking inherited borders

- Do not render the `.group-border` mesh (`WORLD.borders`) in the tile markup. Keep the data generation for now (unused), do not delete the diagnostic.
- Fills alone delineate polities; no border stroke layer.

### Land clipping

- Add `<clipPath id="landClip"><path d="WORLD.land"/></clipPath>` to the SVG defs (set the path data from `WORLD.land` at build time in `buildMap()`), and apply `clip-path="url(#landClip)"` to the countries group and the nations group, so authored polygons may approximate coastlines without spilling into the sea. Keep coast/graticule/labels/ice outside the clip.

### A — authored 1804 polygons (round 1 tranche)

In `scripts/build-world.cjs`, replace the `countries:` geometry with authored lon/lat `polys:` for these polities (keep any existing extra polygons that represent detached territories — e.g. New Spain's California/Texas mission polygons, Russia's New Russia/Crimea and Georgia polygons):

1. **Russian Empire** — 1804 extent: Baltic provinces, Belarus/Ukraine partition lands, Novorossiya/Crimea, Siberia to the Pacific (Okhotsk/Kamchatka), **excluding**: Finland (Swedish), Poland proper (partition line runs west of the modern Polish east border), the Amur/Primorye basin (Qing until 1858–60), Alaska (separate Russian America), Central Asian khanates/hordes (separate polities), Georgia (existing polygon). Coarse ±150 km; ~15–20 vertices; border with Qing along the Stanovoy/Argun approach.
2. **Qing Empire** — China proper + Manchuria + Mongolia + Xinjiang + Taiwan, **including** the Amur/Primorye basin (modern Amur Oblast, Khabarovsk south, Primorye) which Russia took later. Tibet remains the separate protectorate. ~15–20 vertices.
3. **Denmark–Norway** — add Schleswig-Holstein to the modern Denmark+Norway union (the duchies were part of the Danish monarchy). Iceland/Greenland stay.
4. **New Spain** — replace the Mexico+Central America union with an authored viceroyalty outline (Mexico + Central America + Spanish Louisiana/Texas/New Mexico/Alta California _claims_), keeping the existing California/Texas mission polygons as internal detail; Cuba/Puerto Rico/Philippines are separate polities already.
5. **New Granada** — authored viceroyalty outline (Panama, Colombia, Venezuela, Ecuador, plus the Orinoco/Amazon fringes as claimed), instead of modern country unions.
6. **Peru** — authored viceroyalty outline (Peru + Upper Peru claims; the Río de la Plata boundary drawn per 1804 intendancy lines rather than modern country edges).
7. **Río de la Plata** — authored viceroyalty outline (Argentina, Uruguay, Paraguay, Bolivia, Chile) with 1804-style internal boundary against Peru/Brazil.
8. **Remove the `Partitioned Poland` polity** (modern-Poland fill). The partition area is then shown by the Russian/Prussian/Austrian polygons themselves; keep the 'partitioned' kind in the type/legend system (it may be used elsewhere later).

Authoring rules: coarse is fine (±100–200 km), historical _intent_ over precision; no obvious overlaps between the authored neighbours; vertices may be approximate but shapes must be recognisable; all coordinates lon/lat. Reference `/tmp/opencode/research-europe-americas.md` and `/tmp/opencode/research-asia-oceania.md` where they give outlines; otherwise use the historical description above.

## Out of scope (later rounds)

Africa's Ottoman regencies (Algiers/Tunis/Tripoli/Egypt/Morocco), Siam/Persia/Burma/Vietnam, the remaining 49 modern unions, and the grid ownership layer. B (open historical GIS) is being investigated separately; its findings may change later tranches.

## Gates (tester re-measures)

- G1 Pipeline: `npm run check`, `npm run format:check`, `npm test`, `npm run test:offline`, `npm run build`; fresh published artifact.
- G2 No inherited border ink: no `.group-border` path in the rendered tiles; zero `WORLD.borders` references in the tile markup.
- G3 Land clip: polity/nation fills clipped to `WORLD.land` (spot pixels near coasts; no fill over ocean).
- G4 Visual (built artifact, screenshots to /tmp/opencode/borders/): Europe — no modern-Poland fill, partition lands continuous under Russia/Prussia/Austria, Denmark includes Schleswig-Holstein, Russia/Qing border at the Stanovoy/Argun not the modern Amur line; Americas — viceroyalty boundaries no longer follow modern country edges; Taiwan inside Qing; no stray modern country outlines in these areas.
- G5 Regressions: 8 map modes, hover/select tooltips (note data-name mapping unchanged), nations layer, dossier, legend, split view, zero page errors.
- G6 Size/perf: world-data.js stays < 1.5 MB; build diagnostics counts unchanged except the Poland removal (204 polities).

## Report

Per-gate PASS/FAIL + screenshot paths + measured numbers; final verdict.
