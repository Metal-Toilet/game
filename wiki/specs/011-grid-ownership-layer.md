# Spec 011 — Grid ownership layer (static 1804 initialization)

Status: draft → attacked → amended → SOUND (final targeted re-attack 2026-11-27) → dispatched → **clean**
Implements ADR-006 §7 and the grid spike/attack findings. No simulation engine or dynamic ownership transfers yet.

## 1. Ownership semantics (pinned)

- **Raster owners = 204 polities + unowned only.** Owner id = `WORLD.countries` index + 1; all 204 ids are reserved even when an entity has no visible land pixel. De facto nations remain translucent SVG overlays above the raster and do **not** repaint area ownership.
- Initial owner = last-drawn-wins among `WORLD.countries` only, in array order. Nations are excluded from raster assignment.
- Hit precedence: **capital marker > nation overlay > raster polity > unowned**. Sea has no hit/tooltip.
- Current visible-ownership exceptions (zero owned pixels after intersection with the closed `WORLD.land` mask) are exactly: Hesse-Darmstadt, Martinique, Guadeloupe, Ryukyu Kingdom, Kingdom of Tahiti, Tonga, Canary Islands, Île de France (Mauritius), Île Bourbon (Réunion). They retain reserved ids; causes are last-drawn overdraw or sub-pixel/mask omission, and this is a reported scale limitation rather than a failed owner assignment.

## 2. Build-time generation + grid cache

### 2.1 Rasterizer and land mask

- New `scripts/build-grid.cjs` produces a **1500×760 projected raster**. There is no 0.25° cell grid and no runtime projection.
- Rasterizer = headless Chromium via the existing `playwright` devDependency: one 1500×760 canvas, `Path2D(d)`, `fill(..., 'nonzero')`, `getImageData`, coverage threshold **α ≥128/255**. Draw countries in `WORLD.countries` order; each later country overwrites earlier ids.
- Raw land mask = `WORLD.land` rasterised the same way. Apply exactly two **synchronous** pinhole-close passes (each pass reads the prior pass): only pixels with all 8 neighbours in bounds are eligible; a 0 pixel becomes 1 only when at least **7 of those 8 neighbours** are 1; 1 pixels never change. Current measurements: raw land **262,528 px**, closed land **262,567 px** (+39), raw-vs-closed IoU **0.999851**.
- Country ids are retained only on closed-land pixels. Outside closed land: sea. Closed land with id 0: unowned land.

### 2.2 Owner-id PNG

- **PNG colour type 3, 8-bit, non-interlaced**; allowed chunks exactly `IHDR`, `PLTE`, `tRNS`, `IDAT`, `IEND` (no gAMA/iCCP/sRGB or other colour-profile chunks). `tRNS` length equals palette length. Scanlines use filter 0; IDAT = `zlib.deflateSync(raw,{level:9,memLevel:9})`; chunk order is as listed.
- Palette index 0 = RGB `[0,0,0]`, α0 = sea. Palette index 1 = RGB `[0,0,0]`, α255 = unowned land. Present owners then get opaque entries in **ascending id order**, each with exact `R = id >> 8`, `G = id & 255`, `B = 0`.
- Current data: **197 palette entries** = sea + unowned + 195 visible owners; PNG **22,896 bytes** with the pinned encoder.

### 2.3 Political display PNG

- Same colour-type/chunk rules. Palette index 0 = transparent (sea and unowned land). One entry per unique `politicalFill(country)` RGB in first-occurrence `WORLD.countries` order, with α **230** (0.9 opacity quantised to 8-bit); border entry is last. Current data: **64 source colours**. `build-grid.cjs` contains an exact duplicate of `politicalFill`, `mixColor`, and `hashString`; the cache hash detects source drift and G3 is the formula-sync gate.
- The PNG stores source colour + alpha; Chromium composites it over the real `landGradient` at display time. Do **not** bake a flat `eff()` colour and do **not** bake per-pixel gradient colours (that would defeat the palette size cap).
- Owner-border pixel = an interior owned pixel (all 4 orthogonal neighbours in bounds) having at least one neighbour with a different **nonzero** owner id. Border = RGB `#8d743f`, α255. Unowned/sea edges are not border ink. Current data: **4,866 border pixels / 181,741 owned pixels = 2.68%**.
- Current political PNG: **66 palette entries** (transparent + 64 colours + border), **17,858 bytes**; combined owner+political base64 **53 KB**.
- Existing vector status hatches remain above the raster in political mode. `.status-overlay` is pattern-only (transparent pattern backgrounds), pointer-events none; it never supplies a base fill. This preserves the truthful “lighter tint + hatch = dependency” grammar while allowing the raster to show through.

### 2.4 Export

```js
WORLD.grid = {
  width: 1500,
  height: 760,
  owners: 'data:image/png;base64,…',
  political: 'data:image/png;base64,…',
  stats: {
    landPixels,
    ownedLandPixels,
    unownedLandPixels,
    entities: 204,
    ownerEntities,
    politicalColors,
    borderPixelsOwned,
  },
};
```

No `step` field. Stats are measured, not hard-coded.

### 2.5 Cache, dependency, and build assertion

- Separate cache: `node_modules/.cache/world-grid.json`; payload `{schema:1,key,owners,political,stats}`; atomic write. Corrupt JSON, wrong key, missing/invalid fields, non-`data:image/png;base64,` URLs, or PNG IHDR not equal to 1500×760 / bit depth 8 / colour type 3 → warn and recompute.
- Key = SHA-256 of `CACHE_SCHEMA=1`, `scripts/build-grid.cjs`, `scripts/lib/geo.cjs`, `src/main.js` (authoritative palette source), `package-lock.json`, and JSON of `WORLD.countries` `{name,kind,group,d}` in order + `WORLD.land` + `WORLD.groups`. Nations and relief overlays do not invalidate it; land/palette/geometry changes do.
- `--force` forces both relief and grid. Relief and grid caches remain otherwise independent.
- `npm run world` / build now require Chromium (`npx playwright install chromium`); failure must say so explicitly. No new npm dependency.
- Node build assertion uses `zlib.inflateSync` + PNG filter reversal (filters 0–4), 8-bit palette and `tRNS`; verify **all 1,140,000** owner pixels against assigned id + land flag, and every political index against its palette/border mask. No pngjs/sharp/canvas dependency.
- Timing gates: cold grid generation ≤6 s (relief cache warm); subsequent `npm run world` ≤1.0 s on this machine.

## 3. Runtime rendering + hit-testing

- Startup awaits one owner-PNG decode into `ownerPix: Uint16Array` plus `landMask: Uint8Array` (`landMask[i] = alpha > 0`). `decodeOwner` uses a direct fast path for the pinned 1500×760, 8-bit, non-interlaced colour-type-3 PNG with PLTE+tRNS, IDAT zlib stream, and filter-0 scanlines: `atob` → `DecompressionStream('deflate')` → palette/tRNS index decode. If the format check or API fails, fall back to `createImageBitmap`/canvas `getImageData(..., {colorSpace:'srgb'})`; both paths return identical ids/land flags. Also await `decode()` of the political PNG before first map paint. Expose `AtlasDebug.gridReady`, `AtlasDebug.getGrid()`, pure `AtlasDebug.decodeOwner(dataUrl) -> {ownerPix,landMask,ms}` (never mutates live arrays/counters), and live `AtlasDebug.gridStats = {ownerDecodes,politicalDecodes,recolours,decodeMs,firstPaintMs}`; `decodeMs` is startup owner decode duration and `firstPaintMs` is `performance.now()` at the first `requestAnimationFrame` after map insertion. `getGrid()` returns `WORLD.grid` plus `groups`, country `{name,kind,group}` metadata, `land`, and nation `{name,d}` paths for independent QA. Expected colours are never read from the raster.
- One global SVG `<pattern patternUnits="userSpaceOnUse" width="1500" height="760">` containing one `<image>`; an ownership path filled with that pattern sits above land-base and below country/status/nation/relief/coast in every tile. `image-rendering:pixelated`; high-zoom pixelation is accepted.
- Political mode: ownership path visible + `pointer-events:auto`; `.country { fill:none; pointer-events:none }`; `.status-overlay` keeps only its existing pattern ink and remains pointer-events none. Other modes keep existing SVG fills/hit paths and hide the ownership path.
- Pointer lookup uses `e.target.closest('.tile').getScreenCTM()` when present. No-tile fallback converts root-map viewBox coordinates to base-raster coordinates by tile index and 180° parity, then samples. Store raster owner at pointerdown for click.
- Nations and capitals remain above the raster and win precedence. Raster-polity clicks select the owner; unowned clicks do not select.
- Unowned tooltip: **“Unowned / no effective polity”**. Hover affordance: one thin brass `hoverOutline` path (polity/nation `d`), pointer-events none, above relief/coast.
- `AtlasDebug.ownerAt(x,y)` accepts **base-raster projected coordinates**, not lon/lat; sample `floor(x),floor(y)` and return null outside the raster. Node tests/QA convert lon/lat with `project()` from `scripts/lib/geo.cjs`. Returns `null` for sea/outside; `{id:0,name:'Unowned',land:true}` for unowned land; `{id,name,land:true}` for owned land. No d3 client import or inverse table.

## 4. Inline probe table (G2)

| Probe               |     lon |     lat | Expected owner          |
| ------------------- | ------: | ------: | ----------------------- |
| Warsaw              |  21.012 |  52.230 | Prussia                 |
| Lublin              |  22.566 |  51.247 | Habsburg Monarchy       |
| Kraków              |  19.945 |  50.065 | Habsburg Monarchy       |
| Vilnius             |  25.280 |  54.687 | Russian Empire          |
| Khabarovsk          | 135.066 |  48.480 | Qing Empire             |
| Vladivostok         | 131.885 |  43.115 | Qing Empire             |
| Nikolayevsk-on-Amur | 140.720 |  53.150 | Qing Empire             |
| Helsinki            |  24.938 |  60.169 | Sweden                  |
| Turku               |  22.268 |  60.451 | Sweden                  |
| Kiel                |  10.122 |  54.323 | Denmark–Norway          |
| Flensburg           |   9.437 |  54.784 | Denmark–Norway          |
| Gdańsk              |  18.646 |  54.352 | Prussia                 |
| Białystok           |  23.165 |  53.132 | Prussia                 |
| Prague              |  14.437 |  50.075 | Habsburg Monarchy       |
| Beijing             | 116.407 |  39.904 | Qing Empire             |
| Taipei              | 121.565 |  25.033 | Qing Empire             |
| Mexico City         | -99.133 |  19.433 | New Spain               |
| Bogotá              | -74.072 |   4.711 | New Granada             |
| Lima                | -77.043 | -12.046 | Peru                    |
| Sucre               | -65.259 | -19.019 | Río de la Plata         |
| Buenos Aires        | -58.382 | -34.604 | Río de la Plata         |
| Cairo               |  31.235 |  30.044 | Ottoman Egypt           |
| Algiers             |   3.059 |  36.754 | Regency of Algiers      |
| Tunis               |  10.181 |  36.806 | Regency of Tunis        |
| Tripoli             |  13.200 |  32.500 | Regency of Tripoli      |
| Fez                 |  -5.000 |  34.030 | Morocco                 |
| Rabat               |  -6.840 |  34.020 | Morocco                 |
| Marrakesh           |  -8.000 |  31.630 | Morocco                 |
| Morzuq              |  13.900 |  27.600 | Fezzan (Awlad Sulayman) |

Capitals: all 14 markers; **12 direct** under floor sampling. Two own-country fallbacks are allowed within Euclidean distance ≤3 px from the floored marker pixel: **Constantinople (−1,0), d=1** and **Batavia (+1,+1), d=√2**. Search integer pixels, require closed land owned by the capital's own country, choose the nearest, and report `{dx,dy,distance}`. Batavia's direct pixel is unowned land, not sea; Constantinople's is sea. No other fallback is allowed.

`scripts/qa/examples/grid.json` is the executable copy of the 29-probe table plus `{seed:1804,prng:'mulberry32',randomPoints:1000,colorPoints:200,performanceRuns:5}` and screenshots `political-default`, `nation-hover`, `unowned-hover`, `europe-3x`. `nation-hover` targets Comanchería over its underlying polity; `unowned-hover` targets the first closed-land id-0 pixel in raster-scan order whose topmost interactive target is the ownership path (no nation/capital precedence). Both the grid tests and built-artifact QA read this config. Mulberry32 is exactly `seededRandom()` in `src/main.js`: `x=seed>>>0`; each draw adds `0x6d2b79f5`, then applies `Math.imul(t^(t>>>15),t|1)`, `t ^= t + Math.imul(t^(t>>>7),t|61)`, and returns `((t^(t>>>14))>>>0)/4294967296`.

## 5. Gates (tester re-measures)

- **G1 Pipeline/size/determinism:** phase close runs `npm run verify` (**17 tests** = 15 existing + 2 grid), then `npm run qa:grid`. `world-data.js` <1.2 MB; owner PNG ≤45 KB; political PNG ≤60 KB; combined base64 ≤140 KB. Delete the grid cache **before each of two cold runs**, run `npm run world` twice, and require identical `world-data.js` md5; then a third warm run must match and finish ≤1.0 s. Build log includes `unmatched modern country names: none`; record final md5 anchors.
- **G2 Ownership:** 29/29 probes via `ownerAt(project(lon,lat))`; capitals 14/14 = 12 direct + Constantinople/Batavia fallbacks; **1,000 accepted deterministic random interior-land points** (seed 1804, pinned Mulberry32). Draw `x=1+floor(rng()*(1498))`, `y=1+floor(rng()*(758))`; require `land && id>0`, then exclude any 3×3 neighbourhood with >1 owner id including 0. Raster id == topmost SVG country path (`isPointInPath`, reverse DOM order) for 100%; report unowned and mixed exclusions separately. Entity-path raster coverage ≥332/333 (**raw per-path α≥128, no world-land intersection**; Pitcairn sole exception); visible-polity ownership = 195/204 with exactly the nine named exceptions; nations are not gated as owners.
- **G3 Rendering (non-tautological):** force a 1500×760 map viewport, viewBox `0 0 1500 760`, 1 CSS px per SVG unit; hide status/nation/relief/coast/ice/graticule/capital/route/label overlays. Sample **200 seeded owned, non-nation, non-coastal** points from a full-map screenshot; non-coastal means the full 3×3 neighbourhood is closed land with the same nonzero owner id (therefore also non-border). Independently compute `politicalFill` from `WORLD.groups` + country metadata (never from `WORLD.grid`), compute local `landGradient` RGB at the pixel centre from `.land-base.getBBox()` and stops `#343d32 → #2d362d → #252f28` at 0/55/100%, then expect `round((230*fill + 25*background)/255)`; screenshot Δ≤6/channel and `ownerAt` must identify that same entity. Owned-only border share ≤4%; raw-vs-closed land-mask IoU ≥0.99. `scripts/qa/png.mjs` decodes both type-3 palette PNGs with `tRNS` and Chromium's type-6 screenshots, including PNG filters 0–4. For each of United Kingdom, Qing Empire, Brazil, Ashanti Empire, and Kaarta, take the first 20 raster-scan pixels meeting the same owned/non-nation/non-coastal 3×3 rule and whose topmost SVG owner is that polity; compare the overlay-hidden screenshot pixel to the nearest applicable legend chip background (`eff(politicalFill,0.9)`; nearest of the five local chips for local states), Δ≤6. Comanchería is a nation, so it is excluded from this polity-colour gate and covered by the nation-overlay hover/select regression.
- **G4 Performance:** five pure `AtlasDebug.decodeOwner(dataUrl)` calls in a fresh/initial quiet page before any screenshot-heavy gate, median returned `ms` <50; `qa:grid` order is **G4 → G2 → G3 → G5**, and the Playwright G3 test benchmarks first in its fresh page. These calls do not mutate live arrays/counters. Built-artifact `firstPaintMs` and dev startup time are recorded and reported (>0) but have **no hard threshold** (user-approved 2026-11-27); absolute startup remains machine/load-dependent. `gridStats.ownerDecodes===1`, `politicalDecodes===1`, `recolours===0`; 1,000 `ownerAt` calls <5 ms; pan/zoom leave all three counters unchanged and do no per-frame grid work.
- **G5 Regressions:** 8 modes, 14 capitals, tooltips/click, hover outline, nation/capital precedence, legend collapse, split/focus/base, save/load, zero errors. Relief hidden-vs-shown absolute RGB difference on >8% of closed-land pixels; nations remain readable/selectable; selection still shows the polity colour. Land seam probes are only the **180° y-wrap parity mirror**: top-row x=1..1498 where `land[x−1..x+1,0]` and mirrored `land[1498−x..1500−x,0]` are all closed land (**234 pairs**), and bottom-row x=1..1498 with the same 1-px x-erosion on row 759 (**82 pairs**). At 1× and 3×, capture identity and parity tiles separately with all other tiles hidden: top identity at view y=0, top parity at geometric y=−1 (wrapped runtime equivalent: `n=1`, y=1519), bottom identity at y=0, bottom parity (`n=1`) at y=760. Compare identity pixel `(x,0)` with top-parity pixel `(x,0)`, and identity pixel `(x,759)` with bottom-parity pixel `(x,0)`. Different-owner pairs are legitimate political-colour transitions, not rendering discontinuities: report them separately (current top 6, bottom 0) and gate only same-owner-id pairs, including id 0 (current top 228, bottom 82). Same-owner mean per-channel `|ΔRGB|` ≤15 and max per-channel paired-pixel `|ΔRGB|` ≤25. The x content-bbox edges are coast/ocean gaps, not land-land seams, so they are not gated here (known residual, no new investigation). Existing 1-px cut rules remain allowed.
- **G6 Built artifact:** `npm run qa:grid` opens `dist/index.html`, re-measures G2–G5, and writes screenshots + JSON/Markdown under `/tmp/opencode/qa/grid/`, including political default, nation-over-polity hover, and unowned-land tooltip.

## 6. File ownership

`scripts/build-world.cjs`, `scripts/build-grid.cjs` (new), `src/main.js`, `src/styles.css`, `tests/grid.spec.js` (new), `scripts/qa/grid-built.mjs` (new), `scripts/qa/png.mjs` (new), `scripts/qa/examples/grid.json` (new), `package.json` (`test:grid = playwright test tests/grid.spec.js`, `qa:grid = node scripts/qa/grid-built.mjs scripts/qa/examples/grid.json`, and `check` adds `build-grid.cjs`, `grid-built.mjs`, `png.mjs`), `README.md` (Chromium build prerequisite + commands). Do not touch `build-relief.cjs`, ridges, `scripts/lib/geo.cjs`, `scripts/qa/qa-run.mjs`, or generated artifacts by hand.

## 7. Re-attack resolutions (applied)

1. **Raster unit:** removed the fictitious 0.25° grid; 1500×760 pixel-centre raster, raw/closed land counts pinned.
2. **Rasterizer/dependency:** Chromium canvas + α≥128, measured 2.70 s for 204 country passes; Playwright/Chromium is now an explicit build prerequisite.
3. **Political visibility/gradient:** country base fill removed in political mode; pattern-only status hatches remain. Palette stores source RGB at α230 and composites over the actual gradient; G3 uses that exact formula.
4. **Event target:** ownership path is pointer-enabled in political mode; tile CTM plus parity-aware root fallback; nations/capitals stay above.
5. **Sea vs unowned:** palette index 0 transparent sea, index 1 opaque unowned land; `ownerAt` distinguishes them.
6. **Capital exceptions:** floor sampling gives 12 direct; Constantinople (−1,0,d=1) and Batavia (+1,+1,d=√2) use nearest own-country closed-land fallback ≤3 px. Batavia's direct pixel is unowned land.
7. **Coverage:** separated 332/333 raw entity-path coverage from 195/204 visible-polity ownership; Pitcairn and nine zero-owned-land polities are named, with overdraw/sub-pixel causes acknowledged.
8. **PNG encoding/size:** both colour type 3 + full-length `tRNS`; deterministic palette order; measured 22,896 / 17,858 bytes / 53 KB base64, within caps.
9. **`ownerAt` projection:** projected base-raster coordinates; Node callers use the existing shared projector; zero client bundle addition.
10. **Build/tooling:** `build-grid.cjs` joins `check`; Node zlib decoder validates every pixel; no new dependency.

Minor pins are also resolved: owned-only border share ≤4% (2.68% measured, 17,858-byte political PNG); random candidates require owned land and use pinned Mulberry32; colour samples require 3×3 same-owner land interiors; cache key includes geo + palette authority; G4 has pure decode/counter hooks, a direct palette-PNG fast path (spike median 16.9 ms, range 13.9–20.4 ms) with canvas fallback, a fresh-page benchmark before all screenshot-heavy gates (`qa:grid` G4→G2→G3→G5), and records absolute startup without a hard threshold; seam metric uses isolated identity/parity captures and gates the measured same-owner subsets (228 top / 82 bottom), reporting six legitimate top-row owner transitions separately; determinism uses two cold runs plus one warm.

## Out of scope

Dynamic ownership transfers, conquest/secession/treaty operations, simulation-driven updates, admin-1 datasets, nation area ownership.
