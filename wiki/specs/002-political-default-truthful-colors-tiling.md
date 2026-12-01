# World Atlas — political default, truthful colors, full-plane tiling

> Historical spec (pre-Poland-removal snapshot): counts of 205 polities / 334 entities reflect the data at the time. Current counts are 204 / 333; the design decisions below remain in force.

Project: /home/henry/sheets (Vite + vanilla JS; offline single-file build). You are executing
a fully-specified change. All research and measurement is DONE — do not re-derive anything;
implement exactly what is written and verify against the gates. Ground-truth evidence you may
read for context: /tmp/opencode/color-audit/REPORT.md (measured color diagnosis),
/tmp/opencode/tiling-test.cjs (verified tiling math; supplementary scripts in the same dir).
Scratch/QA output goes in /tmp/opencode/ only. Never hand-edit src/world-data.js, dist/, or
root index.html (build artifacts). Run `npx prettier --write` on touched sources before
finishing. Do NOT modify node_modules.

## Why (measured facts driving each change)

- Legend chips are pure colors; map fills paint at 0.5–0.62 opacity over a dark land base plus
  relief/hatch overlays → every mode renders at 59–75% of its key (α-model verified ±1 RGB).
- 310 of 334 entities (92.8%) use name-hash fallback profiles → the production/institutions/
  contradictions/infrastructure sliding scales plot noise (Sokoto 44 vs Bornu 36 next door).
- Blockiness: 6 fills for 205 polities in formations mode; agrarian blob = 33.2% of land;
  classes mode = 4 rendered outcomes, 6 of 8 chips never appear.
- Current horizontal tiling by translation is WRONG (65° mean seam error) but invisible because
  the left/right edges are ocean-only. Verified correct lattice: the copy at (m·W, n·H) must be
  rotated 180° about its own center iff (m+n) is odd; seam error then scales to 0 with sampling
  distance (exact). W = WORLD.tileWidth ≈ 1316.36, H = 760, tile local center = (750, 380).

## PHASE 1 — data worker (scripts/build-world.cjs only, then regenerate)

1. Add a `region` field to every polity AND nation: one of
   europe | mena | africa | south-asia | east-asia | southeast-asia | central-asia |
   north-america | latin-america | oceania | arctic | antantarctica-see-antarctica.
   Regions: europe, mena, africa, south-asia, east-asia, southeast-asia, central-asia,
   north-america, latin-america, oceania, arctic, antarctica.
   Assign by centroid with this override list (everything else falls out of the centroid rule):
   Ottoman Egypt→mena; Circassia & North Caucasus highlanders→europe; Caucasian khanates (Qajar
   sphere), Hejaz, Emirate of Diriyah, Zaydi Yemen→mena; Kazakh hordes (all three), Turkmen
   tribes, Kyrgyz tribes, Khanate of Bukhara, Khanate of Khiva, Khanate of Kokand, Sámi, Peoples
   of NE Siberia→central-asia; Tibet, Nepal, Sikkim, Bhutan→south-asia; Antarctica→antarctica;
   Russian America→arctic; Yukon/Gwich'in/Dene/Canadian Arctic Inuit→arctic.
2. Regenerate (`npm run world`). GATE: build log shows counts unchanged (205/129, relief 13742
   cells, 5 buckets, `unmatched modern country names: none`), file < 1.5 MB, and a new
   diagnostic line summarizing region assignments (counts per region).
3. `node --check` + prettier on the script only. Report the region histogram.

## PHASE 2 — frontend worker (src/main.js, src/index.html, src/styles.css, tests, README)

Work in this order; after EACH numbered item capture the evidence stated.

### 2.1 New default mode: `political`

- MODE order: Political, Formations, Production, Classes, Institutions, Contradictions,
  Imperial economy, Infrastructure (8 buttons; index.html toolbar + MODE_LABELS + setMode
  validation list + state.mode default + save/load fallback).
- modeColor 'political' branch:
  - unexplored → '#666c63' (unchanged).
  - dependent kinds (colony, company, client, vassal, tributary, partitioned, contested):
    tint of the group color = mixColor(groupColor, '#d8cfae', 0.45) — use the polity's own
    group (which already encodes the controller chain).
  - sovereign states in an empire group (group ≠ 'local' and ≠ 'nations'): the group color
    itself.
  - group 'local' states: deterministic warm tone
    mixColor('#d6c9a3', '#97794b', (hashString(name) % 41) / 100) → 41 distinct steps.
  - nations layer: unchanged (CSS dotted pattern — mode-independent by design).
- Fill opacities: political 0.9; formations 0.8; gradient modes 0.8; selected 0.92
  (replaces the old 0.5/0.62/0.75 ladder).
- renderLegend 'political' branch: "Political control, March 1804" — one swatch row per empire
  group (from WORLD.groups, composited chips — see 2.2; omit 'local' and 'nations' from the
  group list and show them under their own headings), then the status grammar ("lighter tint +
  hatch = dependency of the colored power"), the nations key, the unexplored key.
- EVIDENCE: screenshot of default load (political mode active, no title) + legend.

### 2.2 Truthful legend (all modes)

- Legend chips must show the EFFECTIVE on-map color. Compute in JS:
  eff(fill, opacity) = α·fill + (1−α)·#2d362d (reuse mixColor). Chips use eff with the mode's
  actual fill opacity; kind/pattern chips = eff base + the real CSS pattern (KIND_SWATCHES
  rewritten on eff bases); classes chips show pattern composites and the classes legend is
  built DYNAMICALLY from the set of dominant classes that actually render (no dead chips).
- Gradient modes: replace the continuous CSS `.gradient-legend` bar with 5 discrete chips of
  mix3 at t = 0, .25, .5, .75, 1 (each rendered via eff) labeled with the mode's low/high ends.
- EVIDENCE: for 6 sample polities (United Kingdom, Qing Empire, Brazil, Ashanti Empire,
  Kaarta, Comanchería) screenshot crops + report pure vs on-map RGB; GATE: |chip − map
  median| ≤ 6 per channel.

### 2.3 Honest data behind the scales (replace hash fallback)

In getProfile, replace the `BASE_PROFILES[name] || {…hash…}` fallback with a prior table keyed
by (region, kind). Deterministic jitter ±3 from the name hash on each value (NOT the value
itself). Base bands (0–100):
dev: europe sovereign 46–62 | europe client 45–60 | mena 25–38 | africa sovereign 12–28 |
south-asia 18–32 | east-asia 28–45 | southeast-asia 15–28 | central-asia 10–22 |
north-america colony/company 8–30 | latin-america colony 20–32 | oceania colony
8–18 | arctic company 8–15 | nations: africa 10–25, north-america 8–18, others 5–15.
literacy: europe 25–55 | mena 8–20 | africa 4–15 | south/east-asia 5–25 | colonies 5–20 |
nations 2–12.
capacity: europe 45–65 | mena 28–40 | africa 20–38 | south/east-asia 25–48 | colonies 15–30 |
nations 12–30.
legitimacy: europe 40–60 | mena 30–45 | africa 30–55 | asian sovereigns 35–55 | colonies
25–45 | nations 40–60.
archetype: europe & europe-client → industrial if dev>52 else mercantile; mena → agrarian;
africa → agrarian; south-asia → agrarian; east-asia → agrarian; southeast-asia →
agrarian; central-asia → pastoral; latin-america colony + Brazil/Caribbean →
plantation; north-america colony → plantation for Caribbean polities else agrarian;
nations: central-asia / north-american plains / sahel → pastoral; else agrarian.

- Keep the 24 curated BASE_PROFILES entries overriding priors (they stay authoritative).
- EVIDENCE: print the before/after dev+unrest for Sokoto, Bornu, Kaarta, Ashanti, Awadh,
  Mughal; GATE: adjacent same-region polities differ ≤ 12 dev; no 38-point cliffs.

### 2.4 Full-plane tiling (replaces translation tiling)

- buildMap: compute the dynamic tile window = every (m, n) whose rectangle [m·W,(m+1)·W] ×
  [n·H,(n+1)·H] intersects the current view rect (+10% margin). Render each as
  `<g class="tile" transform="translate(${m*W},${n*H}) rotate(${(m+n)%2 ? 180 : 0},750,380)">${markup}</g>`.
  Rebuild #tiles only when the window set changes (view wrap or zoom band change).
- Pan/zoom/reset: wrap state.view.x into [0,W) AND state.view.y into [0,H) — apply the same
  delta to the zoom focal point per axis (the existing x technique, extended to y). REMOVE the
  vertical clamp entirely.
- Ocean rect (already x −2600 y −1000 w 7600 h 3600) stays — it covers the new lattice.
- EVIDENCE: (a) screenshot panned UP until the top seam crosses eastern Siberia (land!):
  the coastline must continue across the seam with no visible break; (b) screenshot panned
  right past the old horizontal seam at the New Zealand corner; (c) drag/wheel focal test after
  BOTH wraps (error < 0.5 viewBox units); (d) no blank regions at any reachable view.

### 2.5 Noise & selection tuning

- styles.css: relief dark shades → opacities 0.12/0.20/0.30/0.40 (shade 0 stays 0.10; crest
  unchanged); nation-dots dot radius +35% and layer fill-opacity 0.22 → 0.32; selection:
  stroke-width 3 → 1.6, selectedGlow stdDeviation 2.5 → 1.8 (selected fill now 0.92 per 2.1,
  so the polity's own color is visible, not brass).
- EVIDENCE: relief pixel-diff (overlay hidden vs shown) still > 8% of map area; Comanchería
  dot visibility over a dark neighbor crop improves vs the color-audit baseline; selected UK
  crop shows the political fill color on the majority of its pixels.

### 2.6 Tests & README

- tests: 8 mode buttons (was 7); update default-mode assertions if any exist; keep all other
  tests passing. README: 8 modes, political default, truthful-legend note, "tiles the full
  plane via 180°-rotated AuthaGraph lattice", region-prior note for analytical plates.

## PHASE 3 — acceptance gates (reviewer re-measures everything independently)

G1 Pipeline: npm run check, format:check, test (all green), test:offline, npm run world
(unmatched: none; 205/129; < 1.5 MB).
G2 Key truth: chip-vs-map ≤ 6 RGB/channel on the 6 sample polities (fresh crops).
G3 Priors: spot list within bands; no adjacent-region cliffs > 12 dev.
G4 Political default loads; 8 buttons; legend lists empire groups; formations still works.
G5 Tiling: Siberia top-seam continuity screenshot; four-corner junction screenshot; focal
error < 0.5 units after both wraps; zero blank viewports.
G6 Relief still visible (>8% area diff); nations readable over dark fills; selection shows
the polity color.
G7 Regressions: no centered title; labels = oceans+continents only (hover for the rest);
nations hover/select; Antarctica unexplored; dossier + debug API intact; README updated;
zero page errors.

Report format (workers AND reviewer): per-gate PASS/FAIL with the measured numbers and
screenshot paths. A worker may not declare an item done without its evidence line.
