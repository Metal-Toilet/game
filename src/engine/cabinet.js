import { round6 } from './util.js';
import {
  INSTRUMENTS,
  alignmentInto,
  alignmentVector,
  contextInto,
  executeInstrument,
  feasibilityAt,
  feasibilityFrom,
  financeInto,
  instrumentById,
  onCooldown,
  pruneRecentActions,
  saturationOf,
  usedRecently,
  utilityAt,
  utilityContext,
} from './instruments.js';
import { debtRatioOf, rulingBlocFor } from './interests.js';
import { CONTRADICTION_IDS } from './contradictions.js';

const OUTCOME_CAP = 240;

// §0/§5: 2 instruments/month, +1 at capacity >= 70.
export function cabinetBudget(nation) {
  return 2 + (nation.capacity >= 70 ? 1 : 0);
}

// Scratch objects reused per nation-month (synchronous, single-threaded).
const SCRATCH_CONTEXT = {};
const SCRATCH_VECTOR = new Float64Array(INSTRUMENTS.length);
const SCRATCH_FINANCE = {};

function recordOutcome(world, nation, contradiction, kind, instrument) {
  const outcomes = world.records.outcomes;
  outcomes.push({
    nation: nation.id,
    contradiction,
    kind,
    instrument: instrument ?? null,
    tick: world.clock.tick,
    date: { year: world.clock.year, month: world.clock.month },
  });
  if (outcomes.length > OUTCOME_CAP) outcomes.splice(0, outcomes.length - OUTCOME_CAP);
  return outcomes[outcomes.length - 1];
}

export const OUTCOME_COOLDOWN_MONTHS = 12;

export function hasRecentOutcome(world, nationId, contradictionId, months = OUTCOME_COOLDOWN_MONTHS) {
  const outcomes = world.records.outcomes;
  for (let i = outcomes.length - 1; i >= 0; i--) {
    const outcome = outcomes[i];
    if (outcome.nation !== nationId || outcome.contradiction !== contradictionId) continue;
    return world.clock.tick - outcome.tick < months;
  }
  return false;
}

// Near-tie rule: the next-highest utility within 5 % of the best remaining one is a tie;
// one rng.nextFloat() per tie decides which of the tied instruments is taken.
const SCRATCH_UTILITY = new Float64Array(INSTRUMENTS.length);
const SCRATCH_TAKEN = new Uint8Array(INSTRUMENTS.length);

export function cabinetChoices(world, nation, rng, context = null, options = {}) {
  const ctx = context ?? contextInto(nation, SCRATCH_CONTEXT);
  const vector = context === null ? alignmentInto(ctx, SCRATCH_VECTOR) : alignmentVector(ctx);
  const utilities = SCRATCH_UTILITY;
  const taken = SCRATCH_TAKEN;
  const tick = world.clock.tick;
  const biasTwice = Boolean(options.biasTwice);
  const exclude = options.exclude ?? null;
  taken.fill(1);
  let available = 0;
  for (let i = 0; i < INSTRUMENTS.length; i++) {
    const instrument = INSTRUMENTS[i];
    if (exclude !== null && exclude.includes(instrument.id)) continue;
    if (onCooldown(nation, instrument, tick)) continue;
    const f = feasibilityAt(i, ctx);
    if (!(f > 0)) continue;
    utilities[i] = utilityAt(
      instrument,
      i,
      vector,
      ctx,
      f,
      biasTwice,
      saturationOf(nation, instrument.id, tick),
    );
    taken[i] = 0;
    available += 1;
  }
  const budget = options.slots ?? cabinetBudget(nation);
  const chosen = [];
  // §5 diversity rotation: the last slot goes to the highest-utility feasible instrument the
  // nation has not executed in the previous 12 months (top-utility once all were used).
  while (chosen.length < budget - 1 && available > 0) {
    let bestIndex = -1;
    let bestUtility = -Infinity;
    for (let i = 0; i < INSTRUMENTS.length; i++) {
      if (taken[i]) continue;
      if (bestIndex === -1 || utilities[i] > bestUtility) {
        bestIndex = i;
        bestUtility = utilities[i];
      }
    }
    const tolerance = Math.abs(bestUtility) * 0.05;
    let tied = 0;
    for (let i = 0; i < INSTRUMENTS.length; i++) {
      if (!taken[i] && utilities[i] >= bestUtility - tolerance) tied += 1;
    }
    let pick = bestIndex;
    if (tied > 1) {
      let target = Math.floor(rng.nextFloat() * tied) % tied;
      for (let i = 0; i < INSTRUMENTS.length; i++) {
        if (taken[i] || utilities[i] < bestUtility - tolerance) continue;
        if (target === 0) {
          pick = i;
          break;
        }
        target -= 1;
      }
    }
    taken[pick] = 1;
    available -= 1;
    chosen.push(INSTRUMENTS[pick].id);
  }
  if (chosen.length < budget && available > 0) {
    let pick = -1;
    let bestUtility = -Infinity;
    for (let i = 0; i < INSTRUMENTS.length; i++) {
      if (taken[i]) continue;
      if (usedRecently(nation, INSTRUMENTS[i].id, tick)) continue;
      if (utilities[i] > bestUtility) {
        bestUtility = utilities[i];
        pick = i;
      }
    }
    if (pick === -1) {
      for (let i = 0; i < INSTRUMENTS.length; i++) {
        if (taken[i]) continue;
        if (utilities[i] > bestUtility) {
          bestUtility = utilities[i];
          pick = i;
        }
      }
    }
    if (pick !== -1) {
      taken[pick] = 1;
      chosen.push(INSTRUMENTS[pick].id);
    }
  }
  return chosen;
}

// Conservative default fill: highest-utility fiscal/coercive instrument, ideology bias applied twice.
export function conservativeDefault(world, nation, exclude = [], context = null) {
  const ctx = context ?? contextInto(nation, SCRATCH_CONTEXT);
  const vector = context === null ? alignmentInto(ctx, SCRATCH_VECTOR) : alignmentVector(ctx);
  let best = null;
  for (let i = 0; i < INSTRUMENTS.length; i++) {
    const instrument = INSTRUMENTS[i];
    if (instrument.family !== 'fiscal' && instrument.family !== 'coercive') continue;
    if (exclude.includes(instrument.id)) continue;
    if (onCooldown(nation, instrument, world.clock.tick)) continue;
    const f = feasibilityAt(i, ctx);
    if (!(f > 0)) continue;
    const utility = utilityAt(
      instrument,
      i,
      vector,
      ctx,
      f,
      true,
      saturationOf(nation, instrument.id, world.clock.tick),
    );
    if (!best || utility > best.utility) best = { id: instrument.id, utility };
  }
  return best ? best.id : null;
}

function runOne(world, nation, instrumentId, target, finance) {
  const result = executeInstrument(world, nation, instrumentId, { target, finance });
  if (!result) return null;
  const instrument = instrumentById(instrumentId);
  for (const reduction of result.reductions) {
    if (instrument.family !== 'fiscal' && instrument.family !== 'legislative') continue;
    if (hasRecentOutcome(world, nation.id, reduction.contradiction)) continue;
    recordOutcome(world, nation, reduction.contradiction, 'concession', instrumentId);
  }
  for (const suppression of result.suppressions) {
    if (instrument.family !== 'coercive') continue;
    if (hasRecentOutcome(world, nation.id, suppression.contradiction)) continue;
    recordOutcome(world, nation, suppression.contradiction, 'repression', instrumentId);
  }
  return result;
}

export function runCabinet(world, nation, rng, options = {}) {
  if (!nation.interests || Object.keys(nation.interests).length === 0) return [];
  const budget = cabinetBudget(nation);
  const executed = [];
  const isPlayer = world.player === nation.id;
  pruneRecentActions(nation, world.clock.tick);

  if (isPlayer) {
    const actions = Array.isArray(options.playerActions) ? options.playerActions : [];
    for (const action of actions) {
      if (executed.length >= budget) break;
      const id = typeof action === 'string' ? action : action && action.instrument;
      if (!id || executed.includes(id)) continue;
      const instrument = instrumentById(id);
      if (!instrument) continue;
      if (onCooldown(nation, instrument, world.clock.tick)) continue;
      const finance = financeInto(nation, SCRATCH_FINANCE);
      if (!(feasibilityFrom(instrument, finance) > 0)) continue;
      const target = action && typeof action === 'object' ? (action.target ?? null) : null;
      if (runOne(world, nation, id, target, finance)) executed.push(id);
    }
    // §5: an ignored player nation drifts with the same utility + rotation policy as AI nations
    // (ideology bias applied twice), not with a fixed conservative trio.
    if (executed.length < budget) {
      const plan = cabinetChoices(world, nation, rng, null, {
        biasTwice: true,
        exclude: executed,
        slots: budget - executed.length,
      });
      for (const id of plan) {
        if (executed.length >= budget) break;
        if (runOne(world, nation, id, null, financeInto(nation, SCRATCH_FINANCE))) {
          executed.push(id);
        }
      }
    }
    return executed;
  }

  const plan = cabinetChoices(world, nation, rng);
  for (const id of plan) {
    if (executed.length >= budget) break;
    if (runOne(world, nation, id, null, financeInto(nation, SCRATCH_FINANCE))) executed.push(id);
  }
  return executed;
}

// §4 outcome check (tick step 5).
export function checkRupture(world, nation) {
  const contradictions = nation.contradictions;
  if (debtRatioOf(nation) < 2 && nation.coercion >= 40) return null;
  const outcomes = world.records.outcomes;
  for (const id of CONTRADICTION_IDS) {
    const entry = contradictions[id];
    if (entry === undefined) continue;
    if (!(entry.intensity >= 70 && entry.organisation >= 60)) continue;
    if (hasRecentRupture(world, nation.id, id)) continue;
    nation.legitimacy = round6(Math.max(0, nation.legitimacy - 10));
    nation.coercion = round6(Math.max(0, nation.coercion - 5));
    entry.intensity = 50;
    entry.organisation = 40;
    nation.rulingBloc = rulingBlocFor(nation.interests, nation.regime);
    recordOutcome(world, nation, id, 'rupture', null);
    return { nation: nation.id, contradiction: id, kind: 'rupture' };
  }
  return null;
}

// 24-month cooldown guard on the last recorded rupture (tick is the month counter).
export function hasRecentRupture(world, nationId, contradictionId) {
  const outcomes = world.records.outcomes;
  for (let i = outcomes.length - 1; i >= 0; i--) {
    const outcome = outcomes[i];
    if (outcome.nation !== nationId || outcome.contradiction !== contradictionId) continue;
    if (outcome.kind !== 'rupture') continue;
    return world.clock.tick - outcome.tick < 24;
  }
  return false;
}
