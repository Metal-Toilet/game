# World Atlas — Color / Legend Diagnostic Report

**App:** `/home/henry/sheets` (Vite, served at http://127.0.0.1:4173, started/stopped for this audit)
**Method:** headless Chromium (Playwright, 1920×1080, DPR 1). DOM color dumps for all 7 modes; a JS replica of
`getProfile()/modeColor()` (year 1804) matched the live DOM **100% (0 mismatches / 205 polities / 7 modes)**, so every
"pure color" below is the actual rendered fill. On-map colors are median RGB over hit-tested interior pixels
(5-unit grid of 45,600 points + fine 0.7–3-unit grids per polity) from 6 overlay-isolation rasters.

**DOM confirmed:** 3 tiles × (205 `.country` + 205 `.status-overlay` + 129 `.nation` + 5 `.relief` + 1 crest)
= 615 / 615 / 387 / 15 / 3 paths. Grid land coverage: 7,553 land cells (190/205 polities hit; the rest are below
grid resolution).

---

## 1. Mode-by-mode screenshots + legend verdicts

Images (all in `/tmp/opencode/color-audit/`):

| Mode           | Full page                      | Legend                           |
| -------------- | ------------------------------ | -------------------------------- |
| formations     | `mode-formations-full.png`     | `mode-formations-legend.png`     |
| production     | `mode-production-full.png`     | `mode-production-legend.png`     |
| classes        | `mode-classes-full.png`        | `mode-classes-legend.png`        |
| institutions   | `mode-institutions-full.png`   | `mode-institutions-legend.png`   |
| contradictions | `mode-contradictions-full.png` | `mode-contradictions-legend.png` |
| empire         | `mode-empire-full.png`         | `mode-empire-legend.png`         |
| infrastructure | `mode-infrastructure-full.png` | `mode-infrastructure-legend.png` |

Verdicts (measured, chip/bar vs map):

- **formations** — legend = 5 pure chips + status/nation keys. Map renders those exact hues but at
  `fill-opacity 0.5` over the dark land gradient + relief wash → samples read **59–75 % of chip luminance**
  (Qing 59 %, Brazil 60 %, Ashanti/Kaarta 65 %, UK-unselected 65 %). Legend "matches" in hue, not in value.
  Blocky: **6 distinct fills for 205 polities**; agrarian #7a9e3b = 83 polities = **53.8 % of land**, one connected
  **33.2 %-of-land blob** across Eurasia/Africa; **38.8 % of polity-border pixels sit between identical fills**.
- **production** — legend = CSS ramp bar (verified pure: left (92,72,50) ≈ #5a4632, mid (200,143,45) = #c98f2d,
  right (48,139,137) = #2e8b8b). Map = same ramp at 0.62 alpha over land + relief → **62–68 % of ramp luminance**;
  and the ramp is quantized to **42 distinct fills** (38 name-hash buckets) → neighboring browns differ by 1–4 RGB
  (Qing #a3762f vs Brazil #9f732f): salt-and-pepper boundaries, 0 % exact-same-fill adjacency.
- **classes** — legend = 8 solid chips; map renders only **4 outcomes**: peasants #86b03c (85 polities),
  workers _pattern_ (69), pastoral #cf8f3f (50), coerced _pattern_ (1). **41.7 % same-fill adjacency**,
  largest blob 33.2 % of land. Two chips are outright wrong (see §2) and the other six never render.
- **institutions** — bar pure, map at **59–67 %** of ramp; 75 distinct fills; 1.5 % same-fill adjacency → noisy.
- **contradictions** — map at **65 %** of ramp; 87 distinct fills (hash unrest); 0 % adjacency → noise, not signal.
- **empire** — **#c25b33 covers 92 polities = 37.3 % of land** (largest component 16.1 % of land);
  33.3 % same-fill adjacency; the rest is a 2-stop dev ramp on hash values. Bar+chip pure vs map 63–68 %.
- **infrastructure** — map at **60–67 %** of ramp; 90 distinct hash-driven fills; 1.4 % adjacency.
- **Antarctica** (1 polity = **9.9 % of land**) is uniform `#666c63` in **all seven modes** (the `unexplored`
  check precedes every mode branch in `modeColor`), plus a heavy `hatch-unknown` overlay at opacity 1.0 — a dead
  gray block on every plate.

Blockiest modes: **classes > formations > empire**; gradient modes are noisy rather than blocky.

## 2. Swatch-vs-map delta (formations mode, fine interior sampling)

Crops: `polity-{united-kingdom,qing-empire,brazil,ashanti-empire,kaarta,antarctica}-r0.png` (default) and
`-r1.png` (overlays hidden), `nation-comancheria-r0/-r1.png`, `r0b-uk-unselected.png`.

| Polity               | Pure chip             | On-map (median)                          | ΔRGB           | Human terms                                                                                                                          | Overlays-off       | Land under |
| -------------------- | --------------------- | ---------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------ | ---------- |
| Qing Empire          | #7a9e3b (122,158,59)  | (73,92,47)                               | (−49,−66,−12)  | **renders 41 % darker than the chip**                                                                                                | (85,107,55) = 69 % | (48,57,48) |
| Brazil               | #c25b33 (194,91,51)   | (100,58,39)                              | (−94,−33,−12)  | **40 % darker**                                                                                                                      | (120,74,50) = 75 % | (47,56,47) |
| Ashanti Empire       | #3f6fb5 (63,111,181)  | (48,72,98)                               | (−15,−39,−83)  | **35 % darker, hue crushed toward slate**                                                                                            | (55,83,114) = 75 % | (45,54,46) |
| Kaarta               | #3f6fb5 (63,111,181)  | (48,72,98)                               | (−15,−39,−83)  | identical to Ashanti (same hash archetype)                                                                                           | (55,83,114) = 75 % | (46,55,46) |
| UK unselected        | #2e8b8b (46,139,139)  | (46,87,83)                               | (0,−52,−56)    | **35 % darker**                                                                                                                      | —                  | (47,56,47) |
| UK selected          | #2e8b8b               | (176,155,100)                            | (+130,+16,−39) | **chip invisible: median pixel is the brass stroke/glow #d0aa54; 68.6 % of UK footprint pixels read as stroke/glow, 31.4 % as fill** | —                  | —          |
| Comanchería (nation) | dotted #d9c9a3 swatch | dots touch 15.7 % of area, p90 +10.6 lum | —              | faint speckle over New Spain/US fills                                                                                                | —                  | —          |
| Antarctica           | #666c63 (102,108,99)  | (91,91,87)                               | (−11,−17,−12)  | 14 % darker net (fill .5 + unknown-hatch at op 1/fill-op .65 **brightens back**)                                                     | (72,80,72) = 73 %  | (41,51,43) |

α-blend model verified pixel-exact: expected `0.5·fill + 0.5·land` = (85,108,54) for Qing vs measured (85,107,55);
(120,74,49) vs (120,74,50) for Brazil; (54,82,114) vs (55,83,114) for Ashanti. So the "key doesn't match the map"
gap decomposes exactly into: **−25/−38 % from fill-opacity blending** (0.5 in formations, 0.62 elsewhere) plus
**−10–14 % from overlays**.

Per-mode on-map luminance vs pure (non-selected samples): production 62–68 %, classes 64 % (solid) / 67–80 %
(patterns), institutions 59–67 %, contradictions 65 %, empire 63–68 %, infrastructure 60–67 %.

## 3. Pseudo-random share

- Entities: **205 countries + 129 nations = 334**; BASE_PROFILES has **24** entries (all countries).
  → **181/205 countries (88.3 %) and 129/129 nations use the name-hash fallback; 310/334 = 92.8 % of all entities.**
- Fallback `dev` = `24 + hash(name) % 38` → exactly **38 distinct values**, range 24–61, mean 42.31, sd 10.68.
- Fallback `unrest` → **159 distinct values**, range 45.4–77.5, mean 61.5, sd 8.29.

Spot list (dev / unrest, * = hash fallback):

| Polity                      | dev | unrest | note                                                                               |
| --------------------------- | --- | ------ | ---------------------------------------------------------------------------------- |
| United Kingdom              | 76  | 40.3   | profiled, industrial                                                               |
| France                      | 65  | 48.3   | profiled                                                                           |
| United States               | 52  | 41.6   | profiled                                                                           |
| Qing Empire                 | 32  | 61.2   | profiled                                                                           |
| Brazil                      | 31  | 66.4   | profiled                                                                           |
| Tokugawa Japan              | 41  | 49.6   | profiled                                                                           |
| Ethiopian Empire            | 24  | 71.7   | profiled (lowest dev in game)                                                      |
| Sokoto Caliphate (nascent)* | 44  | 57.1   | next door to Bornu…                                                                |
| Kanem–Bornu Empire*         | 36  | 70.5   | …differs by 8 dev / 13.4 unrest from pure string hash                              |
| Ashanti Empire*             | 57  | 63.7   | hash says "mercantile" (blue formation)                                            |
| Kaarta*                     | 37  | 63.3   | also hash-mercantile, same blue as Ashanti                                         |
| Kong Empire*                | 28  | 54.0   | agrarian                                                                           |
| Oyo Empire*                 | 56  | 70.9   | hash-mercantile                                                                    |
| Kingdom of Dahomey*         | 46  | 62.7   | agrarian                                                                           |
| Awadh*                      | 60  | 64.2   | dev 60 bordering profiled Mughal Empire dev 22 — 38-point cliff from a string hash |

Conclusion: the "Productive development" and "Contradiction pressure" scales are **name-hash noise**, not models —
Sokoto vs Bornu, and Awadh vs Mughal, prove adjacent polities get unrelated values. The same hash also picks the
archetype (seed % 3), which drives formations colors AND dominant class, so those plates are noise too.

## 4. Blockiness

Boundary analysis over 799 adjacent polity cell-pairs (200 unique neighbor pairs):

| Mode           | Same-fill boundary pixels | Same-fill polity pairs | Largest same-fill region                  |
| -------------- | ------------------------- | ---------------------- | ----------------------------------------- |
| formations     | **38.8 %** (310/799)      | 61/200                 | #7a9e3b, 2,507 cells = **33.2 % of land** |
| classes        | **41.7 %** (333/799)      | 70/200                 | #86b03c, 33.2 % of land                   |
| empire         | **33.3 %** (266/799)      | 43/200                 | #c25b33, 16.1 % of land (37.3 % total)    |
| production     | 0.0 %                     | 0/200                  | Qing alone = 20.0 % of land               |
| institutions   | 1.5 %                     | 4/200                  | Qing = 20.0 %                             |
| contradictions | 0.0 %                     | 0/200                  | Qing = 20.0 %                             |
| infrastructure | 1.4 %                     | 1/200                  | Qing = 20.0 %                             |

- Formations histogram: **83 of 205 polities share #7a9e3b** (53.8 % of land); 64 share #3f6fb5; 50 share #c9a227;
  4 share #2e8b8b; 3 share #c25b33; 1 (#666c63 Antarctica, 9.9 % of land).
- Classes: **85/205 = 41.5 % of polities render the peasants color** #86b03c; 69 (33.7 %) render the workers
  _pattern_; 50 (24.4 %) pastoral; 1 coerced _pattern_ (Brazil).
- Gradient modes are the opposite failure: not identical neighbors, but **near-identical ones** (production has
  42 possible fills; adjacent values 1–4 RGB apart) — reads as texture noise, not a scale.

## 5. Relief / hatch contribution

Global land mean luminance (formations):

| State               | mean lum   | Δ vs all-on                                               |
| ------------------- | ---------- | --------------------------------------------------------- |
| all overlays on     | 88.67      | —                                                         |
| **relief hidden**   | **100.47** | **relief darkens all land by 13.3 %**                     |
| nations hidden      | 88.28      | dots _brighten_ by 0.44 %                                 |
| status hatch hidden | 88.28      | gold hatch _brightens_ by 0.44 % (texture, not darkening) |
| everything hidden   | 92.62      | +4.45 %                                                   |

Per-cell relief Δ: median **−13.6** luminance, p90 **−37.3**; **63.3 % of land cells lose ≥10 lum, 30.2 % lose
≥20, only 6.4 % unchanged** — the hillshade wash (#1b150c at .14/.24/.38/.52) covers ~94 % of the land.

Crops (`relief2-crop-{default,no-relief,no-status,neither}.png`, Himalaya/Tibet window svg 940,250 220×140):
land-only mean **82.9 with relief vs 106.4 without → relief darkens that window 22.1 %** (whole-crop 54.7 vs 63.2);
status hatch there ≈ 0.0. Colony hatch crops (`hatch-crop-*.png`, Brazil): hatch itself shifts mean only
**0.5–0.8 %** — visible stripes, no real darkening; relief does −10–11 % there.

## 6. Nations layer

- `.nation` computed fill is `url(#nation-dots)` with `fill-opacity .22` in **all 7 modes** (dumped per mode) —
  mode-independent as designed; only the underlying `.country` fill changes
  (`nation-comancheria-{formations,production,empire,no-nation}.png`, `nation-dark-{formations,no-nation}.png`).
- Isolated dot effect (raster with nations hidden): Comanchería — **15.7 %** of sample points brightened, median
  ΔL 0.0, p90 **+10.6**; Amazonian peoples over dark plantation-red Brazil — only **5.8 %** of points brightened,
  p90 **+2.6**. Over dark fills the dots barely read; the relief wash darkens their regions more than the dots
  brighten them (nation areas measured _darker with the layer than without it_ in median terms).

---

## Prioritized root causes (measured)

1. **All map fills render at 40–50 % of the legend color** — `updateMap()` paints `.country` at fill-opacity
   **0.5** (formations) / **0.62** (other modes) over the dark land gradient; legend chips/bars are opaque pure
   colors. Measured: every sampled polity renders at **59–75 % of chip luminance** in every mode; the α-blend
   reproduces the on-map pixels to ±1 RGB. This alone makes every legend a lie by ~25–40 %.
2. **The relief hillshade wash darkens 94 % of the land** — removing it brightens mean land luminance
   **+13.3 %** (88.7→100.5); median cell −13.6 lum, p90 −37.3; worst mountain windows −22.1 %. Stacks on top of
   cause 1 in every mode.
3. **92.8 % of entities run on name-hash pseudo-randoms** (310/334; only 24/205 countries profiled, 0/129
   nations) — dev is literally `24 + hash(name)%38` (**38 distinct values**, mean 42.3, sd 10.7): Sokoto 44 vs
   Bornu 36, Awadh 60 vs Mughal 22. "Productive development", "Contradiction pressure" (159 distinct unrest
   values), institutions fit and infrastructure are all hash noise; the hash also picks the archetype →
   formations and classes colors.
4. **Classes mode has 4 visual outcomes for 205 polities and 41.7 % invisible borders** — 85 polities (41.5 %)
   render peasants green, 69 the workers pattern, 50 pastoral, 1 coerced; largest single-color region = 33.2 % of
   all land. Worst mode.
5. **Formations mode: 6 fills, 38.8 % invisible borders** — 83 polities share #7a9e3b (53.8 % of land) as one
   connected 33.2 %-of-land mass; Antarctica adds a uniform 9.9 %-of-land gray block in every mode. Empire is
   similar (#c25b33 = 92 polities = 37.3 % of land, 33.3 % same-fill borders).
6. **Legend chips lie for pattern-rendered classes** — workers/coerced render as hatch patterns (avg (177,111,82) /
   (119,90,115)) while the chips show solid #d4553b / #b04a8f: on-map reads 80 % / 67 % of chip luminance _and a
   different hue_; the other six class chips never appear on the map at all.
7. **Selection state hides the selected polity's color** — default-selected UK at default zoom is **68.6 %
   brass stroke/glow** (#d0aa54, 3-unit stroke + drop-shadow) and its fill runs at 0.75 opacity, so the player's
   own nation is the least representative sample of the plate.
8. **Overlay layers add texture, not information** — status hatches cover 92/205 polities (**47.2 % of land**) at
   .34 opacity but change mean luminance only ±0.5–0.8 %; nation dots brighten only 5.8–15.7 % of a nation's area
   (p90 +2.6 to +10.6 lum), invisible over dark fills. They cost legibility (busy plates) without conveying value.

**Worst modes:** classes (blocky + wrong chips) > formations (blocky + darkest alpha) > empire (one-third of land a
single color) > production/contradictions (hash-noise ramps that look like scales but aren't).

## Limitations

- Hit-test grid resolution: 5 svg units (polities smaller than ~4 px were sampled with fine 0.7–3-unit grids; 15 of
  205 polities were never hit by the coarse grid and are excluded from area statistics).
- UK is the default selection; its "on-map" formations row is measured both selected (r0) and unselected (r0b).
- Legend gradient-bar pixel sampling verified 4 of 5 bars (the empire legend scan caught its extra chip row; its
  ramp is documented in `GRADIENT_RAMPS.empire` and renders like the others).
- All screenshots 1920×1080, DPR 1; colors are medians over interior pixels (robust to borders, dots, hatches).

## File inventory (48 images + JSON data)

Screenshots in `/tmp/opencode/color-audit/`:
`mode-{formations,production,classes,institutions,contradictions,empire,infrastructure}-{full,legend}.png` (14),
`r0-default.png`, `r1-no-overlays.png`, `r2-land-only.png`, `r0b-uk-unselected.png`, `r3-no-relief.png`,
`r4-no-nations.png`, `r5-no-status.png` (6),
`relief2-crop-{default,no-relief,no-status,neither}.png` (4), `relief-crop-*.png` (4, superseded window),
`hatch-crop-{default,no-relief,no-status,neither}.png` (4),
`nation-comancheria-{r0,r1,formations,no-nation,production,empire}.png` (6),
`nation-dark-{formations,no-nation}.png` (2),
`polity-{united-kingdom,qing-empire,brazil,ashanti-empire,kaarta,antarctica}-{r0,r1}.png` (12).

Data: `data.json` (DOM dumps, replica, grids), `metrics1.json`, `metrics2.json`, `metrics3.json`, `needs.json`,
`needs2.json`, `fine.json`. Scripts: `audit1-4.mjs`, `analyze1-4.py`, `debug-hit.mjs`.

No files inside `/home/henry/sheets` were modified (dev server ran via the Vite JS API with its cache in
`/tmp/opencode/vite-cache`); the server was stopped at the end of the audit.
