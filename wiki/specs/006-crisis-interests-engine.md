# Spec 006 — Crisis & interests engine (design draft; superseded in shape)

**Status:** **superseded by ADR-006** — retained only for the interest/contradiction/bulletin model wording. Do not dispatch this file; write a new engine spec (013) from ADR-005 + ADR-006, pin its open questions, and spec-attack it.
**Related:** ADR-005 (framework), ADR-006 (world-engine architecture), spec 011 (grid substrate).

## Objective

Replace the four-button contradiction resolution with an emergent loop: each month produces **bulletins** (crises, demands, reports, dispatches); the player diagnoses the balance of forces and acts through **instruments**; **interests** and **contradictions** shift as a result — often against intent — and the effects persist in per-nation state. The map plates and dossier become lenses over that state.

## Core concepts

### 1. Nation state (persistent, monthly tick)

Extends the current profile with mutable state (deltas applied by actions/outcomes, not just recomputation from 1804):
`capital, revenue, debt, legitimacy, capacity, unrest, coercionBudget, patronage, organisation(per class), classShares, infrastructure, tech, recognition, warStatus`.
The 1804 priors remain the initial condition; the deterministic 200-year extrapolation stays only as a fallback/reference, not as the live evolution.

### 2. Interests (actors)

Interest groups derived from the class structure, each with `power, organisation, demand, loyalty, stance, resources`:
landowners · industrialists/employers · merchants/finance · artisans · wage workers · peasants · clergy/ideologues · officials/bureaucracy · military · colonial planters/dependency interests (per situation).
Interests can be rewarded, divided, conceded to, co-opted, suppressed, or mobilised; their loyalty/organisation feeds both crisis generation and the state's capacity to act. This is the "balancing/suppressing/etc" layer — not a side mechanic.

### 3. Contradictions (state machines, not buttons)

Each contradiction: `poles (forces A ↔ B), intensity 0–100, antagonism (latent/trenchant/antagonistic), organisation, institutionalChannel, rank (principal/secondary)`.

- Intensity accumulates from material conditions and from prior actions; organisation accumulates from suppression, exclusion, and unaddressed demands.
- **Principal contradiction can shift over time** (Mao); a "resolved" contradiction can reappear as latent organisation.
- **Overdetermination (Althusser):** crises are condensations of several contradictions; a bulletin carries a bundle, not one label.
- Outcomes are **emergent thresholds/balance results** (e.g. rupture when antagonism × organisation × fiscal weakness crosses bounds), never menu picks. Player actions change the balance; they do not choose the ending.

### 4. Bulletins (the feed)

On month advance, generate bulletins from: contradiction intensity crossings, interest loyalty/organisation thresholds, material shortfalls (fiscal, food, labour), infrastructure failures, and foreign/system events. Each bulletin: `id, date, source, target, contradictions[], interests[], stakes, deadline, available instruments`.
Chronicle becomes the bulletin archive; workbench queue shows domain-filtered pending bulletins.

### 5. Instruments (actions with costs and side effects)

Budget (spend/tax/borrow) · legislation (property, labour, representation, religion) · coercion (police, army, emergency powers) · patronage (offices, honours, contracts) · ideology (church, press, schools) · infrastructure (roads, canals, ports, telegraph) · diplomacy (treaty, alliance, sanctions, war) · colonial administration.
Each instrument: cost, immediate effect, side effects on interests/contradictions, and legitimacy/coercion trade-offs. All effects are deltas on the persistent state.

## Loop

```
month advance
  → tick: material conditions, interests drift, contradiction accumulation
  → bulletins generated (crisis condensations + demands + dispatches)
  → player reads: balance of forces, rank of contradictions, coalition state
  → player acts through instruments (multiple actions possible; each has cost/side effect)
  → outcomes resolve emergently at thresholds/end of month
  → interests and contradictions shifted; state persisted
  → next month
```

Decisions are continuous pressure management, not discrete "resolution paths": e.g. repression may suppress a strike while raising latent organisation and lowering legitimacy; a concession may split the ruling bloc and convert a principal contradiction into a secondary one; ignoring a secondary contradiction can promote it when a material shock lands.

## UI implications (design level)

- Bulletin inbox = chronicle; each bulletin opens a _situation view_ (poles, interests, stakes, instruments), not a 4-option dialog.
- Dossier gains a **balance-of-forces** reference tab (interests + contradiction register) in addition to current reference tabs.
- Workbench screens become instrument desks; the decision queue lists pending bulletins per domain.
- Map plates remain lenses (political, formations, classes, institutions, contradictions, empire, infrastructure) driven by the new state.

## Gates to define at dispatch (not yet pinned)

G1 determinism/replay (seeded, save/load round-trip of full state).
G2 interest dynamics: each instrument measurably moves at least one interest + one contradiction; suppressing raises latent organisation; no dead-end actions.
G3 contradiction state machine: principal/secondary rank can shift; outcomes only occur via thresholds (no explicit "choose outcome" UI); a crisis bundle references ≥2 contradictions in at least one scenario.
G4 bulletin generation: each month produces 0–n bulletins consistent with state; chronicle/queue reflect them; no random event bypasses the state model.
G5 regression: map plates, dossier reference tabs, time controls, save/load, debug API intact; published build refreshed at close.

## Open questions (must be pinned before dispatch)

1. Granularity of instruments (how many per domain; cooldown/cost model).
2. Interest count per nation (fixed 10 vs derived from class shares) and per-nation persistence vs global model.
3. Antagonism thresholds and crisis "bundles" — which formulas (to be prototyped and spec-attacked numerically).
4. AI/foreign nations: live simulation vs scripted pressure; how their contradictions feed diplomacy.
5. Whether the 1804→2004 extrapolation is retired immediately or kept as a fallback.
6. Save format v3 and migration from the current version.
7. Player attention budget: how many bulletins per month before triage becomes noise.
