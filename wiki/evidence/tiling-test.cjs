#!/usr/bin/env node
/* ============================================================================
 * Throwaway investigation (read-only, scratch): can d3-geo-polygon's
 * geoImagoBlock rectangle tile the plane VERTICALLY, and under what transform
 * of the neighbouring copy?
 *
 * Uses the exact package versions installed in /home/henry/sheets/node_modules
 * (the same ones scripts/build-world.cjs uses):
 *   d3-geo 3.1.2, d3-geo-polygon 2.0.1 (ESM, loaded via require() — Node 24
 *   supports require(esm)).
 *
 * All tests operate on the RAW rectangle of geoImagoBlock() with its default
 * scale/rotate/center/translate.  Screen affine transforms (the app's
 * scale(760/2√3).translate([750,380])) do not affect tiling geometry, so the
 * default instance is fine.  We work in "raw units": the rectangle is
 *   u ∈ [-3, 3], v ∈ [-√3, √3]   (width 6, height 2√3)
 * mapped to screen as x = cx + u·k, y = cy - v·k (k = the projection scale).
 *
 * Hypothesis naming: the task's H_A..H_D are all "top edge of one copy vs
 * BOTTOM edge of the copy above".  In centred coordinates the task's H_B
 * (x'=-x) and H_C (x'=width-x) are the SAME x-map.  We additionally test the
 * isometry that the projection's own rotateOOB fold logic suggests — a
 * neighbour placed by a 180° rotation about the SHARED EDGE MIDPOINT (=
 * rotate the neighbour 180° about its own centre, then translate it up):
 * such a neighbour presents its own TOP edge (x-mirrored) at the seam.
 *   H_B' : T(u,v) = (-u, 2√3 - v)  ⇒  seam test: top(u) vs top(-u)
 * and the analogous continuations across the other three edges.
 * ==========================================================================*/

const NM = "/home/henry/sheets/node_modules";
const fs = require("fs");
const d3 = require(`${NM}/d3-geo`);
const { geoImagoBlock } = require(`${NM}/d3-geo-polygon`);

const DEG = 180 / Math.PI;
const SQRT3 = Math.sqrt(3);
const RAW_W = 6, RAW_H = 2 * SQRT3;

const proj = geoImagoBlock();
const rot = d3.geoRotation(proj.rotate());

function pkgVersion(p) { try { return require(`${NM}/${p}/package.json`).version; } catch { return "?"; } }
console.log(`# geoImagoBlock vertical-tiling probe`);
console.log(`# d3-geo ${pkgVersion("d3-geo")}, d3-geo-polygon ${pkgVersion("d3-geo-polygon")}, node ${process.version}`);
console.log(`# projection: scale=${proj.scale()} rotate=[${proj.rotate()}] center=[${proj.center()}] translate=[${proj.translate()}]\n`);

// ---------------------------------------------------------------- 1. bbox ---
let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
let nanFwd = 0, gridN = 0;
function acc(p) {
  if (!p || !isFinite(p[0]) || !isFinite(p[1])) { nanFwd++; return; }
  gridN++;
  if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
  if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
}
for (let lat = -89; lat <= 89; lat++) for (let lon = -180; lon < 180; lon++) acc(proj([lon, lat]));
for (const line of d3.geoGraticule10().coordinates) for (const pt of line) acc(proj(pt));
acc(proj([0, 89.999])); acc(proj([180, -89.999]));

const W = maxX - minX, H = maxY - minY, cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
const k = W / RAW_W, k2 = H / RAW_H;
console.log("=== 1. EMPIRICAL BOUNDING RECTANGLE (1° grid + graticule) ===");
console.log(`x: [${minX.toFixed(3)}, ${maxX.toFixed(3)}]  y: [${minY.toFixed(3)}, ${maxY.toFixed(3)}]`);
console.log(`W x H = ${W.toFixed(3)} x ${H.toFixed(3)}   aspect W/H = ${(W / H).toFixed(6)}  (6 : 2√3 = ${(RAW_W / RAW_H).toFixed(6)})`);
console.log(`implied raw scale from width  = ${k.toFixed(4)}  (projection scale ${proj.scale()})`);
console.log(`implied raw scale from height = ${k2.toFixed(4)}  (2√3 · scale = ${(SQRT3 * 2 * proj.scale()).toFixed(4)})`);
console.log(`NaN forward results on grid: ${nanFwd} of ${gridN + nanFwd}\n`);

// raw <-> screen -------------------------------------------------------------
const S = (u, v) => [cx + u * k, cy - v * k]; // raw (v up) -> screen (y down)
function inv(u, v) {
  const r = proj.invert(S(u, v));
  if (!r || !isFinite(r[0]) || !isFinite(r[1])) return null;
  return r;
}
const distDeg = (a, b) => (!a || !b) ? null : d3.geoDistance(a, b) * DEG;
const fmt = (p) => !p ? "   —NaN—" : `${p[0].toFixed(1).padStart(6)}, ${p[1].toFixed(1).padStart(5)}`;

// reverse geocode helper (110m countries — coarse but concrete)
let geoName = () => "ocean";
try {
  const topo = require(`${NM}/topojson-client`);
  const world = JSON.parse(fs.readFileSync(`${NM}/world-atlas/countries-110m.json`, "utf8"));
  const feats = topo.feature(world, world.objects.countries).features;
  geoName = (p) => {
    if (!p) return "—";
    for (const f of feats) if (d3.geoContains(f, p)) return f.properties.name;
    return "ocean";
  };
} catch (e) { console.log(`(no reverse-geocode: ${e.message})`); }

const EPS = 0.001 * RAW_H; // ε = 0.1% of height, in raw units
const U = (n) => { const a = []; for (let i = 0; i < n; i++) a.push(-3 + 6 * i / (n - 1)); return a; };
const V = (n, eps) => { const a = []; for (let i = 0; i < n; i++) a.push(-SQRT3 + eps + (RAW_H - 2 * eps) * i / (n - 1)); return a; };

// ------------------------------------------------------------- 2. edges ----
console.log("=== 2. EDGE GEOGRAPHY (invert, sampled from INSIDE at ε = 0.1% of height) ===");
console.log("'rot' = the same point in the projection's ROTATED frame (rotate=[18,-12.5,3.5])\n");
function edgeTableH(name, P) { // parameter across the WIDTH, u ∈ [-3,3]
  console.log(`--- ${name} ---`);
  console.log("   u      lon, lat      |  rotated lon, lat   geography");
  for (let i = 0; i <= 10; i++) {
    const u = -3 + 6 * i / 10, p = P(u);
    const r = p ? rot(p) : null;
    console.log(`${u.toFixed(1).padStart(5)}  ${fmt(p)}  |  ${fmt(r)}   ${geoName(p)}`);
  }
}
function edgeTableV(name, P) { // parameter up the HEIGHT, v ∈ [-√3,√3]
  console.log(`--- ${name} ---`);
  console.log("   v      lon, lat      |  rotated lon, lat   geography");
  for (let i = 0; i <= 10; i++) {
    const v = -SQRT3 + RAW_H * i / 10, p = P(v);
    const r = p ? rot(p) : null;
    console.log(`${v.toFixed(2).padStart(5)}  ${fmt(p)}  |  ${fmt(r)}   ${geoName(p)}`);
  }
}
edgeTableH("TOP edge    (v = +√3-ε)", (u) => inv(u, SQRT3 - EPS));
edgeTableH("BOTTOM edge (v = -√3+ε)", (u) => inv(u, -SQRT3 + EPS));
edgeTableV("RIGHT edge  (u = +3-ε)", (v) => inv(3 - EPS, v));
edgeTableV("LEFT edge   (u = -3+ε)", (v) => inv(-3 + EPS, v));
console.log("");

// ------------------------------------------------------- 3. hypotheses -----
function runTestU(name, fn, n = 200) {
  let sum = 0, cnt = 0, mx = -1, nan = 0;
  for (const u of U(n)) {
    const e = fn(u);
    if (e == null) { nan++; continue; }
    sum += e; cnt++; if (e > mx) mx = e;
  }
  return { name, mean: cnt ? sum / cnt : NaN, max: mx, nan, n: cnt };
}
function runTestV(name, fn, n = 200, eps = EPS) {
  let sum = 0, cnt = 0, mx = -1, nan = 0;
  for (const v of V(n, eps)) {
    const e = fn(v);
    if (e == null) { nan++; continue; }
    sum += e; cnt++; if (e > mx) mx = e;
  }
  return { name, mean: cnt ? sum / cnt : NaN, max: mx, nan, n: cnt };
}
function report(t) {
  console.log(`${t.name.padEnd(58)} mean=${(isFinite(t.mean) ? t.mean.toFixed(3) : "—").padStart(8)}°  max=${(t.max >= 0 ? t.max.toFixed(3) : "—").padStart(9)}°  NaN=${t.nan}`);
  return t;
}

console.log("=== 3. SEAM HYPOTHESES (200 steps; error = great-circle |P−Q| in degrees) ===\n");
console.log("— CALIBRATION: horizontal junction by plain translation (what the app does now) —");
report(runTestV("CAL-H  translate: P=inv(3-ε,v)  Q=inv(-3+ε,v)",
  (v) => distDeg(inv(3 - EPS, v), inv(-3 + EPS, v))));
console.log("— vertical junction candidates (neighbour above, its BOTTOM edge on the seam) —");
report(runTestU("H_A   translate:   P=inv(u,top)   Q=inv(u,bottom)",
  (u) => distDeg(inv(u, SQRT3 - EPS), inv(u, -SQRT3 + EPS))));
report(runTestU("H_B   x'=-x:       P=inv(u,top)   Q=inv(-u,bottom)",
  (u) => distDeg(inv(u, SQRT3 - EPS), inv(-u, -SQRT3 + EPS))));
console.log(`${"H_C   x'=W-x: same as H_B in centred coords (W-x ≡ -u)".padEnd(58)} mean=  see H_B`);
console.log("— vertical junction via 180° rotation about the shared edge midpoint —");
report(runTestU("H_B'  rot180 about shared TOP-edge midpoint (=rot180",
  (u) => distDeg(inv(u, SQRT3 - EPS), inv(-u, SQRT3 - EPS))));
console.log(`${"".padEnd(58)}      about own centre + translate up;`);
console.log(`${"".padEnd(58)}      neighbour presents its OWN TOP edge: P=inv(u,top) Q=inv(-u,top))`);
report(runTestU("H_B'b ...a copy BELOW: P=inv(u,bottom) Q=inv(-u,bottom)",
  (u) => distDeg(inv(u, -SQRT3 + EPS), inv(-u, -SQRT3 + EPS))));
console.log("— other simple isometries —");
report(runTestU("H_D1  half-offset row (brick):  Q=inv(u±3,bottom)",
  (u) => { const up = u > 0 ? u - 3 : u + 3; return distDeg(inv(u, SQRT3 - EPS), inv(up, -SQRT3 + EPS)); }));
report(runTestU("H_D2  half-offset + mirror:     Q=inv(-(u±3),bottom)",
  (u) => { const up = u > 0 ? u - 3 : u + 3; return distDeg(inv(u, SQRT3 - EPS), inv(-up, -SQRT3 + EPS)); }));
console.log("— do the OTHER edges also admit the rot180-about-edge-midpoint continuation? —");
report(runTestV("H_R'   right edge: P=inv(3-ε,v)  Q=inv(3-ε,-v)",
  (v) => distDeg(inv(3 - EPS, v), inv(3 - EPS, -v))));
report(runTestV("H_L'   left edge:  P=inv(-3+ε,v) Q=inv(-3+ε,-v)",
  (v) => distDeg(inv(-3 + EPS, v), inv(-3 + EPS, -v))));
console.log("");

// error profile ---------------------------------------------------------------
console.log("=== 3b. ERROR PROFILES ===");
console.log("H_B' top-edge seam error vs u:");
for (const u of [0, .5, 1, 1.5, 2, 2.5, 2.95]) {
  const P = inv(u, SQRT3 - EPS), Q = inv(-u, SQRT3 - EPS);
  console.log(`  u=${u.toFixed(2).padStart(5)}  P=${fmt(P)}  Q=${fmt(Q)}  err=${distDeg(P, Q).toFixed(3)}°  [${geoName(P)}]`);
}
console.log("CAL-H horizontal seam error vs v (the app's current junction):");
for (const v of [1.65, 1.2, .6, 0, -.6, -1.2, -1.65]) {
  const P = inv(3 - EPS, v), Q = inv(-3 + EPS, v);
  console.log(`  v=${v.toFixed(2).padStart(5)}  P=${fmt(P)}  Q=${fmt(Q)}  err=${distDeg(P, Q).toFixed(2)}°  [${geoName(P)}]`);
}
console.log("");

// ε-scaling: do the ~0.3° residuals vanish as ε→0? ------------------------------
console.log("=== 3b'. ε-SCALING (are the rotation-seam residuals just ε-artifacts?) ===");
console.log("mean error of H_B' (top seam), H_R' (right seam) and the top-corner pair distance:");
for (const f of [1e-2, 1e-3, 1e-4, 1e-5, 1e-6]) {
  const d = f * RAW_H;
  const tBp = runTestU("", (u) => distDeg(inv(u, SQRT3 - d), inv(-u, SQRT3 - d)), 200);
  const tRp = runTestV("", (v) => distDeg(inv(3 - d, v), inv(3 - d, -v)), 200, d);
  const cTR = inv(3 - d, SQRT3 - d), cTL = inv(-3 + d, SQRT3 - d);
  const cErr = distDeg(cTR, cTL);
  console.log(`  ε=${(f * 100).toFixed(4)}% of H:  H_B' mean=${tBp.mean.toFixed(4)}°   H_R' mean=${tRp.mean.toFixed(4)}°   d(top corners)=${cErr.toFixed(4)}°`);
}
console.log("");

// stability -------------------------------------------------------------------
console.log("=== 3c. INVERT STABILITY NEAR THE EDGES ===");
for (const f of [0.01, 0.001, 0.0001]) {
  const d = f * RAW_H;
  let nan = 0, n = 0;
  for (const u of U(200)) { if (!inv(u, SQRT3 - d)) nan++; n++; if (!inv(u, -SQRT3 + d)) nan++; n++; }
  for (const v of V(200, d)) { if (!inv(3 - d, v)) nan++; n++; if (!inv(-3 + d, v)) nan++; n++; }
  console.log(`  ε = ${(f * 100).toFixed(2)}% of height: NaNs ${nan}/${n} on the four edge strips`);
}
console.log("  exactly ON the edge (ε=0) — invert picks a different branch sheet there:");
for (const [u, v] of [[0, SQRT3], [2, SQRT3], [3, SQRT3], [3, 0], [0, -SQRT3]]) {
  const p = inv(u, v);
  console.log(`    raw (${u}, ${v.toFixed(3)}) -> ${p ? fmt(p) : "null/NaN"}   ${geoName(p)}`);
}
console.log("");

// mirror-plane diagnostic ------------------------------------------------------
const M = (p) => { const r = rot(p); return rot.invert([-r[0], r[1]]); }; // reflect rotated-lon
console.log("=== 3d. MIRROR DIAGNOSTIC (configuration is mirror-symmetric in x) ===");
for (const [name, P] of [
  ["top", (t) => inv(t, SQRT3 - EPS)],
  ["bottom", (t) => inv(t, -SQRT3 + EPS)],
  ["right", (t) => inv(3 - EPS, t)],
  ["left", (t) => inv(-3 + EPS, t)],
]) {
  let sum = 0, cnt = 0, mx = -1;
  for (let i = 0; i < 200; i++) {
    const t = -SQRT3 + EPS + (RAW_H - 2 * EPS) * i / 199;
    const a = P(-t), b = P(t); if (!a || !b) continue;
    const e = distDeg(a, M(b)); sum += e; cnt++; if (e > mx) mx = e;
  }
  console.log(`  ${name.padEnd(6)} edge: d(P(-t), M(P(t))): mean=${(sum / cnt).toFixed(4)}° max=${mx.toFixed(4)}° (n=${cnt})`);
}
console.log("");

// corners ---------------------------------------------------------------------
console.log("=== 4. CORNERS (from inside, ε = 0.1% of height) ===");
const cTR = inv(3 - EPS, SQRT3 - EPS), cTL = inv(-3 + EPS, SQRT3 - EPS);
const cBR = inv(3 - EPS, -SQRT3 + EPS), cBL = inv(-3 + EPS, -SQRT3 + EPS);
console.log(`  top-right  (3,√3):   ${fmt(cTR)}  ${geoName(cTR)}`);
console.log(`  top-left   (-3,√3):  ${fmt(cTL)}  ${geoName(cTL)}`);
console.log(`  bot-right  (3,-√3):  ${fmt(cBR)}  ${geoName(cBR)}`);
console.log(`  bot-left   (-3,-√3): ${fmt(cBL)}  ${geoName(cBL)}`);
console.log(`  d(top-right, top-left)  = ${distDeg(cTR, cTL).toFixed(3)}°`);
console.log(`  d(bot-right, bot-left)  = ${distDeg(cBR, cBL).toFixed(3)}°`);
console.log(`  d(top-right, bot-right) = ${distDeg(cTR, cBR).toFixed(3)}°`);
console.log(`  d(top-left,  bot-left)  = ${distDeg(cTL, cBL).toFixed(3)}°`);
console.log("");

// invert∘forward sanity --------------------------------------------------------
console.log("=== 4b. SANITY: invert∘forward round-trip (5° grid) ===");
let bad = 0, worst = 0, tot = 0;
for (let lat = -85; lat <= 85; lat += 5) for (let lon = -180; lon < 180; lon += 5) {
  const q = proj([lon, lat]); if (!q || !isFinite(q[0])) continue;
  const p = proj.invert(q); tot++;
  if (!p) { bad++; continue; }
  const e = d3.geoDistance(p, [lon, lat]) * DEG; if (e > worst) worst = e;
  if (e > 0.5) bad++;
}
console.log(`  max round-trip error ${worst.toFixed(4)}°,  >0.5°: ${bad}/${tot} samples\n`);

// preclip cut image -------------------------------------------------------------
console.log("=== 5. WHERE IS THE PRECLIP CUT (geographic ±180° meridian, lat -35.264..90)? ===");
const a = -Math.atan(1 / SQRT3) * DEG;
let cutMinX = Infinity, cutMaxX = -Infinity, cutMinY = Infinity, cutMaxY = -Infinity;
const samples = [];
for (let i = 0; i <= 360; i++) {
  const lat = a + (90 - a) * i / 360;
  for (const lon of [180, -180]) {
    const p = proj([lon, lat]); if (!p || !isFinite(p[0])) continue;
    cutMinX = Math.min(cutMinX, p[0]); cutMaxX = Math.max(cutMaxX, p[0]);
    cutMinY = Math.min(cutMinY, p[1]); cutMaxY = Math.max(cutMaxY, p[1]);
    if (i % 60 === 0 && lon === 180) samples.push([lat, p]);
  }
}
console.log(`  image of the cut: x ∈ [${cutMinX.toFixed(1)}, ${cutMaxX.toFixed(1)}]  y ∈ [${cutMinY.toFixed(1)}, ${cutMaxY.toFixed(1)}]`);
console.log(`  rectangle:        x ∈ [${minX.toFixed(1)}, ${maxX.toFixed(1)}]  y ∈ [${minY.toFixed(1)}, ${maxY.toFixed(1)}]`);
console.log(`  cut spans ${((cutMinX - minX) / W * 100).toFixed(0)}%..${((cutMaxX - minX) / W * 100).toFixed(0)}% of the width, i.e. an INTERIOR curve, not the rectangle edges`);
for (const [lat, p] of samples) console.log(`    (180°, lat ${lat.toFixed(1).padStart(6)}) -> screen (${p[0].toFixed(0).padStart(3)}, ${p[1].toFixed(0).padStart(3)})`);
console.log("");

// ASCII sketch ------------------------------------------------------------------
console.log("=== 6. ASCII: THE TILING LATTICE THAT ACTUALLY WORKS (every seam = rot180) ===");
console.log(`
   Every edge of the rectangle shows ONE great-circle arc traced TWICE
   (once per half of the edge).  The four corners all show the SAME point,
   and each edge midpoint shows one of the four tetrahedron vertices:

        corner P ---------------- top edge ---------------- corner P
        |  (all 4 corners = the same point, ~165°E 48°S)     |
        |                                                  |
      left edge                                       right edge
        |                                                  |
        |                                                  |
        corner P --------------- bottom edge ------------- corner P

   Consequence: the seamless continuation across ANY edge is the copy
   rotated 180° about that edge's midpoint (= rotated 180° about its own
   centre and translated).  Plain translation only works nowhere.

        ┌────────────────────┐   ┌────────────────────┐
        │ ROT180  copy(0,H)  │   │ ROT180  copy(W,H)  │      row n=1 (odd): rotated
        │      (⇅ + ⇄)      │   │      (⇅ + ⇄)       │
        ├────────────────────┤   ├────────────────────┤      ← seam: rot180 works
        │   base  copy(0,0)  │   │  copy(W,0)  ROT180 │      row n=0: base unrotated,
        │                    │   │                    │      right neighbour ROTATED
        └────────────────────┘   └────────────────────┘
                 ↑ seam: rot180 works (plain translate FAILS here)

   LATTICE RULE:  the copy at (m·W, n·H) is rotated 180° about its own centre
                  iff (m + n) is odd.   Period: 2W × 2H.

   Seam-quality strips ('#' = mismatch > 1°, '.' = match < 1°):`);
{
  let strip = "     top seam (H_B'):  u -3 → +3   ";
  for (const u of U(60)) {
    const e = distDeg(inv(u, SQRT3 - EPS), inv(-u, SQRT3 - EPS));
    strip += (e != null && e > 1) ? "#" : ".";
  }
  console.log(strip);
}
{
  let strip = "     bottom seam (H_B'b):           ";
  for (const u of U(60)) {
    const e = distDeg(inv(u, -SQRT3 + EPS), inv(-u, -SQRT3 + EPS));
    strip += (e != null && e > 1) ? "#" : ".";
  }
  console.log(strip);
}
{
  let strip = "     right seam (H_R'):  v -√3 → +√3 ";
  for (const v of V(60, EPS)) {
    const e = distDeg(inv(3 - EPS, v), inv(3 - EPS, -v));
    strip += (e != null && e > 1) ? "#" : ".";
  }
  console.log(strip);
}
{
  let strip = "     app's current right seam (translate): ";
  for (const v of V(60, EPS)) {
    const e = distDeg(inv(3 - EPS, v), inv(-3 + EPS, v));
    strip += (e != null && e > 1) ? "#" : ".";
  }
  console.log(strip + "   <-- what the app renders today");
}
console.log("");
