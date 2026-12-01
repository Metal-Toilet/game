# ADR-005 — Simulation framework: theory, current model, intended loop

**Status:** accepted (framework reference) · **Date:** 2026-11-26 · **Related:** spec 006 (draft), ADR-002/003
**Scope:** this page is the canonical statement of _what the simulation is trying to be_. It records the implemented model, its theoretical base, the known weakness in contradiction handling, and the intended gameplay loop. It does not change code.

## 1. Design stance

A **structural** historical simulation, not an event script. Every polity is derived from a base profile, its 1804 _kind_ (sovereign/colony/client/vassal/tributary/…) and _region_, then evolved through time; the map plates are analytical lenses over the same underlying nation model. The vocabulary is historical-materialist political economy inside a world-system frame.

## 2. Theoretical base (loose, not dogmatic)

The model operationalises five layers:

1. **Productive forces vs relations of production.** Output, development, urbanisation, literacy, infrastructure, technology on one side; ownership, surplus extraction, coercion, class composition on the other. Institutional "fit" is the base/superstructure gap made numeric.
2. **Social formations, not stages.** Each polity is typed by its dominant relation of production — industrial wage labour, peasant agriculture, plantation/coerced labour, commercial/mercantile, pastoral/communal — and these coexist unevenly across the globe (uneven and combined development).
3. **Class as relation.** Eight classes whose shares shift with development and coercion; interests are organised (landed elites, employers, merchant networks, bureaucratic strata, peasant communities); the state is a condensation of forces, not a neutral referee.
4. **Contradictions.** Each formation carries a principal antagonism, with secondary contradictions in reserve and intensity derived from unrest.
5. **World-system position.** Core/semi-periphery/periphery, unequal exchange, capital circuits, financial/naval hegemony, colonial legal status, the national question.

### Thinkers the design borrows from

| Thinker / school                          | Borrowed                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------ |
| Marx (Capital, Grundrisse, 18th Brumaire) | Forces/relations, surplus, class as relation, state as relation of forces            |
| Mao ("On Contradiction")                  | Principal vs secondary contradictions; antagonistic vs non-antagonistic; rank shifts |
| Althusser                                 | Overdetermination — crises as several contradictions condensing; the "fit" problem   |
| Trotsky                                   | Uneven and combined development                                                      |
| Wallerstein, Arrighi, Amin                | World-system, hegemony cycles, capital circuits                                      |
| Emmanuel, Prebisch–Singer                 | Unequal exchange, terms-of-trade asymmetry                                           |
| Hobson, Lenin                             | Imperialism, finance capital, colonial extraction                                    |
| Gramsci                                   | Hegemony/consent distinct from coercion (legitimacy vs capacity)                     |
| Weber, English School (Bull)              | State capacity; recognition/sovereignty as status                                    |
| Polanyi                                   | Double movement; market expansion vs social protection                               |
| Chayanov, Wolf, Scott                     | Peasant economy, moral economy, everyday resistance                                  |
| Williams, Mintz, Baptist                  | Plantation/coerced labour as a productive system                                     |
| Moore, Skocpol, Anderson                  | Class coalitions and state breakdown                                                 |
| Rodney, Frank                             | Underdevelopment as produced                                                         |
| Hobsbawm, Lenin (national question)       | Nations, national movements, imperial subjecthood                                    |

## 3. Current implemented model (as built)

Profile inputs: `pop, dev, urban, literacy, gdp, capacity, legitimacy, archetype` from 24 curated profiles or region×kind priors.

| Variable                | Rule                                                            |
| ----------------------- | --------------------------------------------------------------- |
| Population              | `pop × 1.0037^years`                                            |
| Development             | `dev + (years/200) × (23 industrial / 14 otherwise)`            |
| Urbanisation / literacy | `+progress×33` / `+progress×46`                                 |
| GDP                     | `gdp × 1.012^years`                                             |
| Capacity                | `+progress×12`                                                  |
| Legitimacy              | `± sin(years/9) × 4`                                            |
| Owner surplus           | industrial `38+7·progress`; plantation 46; agrarian 29; else 34 |
| Unrest                  | `100 − legitimacy + (100 − dev)×0.18`                           |
| Fit                     | `capacity×0.6 + legitimacy×0.4`                                 |
| World position          | dev >65 core · >43 semi-periphery · else periphery              |

`progress = (year−1804)/200` (horizon 1804→2004). Classes: 8 classes with archetype presets, shifted toward wage labour over time, coerced overrides (US 16%, Brazil 28%, Haiti 5%). Contradictions: principal pair per polity/archetype; severity Contained <42 / Intensifying / Antagonistic >65. Politics: capacity, legitimacy, fit, recognition by kind; alliances, national question, military and world-economy tables.

**Play loop today:** advance month → 5.5% chance of a seeded chronicle event → re-render. Orders (`pendingMethod`, `pendingResolution`) are **previews only** — nothing mutates world state. Time changes profiles deterministically; events do not feed back; decisions do not alter legitimacy, unrest, classes or output.

## 4. The known weakness: contradiction "resolution" is too simple

The current UI offers four named resolution paths (reform / co-optation / repression / rupture). That is theoretically wrong and is superseded by spec 006:

- A contradiction is a **relation between forces with a trajectory**, not a menu item. Outcomes must be _emergent_ from the balance of forces, accumulated pressure and prior actions — the player shifts the balance, they do not choose the ending.
- The four labels collapse distinct acts: reform can split the ruling bloc or accelerate organisation; repression suppresses expression while deepening antagonism (latent organisation, legitimacy loss, later explosion); co-optation reshapes the bloc (new clients, new enemies); rupture is a threshold event that happens _to_ the state, not a button.
- Principal contradictions **accumulate, interact and change rank** (Mao). A crisis is usually a condensation of several (fiscal + agrarian + colonial + legitimacy — overdetermination), so crises must be bundles, not single-choice events.

## 5. Intended gameplay loop (canonical statement)

Each month the simulation surfaces **bulletins** rather than menus: a crisis maturing in a province, a petition from weavers, a treasury shortfall, a planter demand, a foreign dispatch. The player reads them as symptoms of underlying contradictions — which antagonism is accumulating, which secondary one is becoming principal, which interests are aligned or drifting — and responds through the state's instruments: money, law, force, patronage, ideology, construction, diplomacy.

Alongside crises the player permanently manages the **coalition that is the nation**: landowners, merchants, industrialists, artisans, workers, peasants, clergy, officials, soldiers — each with power, demands, organisation and loyalty. The player rewards, divides, concedes to or suppresses them; every choice reshapes who supports the state, who can be mobilised against it, and which crises become possible. The interests are both the medium through which crises arrive and the means of governing.

Underneath both sit the long-horizon decisions: what to build (infrastructure), how to institutionalise power (law, representation, coercion), and how to place the nation in the world (trade, empire, alliances, war). These set the terrain for next month's bulletins.

**Loop:** advance → read bulletins → diagnose the balance of forces → act through instruments → interests and contradictions shift (often against intent) → advance again. Outcomes emerge; the player steers a system, not a decision tree.

## 6. Consequences for the build

- Per-nation **persistent state** (not recomputed only from 1804 + elapsed years).
- **Interest groups as actors**: power, demands, organisation, loyalty, stance; managed through instruments.
- **Contradictions as state machines**: poles, intensity, organisation, institutional channel, rank; principal/secondary shifts; overdetermined crises.
- **Bulletin feed** generated from contradictions + interests + foreign/system events on month advance; triage, not menu picks.
- **Instruments with costs and side effects**: budget, legislation, coercion, patronage, ideology, infrastructure, diplomacy — feeding back onto interests and contradictions.
- Existing map plates and dossier stay as **lenses** over the new state.

Design and open questions are carried in `wiki/specs/006-crisis-interests-engine.md` (draft; not dispatched).
