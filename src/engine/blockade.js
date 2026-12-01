import { round6 } from './util.js';
import { techNavyFactor } from './technology.js';

// Spec 016 §6 — blockade strength per war and its per-nation effects.
// The snapshot is computed once at the top of `tickMonth` and is never persisted.

export const BLOCKADE_MIN_NAVY = 20;
export const BLOCKADE_MIN_ADVANTAGE = 15;
export const BLOCKADE_MAX_STRENGTH = 0.8;
export const BLOCKADE_FLOW_FACTOR = 0.7;
export const BLOCKADE_REVENUE_CUT = 0.5;
export const BLOCKADE_LEGITIMACY_TARGET = 5;
export const WORLD_LOG_CAP = 120;

// §3.4: effective navy = stored navy × navy factor (tick-0 inert); stored navy is unchanged.
export function maxNavyOf(world, ids) {
  let max = 0;
  for (const id of ids) {
    const nation = world.nations[id];
    if (!nation) continue;
    const effective = nation.navy * techNavyFactor(world, nation);
    if (effective > max) max = effective;
  }
  return max;
}

function leadNavy(world, ids) {
  let lead = null;
  let max = -Infinity;
  for (const id of [...ids].sort()) {
    const nation = world.nations[id];
    if (!nation) continue;
    if (nation.navy > max) {
      max = nation.navy;
      lead = id;
    }
  }
  return lead;
}

// §6.1: Δ = |maxNavy(A) − maxNavy(B)|; a blockade needs Δ ≥ 15 and max navy ≥ 20.
// The weaker-navy side is blockaded; the stronger-navy side never is.
export function warBlockade(world, war) {
  const navyA = maxNavyOf(world, war.sides.A);
  const navyB = maxNavyOf(world, war.sides.B);
  const advantage = Math.abs(navyA - navyB);
  if (advantage < BLOCKADE_MIN_ADVANTAGE) return null;
  if (Math.max(navyA, navyB) < BLOCKADE_MIN_NAVY) return null;
  const strength = Math.min(advantage / (advantage + 40), BLOCKADE_MAX_STRENGTH);
  const blockadedSide = navyA < navyB ? 'A' : 'B';
  const blockaderSide = blockadedSide === 'A' ? 'B' : 'A';
  const blockadedIds = [...war.sides[blockadedSide]].sort();
  const blockaderIds = [...war.sides[blockaderSide]].sort();
  return {
    strength,
    advantage,
    navy: { A: navyA, B: navyB },
    blockadedIds,
    blockaderIds,
    blockader: leadNavy(world, blockaderIds),
    blockaded: leadNavy(world, blockadedIds),
  };
}

// A nation blockaded by several wars takes the maximum strength.
export function computeBlockadeStrengths(world) {
  const strengths = new Map();
  for (const war of world.wars) {
    const info = warBlockade(world, war);
    if (!info) continue;
    for (const id of info.blockadedIds) {
      if (info.strength > (strengths.get(id) ?? 0)) strengths.set(id, info.strength);
    }
  }
  return strengths;
}

// §6.1 seed snapshot — numerically identical to the per-tick snapshot (worker A's
// `trade.js` re-exports this function so there is only one implementation).
export function seedBlockadeStrengths(world) {
  return computeBlockadeStrengths(world);
}

// §6.2 effect channels.
export function blockadeFlowFactor(strength) {
  return 1 - BLOCKADE_FLOW_FACTOR * strength;
}

export function blockadeRevenueCut(strength, tradeRevenue) {
  return BLOCKADE_REVENUE_CUT * strength * tradeRevenue;
}

export function blockadeLegitimacyDelta(strength) {
  return -BLOCKADE_LEGITIMACY_TARGET * strength;
}

function pushWorldLog(world, entry) {
  const log = world.records.worldLog;
  log.push(entry);
  while (log.length > WORLD_LOG_CAP) log.shift();
}

// §10: a war first appears at the trade step with `months === 0`; log one start entry
// per blockaded war. Returns bulletin-facing events (worldLog entries stay 5-key).
export function recordBlockadeStarts(world, blockades) {
  const events = [];
  for (const war of world.wars) {
    if (war.months !== 0) continue;
    const info = warBlockade(world, war);
    if (!info) continue;
    const top = blockades && typeof blockades.get === 'function' ? blockades.get(info.blockaded) : undefined;
    const strength = top === undefined ? info.strength : top;
    if (!(strength > 0)) continue;
    pushWorldLog(world, {
      tick: world.clock.tick,
      kind: 'blockade',
      actor: info.blockader,
      target: info.blockaded,
      strength: round6(strength),
    });
    events.push({
      kind: 'blockade',
      actor: info.blockader,
      target: info.blockaded,
      targets: info.blockadedIds,
      strength: round6(strength),
      warId: war.id,
    });
  }
  return events;
}
