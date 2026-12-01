# ADR-006 — World engine architecture: alive simulation, 1804–2004

**Status:** accepted (architecture blueprint; no code change) · **Date:** 2026-11-26
**Related:** ADR-005 (framework/theory), spec 006 (crisis & interests engine — superseded in shape by this document's engine), ADR-003 (cheap-agent loop), ADR-004 (UI shell).
**Scope:** technical architecture for turning the representational model into a living world. Values marked _open_ are pinned by spikes/prototypes before implementation.

## 1. Principles

1. **One engine, many sovereign agents.** Every nation runs the same monthly tick; the player is the one state whose cabinet is human. The world advances without the player.
2. **Conditions, not calendars.** The date fixes only the 1804 starting configuration and material context. Economies, technologies, ideologies, wars and borders emerge from state. No scripted 1848, no scripted decolonisation, no guaranteed endpoint.
3. **Divergence is legitimate when causally coherent.** An early world war or an ahistorical superstate is allowed if the simulation can print its causal chain (interests → decisions → alliances → war). Incoherent outcomes are mechanism bugs.
4. **No terminal loss.** Revolution, capture, defeat, annexation, collapse transform the situation (new regime, exile, successor, constraints); the session continues.
5. **Determinism and observability.** Seeded RNG, replayable tick, full-state save/load. Every run produces a history report with metrics and a divergence journal.
6. **Cheap execution, pinned specs.** Build through spec → spec-attack → worker/tester loop (ADR-003).

## 2. World state

```
World
├─ nations: Map<id, NationState>            # 333 initial; can split/merge/emerge
├─ territories: Map<cellId, ownerId>        # grid ownership (see §7)
├─ relations: Map<pairId, Relation>         # stance, treaties, claims, trust
├─ wars: [War]                              # belligerents, aims, fronts, exhaustion
├─ trade: TradeNetwork                      # flows, prices, tariffs, blockades
├─ ideas: Map<ideaId, IdeaState>            # discovered, carriers, spread
└─ clock: { year, month, seed, rngState }
```

**NationState** (persistent, deltas applied by tick/actions — not recomputed from 1804):
`capital, revenue, debt, legitimacy, capacity, coercion, unrest, tech, infrastructure, literacy, urban, dev, classShares, interests[], contradictions[], regime {type, ideology, rulingBloc}, recognition, warStatus, occupiedBy?, clientOf?, capitalCity`.
Initial values come from the 1804 data + priors; the 2004 extrapolation is retired from gameplay (kept only as a fallback seed for entities not yet initialised).

**Interest:** `id, class, power, organisation, demand, loyalty, stance, adoptedIdeas[]`.
**Contradiction:** `id, poles {A,B}, intensity 0–100, antagonism (latent|trenchant|antagonistic), organisation, channel, rank (principal|secondary)`.

## 3. Monthly tick (order is part of the contract)

```
1. material     — production, population, fiscal, prices, tech diffusion
2. interests    — loyalty/organisation/power drift; demands update from conditions+ideas
3. contradiction— intensity/organisation accumulation; rank recomputation
4. cabinets     — every nation scores instruments, spends its action budget,
                  resolves crises per ruling bloc + regime + ideology bias
5. outcomes     — threshold resolutions; side effects applied to state/interests/contradictions
6. world        — diplomacy, alliance cascades, war resolution, trade/blockade, colonial
                  administration, idea diffusion, technology diffusion
7. records      — bulletins for the player, history log, divergence journal, metrics
```

Every step is deterministic given `(state, seed)`. Steps 1–3 are pure-ish functions of state; 4 uses seeded weighted choice among near-equal scores (documented tie-break distribution); 5–6 resolve deterministically with seeded variance.

## 4. Cabinet AI (non-player nations)

A state is governed by its **ruling bloc** (interest weights) under a **regime** (absolutist, constitutional, colonial, theocratic, communal, military) and an **ideology** (doctrine that biases instruments and goals).

Scoring: `utility(instrument) = Σ interest_i.weight × alignment(instrument, interest_i) × feasibility(state) × pressure(crisis) × ideologyBias(instrument) + prestige/pathDependence`.

- Spend up to `actionBudget` (open: 2–3) instruments per month; near-ties broken by seeded choice.
- Crisis response emerges: a plantation bloc resists emancipation until defeat/compensation; an absolutist regime reaches for coercion first; a commercial regime for fiscal/legal instruments.
- **Player nation:** identical mechanics, except step 4 pauses for player bulletins/actions; unresolved player crises get a "default drift" (the cabinet acts conservatively if ignored), so time can always advance.

## 5. Ideas and technology (emergent vocabulary)

Ideas are data, not dates: `{ id, conditions(state, world), carriers(classes/regimes), effects, spreadRoutes, suppressibility }`.

- **Labour organisation / socialism:** wage-share + urban concentration + literacy + industrial concentration + crisis → mutual aid → unions → socialist politics.
- **Nationalism / decolonisation thought:** colonial extraction + print/literacy + excluded educated elite + successful independence example + metropolitan weakness → national movement → independence demand.
- **Liberalism / constitutionalism:** commercial power + absolutist fiscal crisis + print.
- **Reaction / mass politics / anarchism:** dislocation + defeated movements + mass mobilisation.
  Ideas spread by trade, war, diaspora, print and prestige; interests adopt them (changing demands and instrument access); suppression hides but does not erase them. Technology diffuses by contact/competition/demand (rail, telegraph, mass press, steel, electrification...), gated by capital + state capacity + demand, not by year.

## 6. Instruments and bulletins

Instrument families (open: exact list/costs): **fiscal** (tax/spend/borrow), **coercive** (police/emergency/army), **legislative** (property/labour/representation), **patronage & ideology** (offices/press/church/schools), **infrastructure** (build), **diplomacy** (treaty/alliance/sanction/war), **colonial administration**.
Each: cost, immediate effect, two side effects, legitimacy/coercion trade-off, and interest/contradiction deltas.

**Bulletins** on month advance: generated from contradiction crossings, interest thresholds, material shortfalls, infrastructure failures, foreign/system events. Each bulletin: `source, target, contradictions[], interests[], stakes, deadline, instruments`. Player triages; AI resolves its own. Chronicle = archive; workbench queue = domain-filtered pending bulletins.

## 7. Territorial grid (ownership layer) — current static design supersedes the spike

**Static implementation (spec 011, SOUND/dispatched 2026-11-27):** a 1500×760 projected raster generated at build time by Chromium canvas from the current `WORLD.countries` paths (α≥128, last drawn wins) over a two-pass pinhole-closed `WORLD.land` mask. Only the 204 polities own area; de facto nations remain SVG overlays. Ship two colour-type-3 palette PNGs: an owner-id raster (transparent sea, opaque unowned land, exact R/G id bytes) for O(1) hit-testing, and a political display raster (64 source colours at α230, `#8d743f` owner borders, transparent unowned/sea) composited over the real land gradient. One SVG pattern/image; tile-local CTM with parity-aware fallback; `image-rendering:pixelated`; separate grid cache keyed by geometry, land, palette authority, geo/build code, and dependency lock. `AtlasDebug.ownerAt(x,y)` uses base-raster coordinates; Node callers use the shared projector. This replaces the rejected runtime-projection path (485 ms centres / 1,940 ms corners), the fictitious 0.25° grid, and the stale spike arrays.

**Future dynamic path (not implemented):** when conquest/secession/treaty transfers arrive, ownership may use land-ordinal RLE/varint cell ids (spike: 26 KB total, 1.3 ms decode) or an equivalent compact structure; raster regeneration only on ownership change. Change operations: frontier flood-fill, contiguous secession, defined-region treaty/purchase, owner merge — every transfer recorded with a cause.

**Aesthetic:** cell-quantised borders = stylised engraved look; smooth coast path remains on top. Spike screenshots: `/tmp/opencode/grid-spike/0.25-degree.png`, `0.25-europe.png` (historical reference only; arrays are stale).

## 8. Observability and validation harness

- **Invariants (hard fail):** determinism/replay, save/load round-trip, one owner per cell, no NaN/negative invariants, every war has a casus-belli chain, performance budget, no orphaned owners/states.
- **Plausibility bands (soft, informational):** industrialisation diffusion, emancipation timing spread, major-war frequency, regime mix, empire persistence. Deviations are _logged_, never auto-failed.
- **Divergence journal:** every major deviation records its causal chain (interests → decisions → alliances → outcome). Coherent divergence = accepted alternate history; incoherent = bug.
- **History report:** per-run metrics + timeline + journal (also a player-facing "state of the world" record).
- **Monte Carlo:** seeded sweeps for tuning; A/B mechanics by aggregate effect, not single screenshots.

## 9. Persistence and replay

**Blueprint only — not implemented.** Current saves remain `world-atlas-v2` / `{version:2}`. Target save v3: `{ version, clock, nations, territories, relations, wars, trade, ideas, rngState, ui }`; compact territory ownership; lazy initialisation; migration from v2. Replay = seed + recorded player inputs.

## 10. Performance budget (open, to be measured)

Player-month tick target < ~30 ms for 333 nations; static-grid decode median <50 ms, hover hit-test O(1), 1,000 lookups <5 ms, and no per-frame grid work during pan/zoom (spec 011). Absolute startup/first-paint time is recorded and reported but has no hard threshold (user-approved 2026-11-27; measured 661–1092 ms under load). Future ownership raster regeneration only on territorial change (< ~150 ms); pan/zoom = cached image/pattern.

## 11. Build plan (slice first, then extend)

0. **This document + grid spike + numeric prototypes** (cabinet thresholds, idea conditions) — no product code.
1. **Material tick** for all nations (population, output, fiscal, tech diffusion) — world visibly moves, no agency.
2. **Cabinets + interests + contradictions** (all nations) with bulletins for the player.
3. **World coupling:** diplomacy, alliance cascades, war, trade/blockade, colonial administration, idea diffusion.
4. **Player layer:** instruments, bulletin triage, balance-of-forces UI, dossier tabs, history report.
5. **Grid ownership layer** on the map (spec 011: build-baked owner-id + political PNGs; dynamic transfers later).
6. **Slice calibration:** 1804–1830 playtest; invariants + bands + divergence review; then extend toward 2004. Endpoint discussion later.

Each stage: spec → spec-attack → worker → tester → built artifact, per ADR-003.
