import { clamp, round6 } from './util.js';
import { createRng } from './rng.js';
import { debtRatioOf, driftInterests, positionBase, shareOf } from './interests.js';
import { CONTRADICTION_IDS, CONTRADICTIONS, contradictionContext, deriveTier } from './contradictions.js';
import { checkRupture, runCabinet } from './cabinet.js';
import { principalOf, refreshExpression } from './instruments.js';
import { recordMonth } from './bulletins.js';
import { worldStep } from './world.js';
import {
  COMMODITY_IDS,
  ROUTE_REFRESH_MONTHS,
  blockadeStrengthOf,
  computeFlows,
  refreshTrade,
} from './trade.js';
import { applyTradeRevenue } from './prices.js';
import { blockadeLegitimacyDelta, blockadeRevenueCut, computeBlockadeStrengths } from './blockade.js';
import { ideaDemandDelta } from './ideas.js';
import { techGrowthFactors } from './technology.js';

const CONTRADICTION_INPUT = Object.fromEntries(CONTRADICTIONS.map((entry) => [entry.id, entry.input]));

// §10: any commodity price moving more than 15 % in one month files a trade_shock.
function tradeShockOf(before, after) {
  const moves = [];
  for (let c = 0; c < before.length; c++) {
    if (!(before[c] > 0)) continue;
    const change = (after[c] - before[c]) / before[c];
    if (Math.abs(change) > 0.15) {
      moves.push({ commodity: COMMODITY_IDS[c], change: round6(change), from: before[c], to: after[c] });
    }
  }
  return moves;
}

// §2.6: the national-question contradiction moves the legitimacy target by tier.
function nationalQuestionLegitimacyDelta(nation) {
  const entry = nation.contradictions['national-question'];
  if (entry === undefined) return 0;
  const tier = deriveTier(entry.intensity);
  if (tier === 'trenchant') return -2;
  if (tier === 'antagonistic') return -5;
  return 0;
}

// §3.4: technology multipliers apply from the previous tick's levels; `tickMaterial` passes
// `world = null`, so the 013 material gates stay inert (all factors are 1).
function tickNation(world, nation, blockades = null) {
  const tech = techGrowthFactors(world, nation);
  nation.pop = round6(nation.pop * (1 + (0.0037 / 12) * tech.pop));

  const outputPerHead = 0.5 + nation.dev / 50;
  nation.output = round6(nation.pop * outputPerHead * tech.output);

  const strength = blockadeStrengthOf(blockades, nation.id);

  if (nation.fiscal) {
    const baseAnnual = nation.output * 0.08 * (nation.capacity / 100);
    const taxRate = 0.08 + 0.04 * clamp(nation.debt / Math.max(3 * baseAnnual, 1e-9), 0, 1);
    const taxRevenue = round6((nation.output * taxRate * (nation.capacity / 100)) / 12);
    // §5.2: annualRevenue stays tax-only for austerity and the 3x debt ceiling.
    const annualRevenue = taxRevenue * 12;
    const ratio = annualRevenue > 0 ? nation.debt / annualRevenue : 0;
    const austerity = 1 - 0.3 * clamp((ratio - 1) / 1, 0, 1);
    const primary = ((0.05 * nation.output) / 12) * austerity;
    nation.expense = round6(primary + (0.03 * nation.debt) / 12);

    // §5.2/§6.2: trade revenue is added after tax, then the blockade cut applies once.
    // The material-only helper (`tickMaterial`, no snapshot) keeps trade out of the step.
    const trade = blockades ? (nation.tradeRevenue ?? 0) : 0;
    const total = taxRevenue + trade - blockadeRevenueCut(strength, trade);
    nation.revenue = round6(Math.max(0, total));
    nation.debt = round6(Math.max(0, nation.debt + nation.expense - nation.revenue));

    if (annualRevenue > 0 && nation.debt > 3 * annualRevenue) nation.debt = round6(3 * annualRevenue);
  } else {
    nation.revenue = 0;
    nation.expense = 0;
    nation.debt = 0;
  }

  nation.dev = round6(
    clamp(nation.dev + ((0.6 * (nation.capacity / 100) * (1 - nation.dev / 100)) / 12) * tech.dev, 0, 100),
  );
  nation.urban = round6(
    clamp(nation.urban + ((0.02 * (nation.dev - nation.urban)) / 12) * tech.urban, 0, 100),
  );
  nation.literacy = round6(
    clamp(
      nation.literacy + ((0.3 * (nation.capacity / 100) * (1 - nation.literacy / 100)) / 12) * tech.literacy,
      0,
      100,
    ),
  );
  nation.capacity = round6(
    clamp(
      nation.capacity + ((0.5 * (nation.capacity / 100) * (1 - nation.capacity / 100)) / 12) * tech.capacity,
      0,
      100,
    ),
  );

  const fiscalSignal = clamp(
    (nation.revenue - nation.expense) / Math.max(nation.output / 12, 0.001),
    -0.5,
    0.5,
  );
  // §6.3: the blockade channel raises derived unrest through the legitimacy target.
  const targetLegitimacy =
    40 + 0.4 * nation.dev + blockadeLegitimacyDelta(strength) + nationalQuestionLegitimacyDelta(nation);
  nation.legitimacy = round6(
    clamp(nation.legitimacy + (targetLegitimacy - nation.legitimacy) / 120 + 0.5 * fiscalSignal, 0, 100),
  );
  nation.unrest = round6(clamp(100 - nation.legitimacy + (100 - nation.dev) * 0.18, 0, 100));
}

// Material shortfall streak (§6 material_shortfall): revenue < expense for consecutive months.
function trackShortfall(nation) {
  if (nation.revenue < nation.expense) nation.shortfallMonths += 1;
  else nation.shortfallMonths = 0;
}

// §4 contradiction drift with the context built once per nation (§4 state machine, identical
// arithmetic to driftContradictions; the pinned detail lives in contradictions.js).
export function driftContradictionsShared(nation) {
  const context = contradictionContext(nation);
  for (let i = 0; i < CONTRADICTION_IDS.length; i++) {
    const id = CONTRADICTION_IDS[i];
    const entry = nation.contradictions[id];
    if (entry === undefined) continue;
    const target = round6(100 * clamp(CONTRADICTION_INPUT[id](context), 0, 1));
    entry.intensity = round6(clamp(entry.intensity + (target - entry.intensity) / 24, 0, 100));
    entry.organisation = round6(
      clamp(entry.organisation + ((entry.intensity / 100) * (1 - entry.organisation / 100)) / 2, 0, 100),
    );
  }
  return nation;
}

// §3.4 power refresh with the pop term hoisted (§8: power is recomputed each tick from the
// current shares; identical arithmetic to interests.refreshPowers).
const POSITION_BASES = new Map();

function positionBaseCached(id, regime) {
  const key = `${regime}|${id}`;
  let base = POSITION_BASES.get(key);
  if (base === undefined) {
    base = positionBase(id, regime);
    POSITION_BASES.set(key, base);
  }
  return base;
}

export function refreshPowersShared(nation) {
  const popTerm = Math.pow(nation.pop, 0.4);
  for (const id of Object.keys(nation.interests)) {
    const entry = nation.interests[id];
    const share = shareOf(id, nation);
    const position = positionBaseCached(id, nation.regime) + 0.5 * entry.legal;
    entry.power = round6(
      popTerm * Math.pow(share / 100, 0.85) * position * (0.3 + (0.7 * entry.organisation) / 100),
    );
  }
  return nation;
}

// Material step only (013 fiscal-chatter gate, per §9 G10 supersession).
export function tickMaterial(world) {
  for (const id of Object.keys(world.nations).sort()) {
    const nation = world.nations[id];
    if (nation.kind === 'unexplored') continue;
    if (!(nation.pop > 0)) continue;
    tickNation(null, nation);
    trackShortfall(nation);
  }
  return world;
}

function snapshot(nation) {
  const tiers = {};
  const loyalties = {};
  for (const id of Object.keys(nation.contradictions).sort()) {
    tiers[id] = deriveTier(nation.contradictions[id].intensity);
  }
  for (const id of Object.keys(nation.interests).sort()) loyalties[id] = nation.interests[id].loyalty;
  return {
    tiers,
    loyalties,
    principal: principalOf(nation.contradictions),
    debtRatio: debtRatioOf(nation),
  };
}

export function tickMonth(world, options = {}) {
  const clock = world.clock;
  clock.tick += 1;
  clock.month += 1;
  if (clock.month > 11) {
    clock.month = 0;
    clock.year += 1;
  }

  // §1: blockade snapshot and trade flows are computed once at the top of the tick,
  // after the clock increment and before step 1. Same snapshot feeds material and world.
  const blockades = computeBlockadeStrengths(world);
  if (clock.tick % ROUTE_REFRESH_MONTHS === 0) refreshTrade(world, { blockades });
  const flows = computeFlows(world, { blockades });
  applyTradeRevenue(world, { flows, blockades });
  const pricesBefore = [...world.trade.prices];

  const ids = Object.keys(world.nations).sort();
  const outcomes = [];
  const rng = createRng(clock.rngState);
  let playerBefore = null;

  for (const id of ids) {
    const nation = world.nations[id];
    if (nation.kind === 'unexplored') continue;
    if (!(nation.pop > 0)) continue;

    // 1. material
    if (id === world.player) playerBefore = snapshot(nation);
    tickNation(world, nation, blockades);
    trackShortfall(nation);

    // 2. interests (drift), with the previous tick's idea demand deltas
    driftInterests(nation, (id) => ideaDemandDelta(world, nation, id));
    refreshPowersShared(nation);

    // 3. contradictions (target/intensity/org/tier/rank)
    driftContradictionsShared(nation);
    for (let c = 0; c < CONTRADICTION_IDS.length; c++) {
      const entry = nation.contradictions[CONTRADICTION_IDS[c]];
      if (entry !== undefined) refreshExpression(entry);
    }

    // 4. cabinets
    runCabinet(world, nation, rng, options);

    // 5. outcomes
    const rupture = checkRupture(world, nation);
    if (rupture) outcomes.push(rupture);
  }

  // 6. world: relation drift, diplomacy, trade step, war resolution and peace terms
  const worldEvents = worldStep(world, rng, [], { blockades, flows });
  const tradeShock = tradeShockOf(pricesBefore, world.trade.prices);

  clock.rngState = rng.getState();

  // 7. records
  recordMonth(world, { before: playerBefore, outcomes, worldEvents, tradeShock });
  return world;
}
