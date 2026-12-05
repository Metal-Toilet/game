import { clamp, round6 } from './util.js';
import { CONTRADICTION_EFFECTS, CONTRADICTION_IDS, applyAbolition, deriveTier } from './contradictions.js';
import { DEMAND_PRIMARY, DEMAND_SECONDARY, annualRevenueOf, debtRatioOf, voteFor } from './interests.js';
import { ideologyBiasFor } from './politics.js';
import { COMMODITY_IDS } from './trade.js';
import { ideaBiasFor } from './ideas.js';

// §5.3 (016): 20 tariff instruments appended after build_canals, COMMODITY_IDS order,
// raise before cut. `tariff` is the one data field executeInstrument applies to
// nation.tariffs[commodity], clamped 0–40 (integer rates).
const TARIFF_INSTRUMENTS = COMMODITY_IDS.flatMap((commodity, index) => [
  {
    id: `tariff_raise_${commodity}`,
    family: 'fiscal',
    costOut: 0.005,
    dLeg: -1,
    dCoer: 0,
    cd: 6,
    serves: { tariff_protection: 1 },
    loyaltyPlus: { artisans: 1 },
    loyaltyMinus: { capital: 1 },
    principal: {},
    access: {},
    tariff: { commodity: index, delta: 3 },
  },
  {
    id: `tariff_cut_${commodity}`,
    family: 'fiscal',
    costOut: 0.005,
    dLeg: 1,
    dCoer: 0,
    cd: 6,
    serves: { market_access: 1 },
    loyaltyPlus: { capital: 2 },
    loyaltyMinus: { artisans: 1 },
    principal: {},
    access: {},
    tariff: { commodity: index, delta: -3 },
  },
]);

// §5 instrument table. `serves` signs are presence/sign only ({-1,0,1}); demand weights
// (1.0 primary / 0.5 secondary) are applied once in alignOf. Named contradiction effects
// live in CONTRADICTION_EFFECTS (§5 table, part A) and are the single source of truth.
export const INSTRUMENTS = [
  {
    id: 'tax_raise',
    family: 'fiscal',
    costOut: 0,
    dLeg: -3,
    dCoer: 0,
    cd: 0,
    serves: { salaries: 1, low_land_tax: -1 },
    loyaltyPlus: {},
    loyaltyMinus: { peasantry: 4, labour: 4, capital: 3 },
    principal: {},
    access: {},
  },
  {
    id: 'tax_cut',
    family: 'fiscal',
    costOut: 0.01,
    dLeg: 2,
    dCoer: 0,
    cd: 0,
    serves: { low_land_tax: 1 },
    loyaltyPlus: { landed: 4, capital: 4 },
    loyaltyMinus: {},
    principal: {},
    access: {},
  },
  {
    id: 'spend_relief',
    family: 'fiscal',
    costOut: 0.02,
    dLeg: 3,
    dCoer: 0,
    cd: 0,
    serves: { land_access: 1, wages: 1, grazing_access: 1 },
    loyaltyPlus: { peasantry: 5, labour: 5, pastoralists: 3 },
    loyaltyMinus: {},
    principal: {},
    access: {},
  },
  {
    id: 'borrow',
    family: 'fiscal',
    costOut: 0.05,
    dLeg: 0,
    dCoer: 0,
    cd: 0,
    serves: { legal_security: 1 },
    loyaltyPlus: { capital: 3 },
    loyaltyMinus: {},
    principal: {},
    access: {},
  },
  {
    id: 'police_expand',
    family: 'coercive',
    costOut: 0.01,
    dLeg: -1,
    dCoer: 3,
    cd: 0,
    serves: { property_security: 1 },
    loyaltyPlus: { landed: 2 },
    loyaltyMinus: { labour: 3 },
    principal: { expression: -6, organisation: 2 },
    access: {},
  },
  {
    id: 'emergency_powers',
    family: 'coercive',
    costOut: 0.01,
    dLeg: -5,
    dCoer: 5,
    cd: 0,
    serves: { command_autonomy: 1 },
    loyaltyPlus: { military: 4 },
    loyaltyMinus: { labour: 4, peasantry: 4 },
    principal: { expression: -12, organisation: 6 },
    access: {},
  },
  {
    id: 'army_expand',
    family: 'coercive',
    costOut: 0.03,
    dLeg: -1,
    dCoer: 6,
    cd: 0,
    serves: { budget_share: 1 },
    loyaltyPlus: { military: 6, officials: 2 },
    loyaltyMinus: {},
    principal: {},
    access: {},
  },
  {
    id: 'land_reform',
    family: 'legislative',
    costOut: 0.02,
    dLeg: 2,
    dCoer: 0,
    cd: 6,
    serves: { land_access: 1, low_rent: 1, grazing_access: 1 },
    loyaltyPlus: { peasantry: 8, pastoralists: 4 },
    loyaltyMinus: { landed: 8 },
    principal: {},
    access: {},
  },
  {
    id: 'labour_rights',
    family: 'legislative',
    costOut: 0.01,
    dLeg: 1,
    dCoer: 0,
    cd: 6,
    serves: { combination_rights: 1, wages: 1 },
    loyaltyPlus: { labour: 8 },
    loyaltyMinus: { capital: 6 },
    principal: {},
    access: {},
    // §5 "labour legal +0.05": recorded only. `legal` is a regime table constant in
    // interests.js with no persisted per-nation channel (§8), so it is not applied here.
    legal: { labour: 0.05 },
  },
  {
    id: 'representation_expand',
    family: 'legislative',
    costOut: 0.01,
    dLeg: 3,
    dCoer: 0,
    cd: 12,
    serves: { legal_security: 1, combination_rights: 1 },
    loyaltyPlus: { artisans: 4, capital: 2, labour: 3 },
    loyaltyMinus: { landed: 2 },
    principal: {},
    access: { labour: 0.05, peasantry: 0.05, artisans: 0.05 },
  },
  {
    id: 'abolition_act',
    family: 'legislative',
    costOut: 0.04,
    dLeg: 4,
    dCoer: 0,
    cd: 24,
    serves: { abolition: 1, compensation: 1 },
    loyaltyPlus: {},
    loyaltyMinus: { planters: 20 },
    principal: {},
    access: {},
    abolition: true,
  },
  {
    id: 'offices',
    family: 'patronage',
    costOut: 0.01,
    dLeg: 2,
    dCoer: 0,
    cd: 0,
    serves: { offices: 1, salaries: 1 },
    loyaltyPlus: { officials: 6, capital: 3 },
    loyaltyMinus: {},
    principal: {},
    access: {},
  },
  {
    id: 'church_subvention',
    family: 'patronage',
    costOut: 0.01,
    dLeg: 3,
    dCoer: 0,
    cd: 0,
    serves: { establishment: 1, moral_regulation: 1 },
    loyaltyPlus: { clergy: 8 },
    loyaltyMinus: {},
    principal: {},
    access: {},
  },
  {
    id: 'press_control',
    family: 'patronage',
    costOut: 0.01,
    dLeg: -1,
    dCoer: 0,
    cd: 6,
    serves: { moral_regulation: 1 },
    loyaltyPlus: { clergy: 2 },
    loyaltyMinus: { artisans: 2 },
    principal: { expression: -8, organisation: 3 },
    access: {},
  },
  {
    id: 'build_canals',
    family: 'infrastructure',
    costOut: 0.03,
    dLeg: 0,
    dCoer: 0,
    cd: 12,
    serves: { infrastructure: 1, market_access: 1 },
    loyaltyPlus: { capital: 5, labour: 1 },
    loyaltyMinus: {},
    principal: {},
    access: {},
    dev: 1,
    urban: 0.5,
  },
  ...TARIFF_INSTRUMENTS,
];

export const INSTRUMENT_IDS = INSTRUMENTS.map((instrument) => instrument.id);

export const INSTRUMENTS_BY_ID = Object.fromEntries(
  INSTRUMENTS.map((instrument) => [instrument.id, instrument]),
);

export const SERVES = Object.fromEntries(
  INSTRUMENTS.map((instrument) => [instrument.id, { ...instrument.serves }]),
);

export function instrumentById(id) {
  return Object.hasOwn(INSTRUMENTS_BY_ID, id) ? INSTRUMENTS_BY_ID[id] : null;
}

// §5 alignment: align(i,a) = Σ_t demandWeight(i,t)·serves(a,t), weight 1.0 primary / 0.5 secondary.
export function alignOf(interestId, instrument) {
  const primary = DEMAND_PRIMARY[interestId];
  const secondary = DEMAND_SECONDARY[interestId];
  let total = 0;
  if (primary && Object.hasOwn(instrument.serves, primary)) total += instrument.serves[primary];
  if (secondary && Object.hasOwn(instrument.serves, secondary)) {
    total += 0.5 * instrument.serves[secondary];
  }
  return total;
}

// §3.4 vote = power·(0.25 + 0.75·access), normalised over the roster inside the cabinet.
export function voteWeights(nation) {
  const ids = Object.keys(nation.interests).sort();
  const votes = new Array(ids.length);
  let total = 0;
  for (let i = 0; i < ids.length; i++) {
    const vote = voteFor(nation.interests[ids[i]], ids[i], nation.regime);
    votes[i] = vote;
    total += vote;
  }
  const pairs = new Array(ids.length);
  for (let i = 0; i < ids.length; i++) pairs[i] = [ids[i], total > 0 ? votes[i] / total : 0];
  return pairs;
}

// Precomputed (interest, instrument) alignment pairs, in instrument-index order:
// align(i,a) = Σ_t demandWeight(i,t)·serves(a,t), weight 1.0 primary / 0.5 secondary.
export const INSTRUMENT_INDEX = Object.fromEntries(INSTRUMENT_IDS.map((id, index) => [id, index]));

export const INTEREST_INSTRUMENTS = (() => {
  const table = {};
  for (const interestId of Object.keys(DEMAND_PRIMARY)) {
    const list = [];
    for (const instrument of INSTRUMENTS) {
      const align = alignOf(interestId, instrument);
      if (align !== 0) list.push([INSTRUMENT_INDEX[instrument.id], align]);
    }
    table[interestId] = list;
  }
  return table;
})();

export const INSTRUMENT_COST_OUT = Float64Array.from(INSTRUMENTS.map((i) => i.costOut));

const BIAS_VECTORS = (() => {
  const table = {};
  for (const regime of [
    'absolutist',
    'constitutional',
    'colonial',
    'plantation',
    'theocratic',
    'communal',
    'none',
  ]) {
    const bias = ideologyBiasFor(regime);
    table[regime] = Float64Array.from(INSTRUMENTS.map((instrument) => bias[instrument.family] ?? 1));
  }
  return table;
})();

const NAMED_PRINCIPAL = INSTRUMENTS.map((instrument) => {
  const table = {};
  for (const id of Object.keys(CONTRADICTION_EFFECTS[instrument.id] ?? {})) table[id] = true;
  return table;
});

const HAS_PRINCIPAL_EFFECTS = INSTRUMENTS.map(
  (instrument) =>
    Object.hasOwn(instrument.principal, 'expression') || Object.hasOwn(instrument.principal, 'organisation'),
);

// §5 affordability floor: even a broke fiscal nation can spend, at 0.15 of family strength.
export const AFFORDABILITY_FLOOR = 0.15;

// §5 feasibility: f = clamp(familyMult · affordability, 0, 1).
export function financeInto(nation, target) {
  const out = target ?? {};
  out.fiscal = Boolean(nation.fiscal);
  out.coercion = nation.coercion;
  out.capacity = nation.capacity;
  out.legitimacy = nation.legitimacy;
  out.debt = nation.debt;
  out.output = nation.output;
  out.annualRevenue = annualRevenueOf(nation);
  out.debtRatio = debtRatioOf(nation);
  return out;
}

export function financeOf(nation) {
  return financeInto(nation, {});
}

export function multipliersInto(finance, target) {
  const out = target ?? {};
  out.fiscal = finance.fiscal ? 1 : 0;
  out.coercive = finance.coercion / 100;
  out.legislative = finance.capacity / 100;
  out.patronage = finance.legitimacy / 100;
  out.infrastructure = (finance.capacity / 100) * (1 - clamp(finance.debtRatio / 3, 0, 1));
  return out;
}

export function familyMultipliers(finance) {
  return multipliersInto(finance, {});
}

export function feasibilityFrom(instrument, finance) {
  const familyMult = finance.mult
    ? (finance.mult[instrument.family] ?? 0)
    : (familyMultipliers(finance)[instrument.family] ?? 0);
  const affordability =
    !finance.fiscal || instrument.costOut === 0
      ? 1
      : Math.max(
          AFFORDABILITY_FLOOR,
          clamp(1 - (finance.debt + instrument.costOut * finance.output) / (3 * finance.annualRevenue), 0, 1),
        );
  return clamp(familyMult * affordability, 0, 1);
}

export function feasibilityOf(nation, instrument) {
  return feasibilityFrom(instrument, financeOf(nation));
}

// Fast principal lookup: max score, ties resolved by catalog order (§4). No allocation.
export function principalOf(contradictions) {
  let best = null;
  let bestScore = -Infinity;
  for (let i = 0; i < CONTRADICTION_IDS.length; i++) {
    const id = CONTRADICTION_IDS[i];
    const entry = contradictions[id];
    if (entry === undefined) continue;
    const score = entry.intensity * (0.5 + entry.organisation / 200);
    if (score > bestScore) {
      bestScore = score;
      best = id;
    }
  }
  return best;
}

// §5 utility: u = Σᵢ voteᵢ·align(i,a)·f·ideologyBias[family]·pressure + 0.02·capacity/100.
const BIAS_OBJECTS = (() => {
  const table = {};
  for (const regime of [
    'absolutist',
    'constitutional',
    'colonial',
    'plantation',
    'theocratic',
    'communal',
    'none',
  ]) {
    table[regime] = ideologyBiasFor(regime);
  }
  return table;
})();

export function contextInto(nation, target) {
  const ctx = target ?? {};
  financeInto(nation, ctx);
  multipliersInto(ctx, (ctx.mult ??= {}));
  // interest keys are kept sorted by state.js (sortKeys) and survive the save round-trip
  const ids = Object.keys(nation.interests);
  const weights = new Float64Array(ids.length);
  let total = 0;
  for (let i = 0; i < ids.length; i++) {
    const vote = voteFor(nation.interests[ids[i]], ids[i], nation.regime);
    weights[i] = vote;
    total += vote;
  }
  if (total > 0) {
    for (let i = 0; i < weights.length; i++) weights[i] /= total;
  }
  const principal = principalOf(nation.contradictions);
  const principalIntensity = principal ? nation.contradictions[principal].intensity : 0;
  const pressure = 1 + (0.5 * principalIntensity) / 100;
  const multVector = (ctx.multVector ??= new Float64Array(INSTRUMENTS.length));
  const pressureVector = (ctx.pressureVector ??= new Float64Array(INSTRUMENTS.length));
  for (let i = 0; i < INSTRUMENTS.length; i++) {
    multVector[i] = ctx.mult[INSTRUMENTS[i].family] ?? 0;
    pressureVector[i] =
      principal !== null && (NAMED_PRINCIPAL[i][principal] === true || HAS_PRINCIPAL_EFFECTS[i])
        ? pressure
        : 1;
  }
  ctx.ids = ids;
  ctx.weights = weights;
  ctx.principal = principal;
  ctx.principalIntensity = principalIntensity;
  ctx.bias = BIAS_OBJECTS[nation.regime] ?? BIAS_OBJECTS.none;
  // §2.5 (017): per-context idea bias; never mutate the shared regime table.
  const baseBias = BIAS_VECTORS[nation.regime] ?? BIAS_VECTORS.none;
  const ideaBias = ideaBiasFor(null, nation);
  const biasVector = (ctx.biasVector ??= new Float64Array(INSTRUMENTS.length));
  for (let i = 0; i < INSTRUMENTS.length; i++) {
    biasVector[i] = baseBias[i] * (ideaBias[INSTRUMENTS[i].id] ?? 1);
  }
  ctx.base = (0.02 * nation.capacity) / 100;
  return ctx;
}

export function utilityContext(nation) {
  return contextInto(nation, {});
}

export function alignmentInto(context, target) {
  const vector = target ?? new Float64Array(INSTRUMENTS.length);
  vector.fill(0);
  const ids = context.ids;
  for (let i = 0; i < ids.length; i++) {
    const list = INTEREST_INSTRUMENTS[ids[i]];
    if (!list) continue;
    const weight = context.weights[i];
    for (let k = 0; k < list.length; k++) vector[list[k][0]] += weight * list[k][1];
  }
  return vector;
}

export function alignmentVector(context) {
  return alignmentInto(context, new Float64Array(INSTRUMENTS.length));
}

export function utilityAt(instrument, index, vector, context, f, biasTwice = false, saturation = 1) {
  const bias = context.biasVector[index];
  const scale = f * (biasTwice ? bias * bias : bias) * context.pressureVector[index] * saturation;
  return vector[index] * scale + context.base;
}

// Fast per-instrument feasibility inside the cabinet loop (uses the precomputed multipliers).
export function feasibilityAt(index, context) {
  const costOut = INSTRUMENT_COST_OUT[index];
  const affordability =
    !context.fiscal || costOut === 0
      ? 1
      : Math.max(
          AFFORDABILITY_FLOOR,
          clamp(1 - (context.debt + costOut * context.output) / (3 * context.annualRevenue), 0, 1),
        );
  return context.multVector[index] * affordability;
}

export function utilityOf(nation, instrument, options = {}) {
  const context = options.context ?? utilityContext(nation);
  const vector = options.vector ?? alignmentVector(context);
  const f = options.feasibility ?? feasibilityFrom(instrument, context);
  if (!(f > 0)) return 0;
  const tick = options.tick ?? 0;
  return utilityAt(
    instrument,
    INSTRUMENT_INDEX[instrument.id],
    vector,
    context,
    f,
    Boolean(options.biasTwice),
    saturationOf(nation, instrument.id, tick),
  );
}

// `expression` is derived, not persisted (§8). It lives in a WeakMap so instrument deltas are
// observable within the tick without touching the serialised contradiction record.
const expressionState = new WeakMap();

export function derivedExpression(entry) {
  return round6(clamp(entry.intensity > 45 ? entry.organisation : entry.organisation * 0.5, 0, 100));
}

export function expressionOf(entry) {
  const stored = expressionState.get(entry);
  return stored === undefined ? derivedExpression(entry) : stored;
}

export function refreshExpression(entry) {
  const stored = expressionState.get(entry);
  if (stored === undefined) return derivedExpression(entry);
  const derived = derivedExpression(entry);
  expressionState.set(entry, derived);
  return derived;
}

export function setExpression(entry, value) {
  expressionState.set(entry, round6(clamp(value, 0, 100)));
  return expressionState.get(entry);
}

// §5/§8 cooldowns live on the nation as last-execution ticks: nation.cooldowns = { [id]: lastTick }.
export function nationCooldowns(nation) {
  if (!nation.cooldowns || typeof nation.cooldowns !== 'object') nation.cooldowns = {};
  return nation.cooldowns;
}

export function lastUsed(nation, instrumentId) {
  const map = nationCooldowns(nation);
  const tick = map[instrumentId];
  return typeof tick === 'number' ? tick : -Infinity;
}

export function cooldownUntil(nation, instrument, tick) {
  const last = lastUsed(nation, instrument.id);
  return last === -Infinity ? 0 : last + instrument.cd;
}

// §8 stores lastTick (not a deadline), so the entry is never dropped: rotation needs it for 12 months.
export function onCooldown(nation, instrument, tick) {
  const last = lastUsed(nation, instrument.id);
  return last !== -Infinity && tick < last + instrument.cd;
}

export function setCooldown(nation, instrumentId, tick) {
  nationCooldowns(nation)[instrumentId] = tick;
}

// §5 diversity rotation: was this instrument executed by the nation in the previous 12 months?
export const ROTATION_MONTHS = 12;

export function usedRecently(nation, instrumentId, tick) {
  const last = lastUsed(nation, instrumentId);
  return last !== -Infinity && tick - last < ROTATION_MONTHS;
}

// §5 saturation = 0.85^k, k = times the nation executed the instrument in the last 6 months.
// §8 ring: nation.recentActions = [tick*64 + instrumentIndex], at most 18 entries (6 months x
// budget). Packing is 6-bit (016 §5.3, attack #6): 35 instruments overflow 4 bits.
export const SATURATION_BASE = 0.85;
export const SATURATION_WINDOW = 6;
export const RECENT_ACTION_CAP = 18;
export const ACTION_BITS = 64;

export function actionTick(entry) {
  return Math.floor(entry / ACTION_BITS);
}

export function actionIndex(entry) {
  return entry % ACTION_BITS;
}

export function pruneRecentActions(nation, tick) {
  const actions = nation.recentActions;
  if (!Array.isArray(actions) || actions.length === 0) return actions ?? [];
  const floor = tick - SATURATION_WINDOW;
  let keep = 0;
  for (let i = 0; i < actions.length; i++) {
    if (actionTick(actions[i]) > floor) actions[keep++] = actions[i];
  }
  actions.length = keep;
  return actions;
}

export function recentExecutions(nation, instrumentId, tick) {
  const actions = nation.recentActions;
  if (!Array.isArray(actions) || actions.length === 0) return 0;
  const index = INSTRUMENT_INDEX[instrumentId];
  const floor = tick - SATURATION_WINDOW;
  let count = 0;
  for (let i = 0; i < actions.length; i++) {
    if (actionIndex(actions[i]) === index && actionTick(actions[i]) > floor) count += 1;
  }
  return count;
}

export function saturationOf(nation, instrumentId, tick) {
  return Math.pow(SATURATION_BASE, recentExecutions(nation, instrumentId, tick));
}

export function recordExecution(nation, instrumentId, tick) {
  if (!Array.isArray(nation.recentActions)) nation.recentActions = [];
  const actions = pruneRecentActions(nation, tick);
  actions.push(tick * ACTION_BITS + INSTRUMENT_INDEX[instrumentId]);
  if (actions.length > RECENT_ACTION_CAP) actions.splice(0, actions.length - RECENT_ACTION_CAP);
  return actions;
}

function applyLoyalty(nation, deltas, keys, sign) {
  for (let i = 0; i < keys.length; i++) {
    const id = keys[i];
    const entry = nation.interests[id];
    if (entry === undefined) continue;
    entry.loyalty = round6(clamp(entry.loyalty + sign * deltas[id], 0, 100));
  }
}

export const EXECUTION_PLANS = Object.fromEntries(
  INSTRUMENTS.map((instrument) => [
    instrument.id,
    {
      loyaltyPlusKeys: Object.keys(instrument.loyaltyPlus).sort(),
      loyaltyMinusKeys: Object.keys(instrument.loyaltyMinus).sort(),
      accessKeys: Object.keys(instrument.access).sort(),
      legalKeys: Object.keys(instrument.legal ?? {}).sort(),
      effectKeys: Object.keys(CONTRADICTION_EFFECTS[instrument.id] ?? {}).sort(),
    },
  ]),
);

// Executes one instrument. Returns { id, reductions, suppressions }:
// - reductions: antagonistic contradictions whose intensity fell by >= 8 (concession trigger)
// - suppressions: antagonistic contradictions whose expression fell by >= 6 (repression trigger)
export function executeInstrument(world, nation, instrumentId, options = {}) {
  const instrument = instrumentById(instrumentId);
  if (!instrument) return null;
  const finance = options.finance ?? financeOf(nation);
  if (!(feasibilityFrom(instrument, finance) > 0)) return null;
  const target = options.target ?? null;
  const plan = EXECUTION_PLANS[instrumentId];

  const contradictions = nation.contradictions;
  const named = CONTRADICTION_EFFECTS[instrumentId] ?? {};
  const tiersBefore = {};
  for (let i = 0; i < plan.effectKeys.length; i++) {
    const id = plan.effectKeys[i];
    if (contradictions[id] === undefined) continue;
    tiersBefore[id] = deriveTier(contradictions[id].intensity);
  }

  const hasPrincipalEffects =
    Object.hasOwn(instrument.principal, 'expression') || Object.hasOwn(instrument.principal, 'organisation');
  let principalId = null;
  if (hasPrincipalEffects) {
    principalId = target && contradictions[target] !== undefined ? target : principalOf(contradictions);
  }

  if (nation.fiscal && instrument.costOut > 0) {
    const ceiling = 3 * finance.annualRevenue;
    nation.debt = round6(Math.max(0, Math.min(nation.debt + instrument.costOut * nation.output, ceiling)));
  }
  if (instrument.dLeg !== 0) {
    nation.legitimacy = round6(clamp(nation.legitimacy + instrument.dLeg, 0, 100));
  }
  if (instrument.dCoer !== 0) {
    nation.coercion = round6(clamp(nation.coercion + instrument.dCoer, 0, 100));
  }
  applyLoyalty(nation, instrument.loyaltyPlus, plan.loyaltyPlusKeys, 1);
  applyLoyalty(nation, instrument.loyaltyMinus, plan.loyaltyMinusKeys, -1);

  for (let i = 0; i < plan.accessKeys.length; i++) {
    const id = plan.accessKeys[i];
    if (nation.interests[id] === undefined) continue;
    const entry = nation.interests[id];
    entry.access = round6(clamp(entry.access + instrument.access[id], 0, 1));
  }
  for (let i = 0; i < plan.legalKeys.length; i++) {
    const id = plan.legalKeys[i];
    if (nation.interests[id] === undefined) continue;
    const entry = nation.interests[id];
    entry.legal = round6(clamp((entry.legal ?? 0) + instrument.legal[id], 0, 1));
  }

  const reductions = [];
  for (let i = 0; i < plan.effectKeys.length; i++) {
    const id = plan.effectKeys[i];
    const entry = contradictions[id];
    if (entry === undefined) continue;
    const delta = named[id];
    entry.intensity = round6(clamp(entry.intensity + delta, 0, 100));
    if (delta < 0 && tiersBefore[id] === 'antagonistic' && -delta >= 8) {
      reductions.push({ contradiction: id, delta });
    }
  }

  const expressionDelta = instrument.principal.expression ?? 0;
  const organisationDelta = instrument.principal.organisation ?? 0;
  const suppressions = [];
  if (principalId !== null && contradictions[principalId] !== undefined) {
    const entry = contradictions[principalId];
    const antagonisticBefore = deriveTier(entry.intensity) === 'antagonistic';
    if (organisationDelta !== 0) {
      entry.organisation = round6(clamp(entry.organisation + organisationDelta, 0, 100));
    }
    if (expressionDelta !== 0) {
      setExpression(entry, expressionOf(entry) + expressionDelta);
      if (instrument.family === 'coercive' && expressionDelta <= -6 && antagonisticBefore) {
        suppressions.push({ contradiction: principalId, delta: expressionDelta });
      }
    }
  }

  if (instrument.dev) nation.dev = round6(clamp(nation.dev + instrument.dev, 0, 100));
  if (instrument.urban) nation.urban = round6(clamp(nation.urban + instrument.urban, 0, 100));
  if (instrument.tariff) {
    const { commodity, delta } = instrument.tariff;
    nation.tariffs[commodity] = clamp(nation.tariffs[commodity] + delta, 0, 40);
  }
  if (instrument.abolition) applyAbolition(nation);

  const counts = world.records.instrumentCounts;
  counts[instrumentId] = (typeof counts[instrumentId] === 'number' ? counts[instrumentId] : 0) + 1;
  setCooldown(nation, instrumentId, world.clock.tick);
  recordExecution(nation, instrumentId, world.clock.tick);

  return { id: instrumentId, reductions, suppressions };
}
