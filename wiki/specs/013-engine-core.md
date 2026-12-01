# Spec 013 — Engine core (stage 1): persistent state + material tick

Status: **attacked (SOUND, 5 rounds) → dispatched → CLEAN** (phase close 2026-11-27).
Evidence: `wiki/evidence/013-spec-attack-REPORT.md`, `wiki/evidence/013-phase-close-REPORT.md`.
Related: ADR-005 (framework), ADR-006 (world-engine architecture), spec 011 (grid substrate), spec 012 (workflow).
Scope: one deterministic monthly material tick for all 333 entities, persistent state, save v3, headless tests. No UI wiring, no interests/cabinets, no contradictions, no diplomacy/war/trade, no map changes.

## 0. Confirmed decisions

| Decision    | Choice                                                                         |
| ----------- | ------------------------------------------------------------------------------ |
| Stage       | Core + material tick only; cabinets/interests → 014, world coupling → 015      |
| Visibility  | Debug/headless only; existing UI keeps the legacy extrapolation                |
| Numbers     | Abstract indices, no currency                                                  |
| Runtime     | Pure ESM under `src/engine/`, Node 24 `node:test`                              |
| Persistence | Save v3 + v2 migration                                                         |
| Entities    | All 333: 204 polities with fiscal state, 129 de facto nations demographic-only |
| Classes     | Static initial metadata; not ticked in 013                                     |
| Priors      | Shared `src/engine/profiles.js`; `main.js` imports the 1804 part               |
| Anchors     | 15 global/system-diverse nations; 12 curated + 3 prior-only                    |

## 1. Architecture

New files:

- `src/engine/util.js` — `clamp`, `hashString`, `round6`; `main.js` imports these (no duplicate copies).
- `src/engine/rng.js` — mulberry32, uint32 state, `nextFloat`, `nextInt`, `getState`, `setState`.
- `src/engine/profiles.js` — moved `BASE_PROFILES`, `DEV_BANDS`, `NATION_DEV_BANDS`, `LITERACY_BANDS`, `CAPACITY_BANDS`, `LEGITIMACY_BANDS`, `DEPENDENT_KINDS`, `COLONY_KINDS`, `CARIBBEAN_NAMES`, `PLAINS_NATIONS`, `SAHEL_NATIONS`, `inBand`, `devBand`, `priorArchetype`, `priorProfile`, `makeClasses`, and pure `profileAt(name, entry, year)`.
- `src/engine/state.js` — `initialNation(name, entry, year)`, `createWorld({seed, year, month})`, `cloneWorld`, `worldHash`, `assertInvariants`.
- `src/engine/tick.js` — `tickMonth(world)`.
- `src/engine/save.js` — `encodeV3`, `decodeV3`, `migrateV2`.
- `src/engine/index.js` — public API.
- `tests/engine/*.test.js` — node:test suites.

`profileAt(name, entry, year)` returns exactly `{ pop, dev, urban, literacy, gdp, capacity, legitimacy, archetype, classes }`. It takes the `world-data` entry as an argument and **does not import `WORLD`** (avoids pulling the 811 KB raster payload). `FORMATIONS` and `principalContradiction` stay in `main.js`; `getProfile` calls `profileAt` and adds UI-only fields.

Changed files:

- `src/main.js` — imports the moved profile/util functions; no behavioural change except the authorised Antarctica zeroing (§2).
- `package.json` — `"test:engine": "node --test \"tests/engine/*.test.js\""`; `check` gains explicit `node --check` entries for every `src/engine/*.js` file.
- `playwright.config.js` — `testMatch: '**/*.spec.js'` so Playwright ignores `*.test.js`.

No DOM imports in `src/engine/`; no Node builtins outside tests.

## 2. Entity model

- IDs are the exact names in `WORLD.countries` (204) and `WORLD.nations` (129), sorted for iteration.
- Polities: `fiscal: true`; full revenue/expense/debt.
- De facto nations: `fiscal: false`; demographic/material fields tick, fiscal fields stay 0.
- `kind === 'unexplored'` (Antarctica): `pop = output = revenue = expense = debt = 0`, class shares retained, profile indices retained, material tick skipped. This is the only authorised numerical data change.
- `pop <= 0` (other than unexplored): material tick skipped; state retained.
- `alive: true` for all 333 in 013 (secession/merge is 015).

## 3. State schema (v3)

```js
WorldState {
  version: 3,
  engine: 1,
  clock: { year, month, tick, seed, rngState },   // month 0..11, 0 = January
  nations: { [id]: NationState },                  // keys sorted
  meta: { profileHash, provenanceCounts, legacyUi? }
}

NationState {
  id, kind, region, archetype, fiscal,
  provenance: 'curated' | 'prior' | 'assumption',
  confidence: 0..1,
  pop, output, revenue, expense, debt,
  dev, urban, literacy, capacity, legitimacy, unrest,
  classes: { landowners, peasants, artisans, workers, merchants, bureaucrats, coerced, pastoral },
  alive: true
}
```

State values are kept at **6 decimals** after every tick (`round6` applied to every numeric field, including the six indices); no 3-decimal state rounding (it froze small populations and revenues). `encodeV3` rounds to 6 decimals. Save size gate: v3 JSON < 250 KB for 333 entities (measured: 146.5 KB @1804, 155.2 KB @2004 decimal; 143.1/151.5 KiB).

## 4. Material tick v0 (pinned)

Units: `pop` millions; `output` abstract annual index = `pop × outputPerHead`; `revenue`/`expense` monthly abstract units; `debt` stock. Rates are annual and divided by 12. Iterate nations in sorted-id order.

Clock first: `tick += 1; month += 1; if (month > 11) { month = 0; year += 1; }`.

For every ticked nation:

```js
pop = round6(pop * (1 + 0.0037 / 12));

outputPerHead = 0.5 + dev / 50;
output = round6(pop * outputPerHead);

if (fiscal) {
  const baseAnnual = output * 0.08 * (capacity / 100);
  const taxRate = 0.08 + 0.04 * clamp(debt / max(3 * baseAnnual, 1e-9), 0, 1);
  revenue = round6((output * taxRate * (capacity / 100)) / 12);

  const annualRevenue = revenue * 12;
  const ratio = annualRevenue > 0 ? debt / annualRevenue : 0;
  const austerity = 1 - 0.3 * clamp((ratio - 1) / 1, 0, 1);
  const primary = ((0.05 * output) / 12) * austerity;
  expense = round6(primary + (0.03 * debt) / 12);
  debt = round6(max(0, debt + expense - revenue));

  if (annualRevenue > 0 && debt > 3 * annualRevenue) debt = round6(3 * annualRevenue);
} else {
  revenue = expense = debt = 0;
}

dev = round6(clamp(dev + (0.6 * (capacity / 100) * (1 - dev / 100)) / 12, 0, 100));
urban = round6(clamp(urban + (0.02 * (dev - urban)) / 12, 0, 100));
literacy = round6(clamp(literacy + (0.3 * (capacity / 100) * (1 - literacy / 100)) / 12, 0, 100));
capacity = round6(clamp(capacity + (0.5 * (capacity / 100) * (1 - capacity / 100)) / 12, 0, 100));

fiscalSignal = clamp((revenue - expense) / max(output / 12, 0.001), -0.5, 0.5);
targetLegitimacy = 40 + 0.4 * dev;
legitimacy = round6(clamp(legitimacy + (targetLegitimacy - legitimacy) / 120 + 0.5 * fiscalSignal, 0, 100));
unrest = round6(clamp(100 - legitimacy + (100 - dev) * 0.18, 0, 100));
```

Fiscal policy has two negative feedbacks before the ceiling. The tax rate rises linearly from 8 % to 12 % as debt approaches 3× the **8 %-basis** annual revenue (`baseAnnual`), which is about 2× actual annual revenue once the higher tax is included. Austerity is continuous, not a step: primary spending is scaled by `1 − 0.3 · clamp((ratio − 1)/1, 0, 1)` where `ratio = debt / annualRevenue`, so the cut ramps from 0 % at 1× to 30 % at 2× and then saturates. This removes the month-to-month chattering of a fixed 2× trigger. The 3× ceiling is a **crisis event**, not the steady state: it binds in ~10 % of fiscal nation-months (measured 9.8 % over 2400 ticks; gate ≤ 50 %). Excess debt above the ceiling is written down to the ceiling; default politics, restructuring and creditor relations are 015. There is no capacity penalty, so the collapse from the earlier draft cannot occur.

Initial fiscal state sets `revenue = expense = 0`, `output₀ = round6(pop₀ × (0.5 + dev₀ / 50))`, `annualRevenue₀ = output₀ × 0.08 × capacity₀ / 100`, and `debt = round6(annualRevenue₀)` (1.0× initial annual revenue, explicitly defined). Non-fiscal entities get debt 0. Class shares are copied once and never ticked in 013.

## 5. Priors, provenance, calibration

`initialNation(name, entry, year)` uses `profileAt` and sets `revenue = expense = 0`. Provenance/confidence:

- `curated` (in `BASE_PROFILES`): confidence 0.7.
- `prior` (region×kind): confidence 0.4.
- `assumption`: confidence 0.2.

Pinned counts at 1804: **24 curated / 309 prior / 0 assumption**. Three anchors are prior-only: `Sokoto Caliphate (nascent)`, `Ashanti Empire`, `Kingdom of Hawaiʻi`. They stay `prior`/0.4 in 013; they are not relabelled curated without sourced values. Known residual: the Hawaiʻi prior gives `pop 6.233M`, almost certainly an order-of-magnitude error; 014 calibration must fix it.

### 5.1 Golden 1804 anchor table (pre-move values; exact)

| Nation                                 | pop   | dev | urban | literacy | capacity | legitimacy |
| -------------------------------------- | ----- | --- | ----- | -------- | -------- | ---------- |
| United Kingdom                         | 16.3  | 76  | 26    | 55       | 72       | 64         |
| France                                 | 29.1  | 65  | 19    | 48       | 67       | 58         |
| Russian Empire                         | 42    | 33  | 8     | 18       | 47       | 45         |
| Ottoman Empire                         | 25    | 34  | 18    | 16       | 49       | 42         |
| Qajar Persia                           | 6     | 30  | 14    | 12       | 32       | 38         |
| Bengal Presidency (East India Company) | 90    | 22  | 11    | 13       | 40       | 38         |
| Qing Empire                            | 300   | 32  | 9     | 22       | 55       | 51         |
| Tokugawa Japan                         | 30    | 41  | 16    | 31       | 52       | 61         |
| United States                          | 5.3   | 52  | 7     | 62       | 55       | 67         |
| Haiti                                  | 0.5   | 24  | 12    | 8        | 26       | 41         |
| Brazil                                 | 4.5   | 31  | 12    | 15       | 34       | 46         |
| Sokoto Caliphate (nascent)             | 8.358 | 17  | 5     | 9.5      | 31       | 42.5       |
| Ashanti Empire                         | 0.705 | 23  | 16    | 7.5      | 28       | 42.5       |
| Ethiopian Empire                       | 3     | 24  | 7     | 8        | 29       | 42         |
| Kingdom of Hawaiʻi                     | 6.233 | 12  | 22    | 14.5     | 24.5     | 33         |

Before moving the functions, the worker captures `getProfile(name)` at year 1804 from a scratch harness replicating `main.js:609-666` (or the built app) into `tests/engine/fixtures/anchor-profiles.json`, including `gdp` and `classes`. The fixture records the pre-move `src/main.js` SHA-256. The post-move test must match it exactly.

### 5.2 Calibration gates

Checks 1–7 are **transcription checks evaluated on the t=0 state**; checks 8–9 are **post-tick** and exercise the formulas.

1. `Qing > Russian Empire > France > United Kingdom > United States > Haiti` (population).
2. `Qing > Tokugawa Japan > Ottoman Empire > Brazil` (population).
3. `United Kingdom > France > Russian Empire > Qing Empire` (dev; t=0 only — the margin is 1.0 point and the pair inverts at tick 417, Sep 1838).
4. `United Kingdom > United States > Haiti` (dev).
5. `United Kingdom > France > Qing Empire` (urban).
6. `United Kingdom > France > Qing Empire > Russian Empire` (literacy).
7. `Brazil > United States > United Kingdom` (coerced share).
8. After 1 tick: `United Kingdom > Qing Empire` and `United Kingdom > Russian Empire` (revenue per head; formula-sensitive; t=0 revenue is 0 by construction).
9. After 12 ticks: `urban` rises for every ticked nation with `urban < dev`; `literacy` rises for every ticked nation with `literacy < 100` and `capacity > 0`; `output` rises for every ticked nation with `pop > 0`.

Soft plausibility band (logged, not auto-failed): at 2400 ticks, over all 204 fiscal polities, legitimacy p10–p90 range ≥ 10 points. Non-fiscal entities are excluded from this band only.

## 6. Save v3 and migration

- `encodeV3(world)` → canonical JSON: sorted keys, 6-decimal numbers.
- `decodeV3(json)` → validates version/engine/333 ids/invariants; throws `SaveError` otherwise.
- `migrateV2(v2)` → `createWorld({seed: 1804, year: v2.year, month: v2.month})`, using `profileAt` at the saved year (no fast-forward), `meta.legacyUi = {selected, mode, events, panel, split, legendCollapsed, visibleModules}`, provenance `prior`/confidence 0.4, `tick = 0`, fiscal history zeroed, debt seeded at 1.0× initial annual revenue (`output₀ × 0.08 × capacity₀ / 100`).
- Migrated worlds are **not** compared to replayed worlds: legacy closed form at the saved date differs from tick dynamics by construction.
- v2 payload field list confirmed against `main.js:2651-2666`; `world-atlas-v2` key is untouched in 013.
- Round-trip gate: `decodeV3(encodeV3(w))` deep-equals `w` exactly (6 dp).

## 7. Determinism

- Seeded mulberry32; `clock.rngState` persisted. Stage 1 draws no random numbers; RNG state stays unchanged.
- No `Date.now`, `Math.random`, or object-key-order dependence in `tickMonth`.
- `worldHash` = FNV-1a 32-bit over canonical JSON.
- Gate: same seed + state → identical hash after 1, 12 and 120 ticks; save + load + one tick → identical hash. Date after 12 ticks from `{year: 1804, month: 2}` is `{year: 1805, month: 2}`; after 120 ticks, `{year: 1814, month: 2}`.

## 8. Tests (`npm run test:engine`)

- `state.test.js`: 333 ids, 204/129 fiscal split, provenance counts 24/309, class sums 100 ± 0.5, invariants, Antarctica pop 0, `debt === round6(output₀ × 0.08 × capacity₀ / 100)` for every fiscal entity.
- `tick.test.js`: pop/output/revenue move over 12 ticks; bounds; fiscal vs non-fiscal; zero-pop/unexplored skip; determinism hash; `debt ≤ 3 × annualRevenue + 1e-9` at t=1/120/2400 for every fiscal entity; ceiling share ≤ 50% over 2400; exactly one zero-revenue fiscal entity (Antarctica); **120-tick stability**: debt-direction sign flips ≤ 1% of fiscal nation-months and max month-over-month `|Δexpense| / expense ≤ 0.05`.
- `save.test.js`: round-trip, size < 250 KB, unknown version rejected, v2 migration preserves clock/UI fields.
- `perf.test.js`: 100 ticks < 1 s; p95 tick < 5 ms after 5 warm-up ticks.
- `anchors.test.js`: golden table exact; checks 1–9; soft 2400-tick legitimacy band logged.
- UI regression: existing 17 Playwright tests pass unchanged.

## 9. Gates

| Gate               | Measure                                                                                                                                                                                                                                       |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1 entities        | 333 total, 204 fiscal / 129 non-fiscal, exact ids; Antarctica pop 0                                                                                                                                                                           |
| G2 determinism     | identical hashes at 1/12/120 ticks; date assertions; save/load replay identical                                                                                                                                                               |
| G3 invariants      | state-only: finite; `pop/output/revenue/expense/debt >= 0`; `{dev,urban,literacy,capacity,legitimacy,unrest} ∈ [0,100]`; `confidence ∈ [0,1]`; class sum 100 ± 0.5 (all 333). `assertInvariants` / `decodeV3` use this set only; no tick loop |
| G4 persistence     | v3 exact round-trip; v2 migration; size < 250 KB                                                                                                                                                                                              |
| G5 performance     | 100 ticks < 1 s; p95 < 5 ms                                                                                                                                                                                                                   |
| G6 calibration     | golden fixture exact; 12 curated ≥ 0.6 + 3 prior/0.4; checks 1–9; soft band logged                                                                                                                                                            |
| G7 no regression   | 17/17 Playwright tests; `check` + `format:check` green                                                                                                                                                                                        |
| G8 evidence        | `wiki/evidence/013-phase-close-REPORT.md` with measured numbers                                                                                                                                                                               |
| G9 fiscal dynamics | `debt ≤ 3 × annualRevenue + 1e-9` at t=1/120/2400; ceiling share ≤ 50% over 2400; exactly one zero-revenue fiscal entity (Antarctica); capacity floor > 0; 120-tick stability (≤1% debt-direction flips, max `                                | Δexpense | /expense ≤ 0.05`) |

## 10. Dispatch and time control

- One worker, one tester, max 2 fix rounds.
- Worker touches only `src/engine/**`, `tests/engine/**`, `src/main.js` (imports only), `package.json`, `playwright.config.js`.
- Fast loop: `npm run test:engine` + `npm run check` + `npm run format:check`; run `npm run test:state` once after the `main.js` extraction, not every round.
- Phase close once: `npm run verify` (builds/publishes) + `npm run qa:grid` (unchanged artifact sanity). No repeated full pipeline.
- No world rebuild, no Playwright during fix rounds, no CSS/map edits.

## 11. Attack targets

- Tick constants (0.0037, 0.6, 0.02, 0.3, 0.5, legitimacy drift/fiscal signal).
- The 3× annual-revenue borrowing constraint plus the 8→12 % tax response and continuous 0→30 % austerity over 1–2× (is the ceiling share really ≤ 50 %, and does the response distort cross-national variation?).
- Whether `output` should include capital/tech (deferred; v0 is labour×dev).
- Fiscal units and the 8% tax assumption.
- v2 migration semantics (saved-date priors vs replay from 1804).
- Anchor ordinals and the Hawaiʻi prior residual.
- Save size and 6-dp rounding.

## 12. Open items before dispatch

None — spec-attack returned SOUND after 5 rounds (`wiki/evidence/013-spec-attack-REPORT.md`); dispatched 2026-11-27.
