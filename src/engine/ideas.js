import { clamp, round6 } from './util.js';
import { accessOf, shareOf } from './interests.js';
import { PRICE_BASE } from './trade.js';
import { PAIR_STRIDE, decodePairIndex, pairOrder } from './relations.js';

// Spec 017 §2: idea catalog, per-interest presence, social prevalence, relative state
// ideology (B-prime), four spread routes, suppression, reproduction and the national question.
export const IDEA_IDS = ['nationalism', 'liberalism', 'labour_organisation', 'reaction'];

const IDEA_SORTED = [...IDEA_IDS].sort();
const IDEA_SORTED_INDEX = IDEA_SORTED.map((idea) => IDEA_IDS.indexOf(idea));
const IDEA_INDEX = Object.fromEntries(IDEA_IDS.map((idea, index) => [idea, index]));
const IDEA_COUNT = IDEA_IDS.length;
// Tick-local share cache: cabinet bias runs before the ideas step, so it reuses the
// previous step's shares instead of recomputing the full view. WeakMap keeps it out of state.
const SHARE_CACHE = new WeakMap();

// §2.5 adoption thresholds and rates.
export const PRESENCE_FLOOR = 10;
export const SOCIAL_ADOPT = 40;
export const STATE_ADOPT = 50;
export const IDEA_RATE = 1.0;
export const IDEA_REPRODUCTION = 0.5;

// §2.4 spread routes.
export const ROUTE_WEIGHT = { trade: 0.35, war: 0.25, print: 0.2, prestige: 0.2 };
export const WAR_SPREAD = 0.5;
export const PRESTIGE_TOP = 5;
export const PRESTIGE_SPREAD = 0.5;

// §2.3 suppression (reaction is exempt: coercion sustains the ruling ideology).
export const SUPPRESSION_COERCION = 0.5;
export const SUPPRESSION_BONUS = {
  absolutist: 0.2,
  theocratic: 0.25,
  colonial: 0.15,
  plantation: 0.1,
  communal: 0.0,
  constitutional: -0.1,
  none: 0.0,
};
export const SUPPRESSION_DECAY = 0.5;
export const SUPPRESSION_HIDE = 0.5;

// §2.3 consent and stored political access.
export const CONSENT_FLOOR = 30;
export const CONSENT_SCALE = 50;
export const CONSENT_COERCION = 0.5;
export const ACCESS_BASE = 0.25;
export const ACCESS_WEIGHT = 0.75;

// §2.3 regime structural bias (never a gate).
export const IDEOLOGY_WEIGHT = {
  constitutionalism: { nationalism: 1.0, liberalism: 1.5, labour_organisation: 1.0, reaction: 0.5 },
  absolutism: { nationalism: 1.0, liberalism: 0.5, labour_organisation: 0.5, reaction: 1.5 },
  mercantilism: { nationalism: 1.0, liberalism: 1.5, labour_organisation: 0.5, reaction: 1.0 },
  theocratic: { nationalism: 0.75, liberalism: 0.5, labour_organisation: 0.5, reaction: 1.5 },
  customary: { nationalism: 1.0, liberalism: 0.5, labour_organisation: 0.5, reaction: 1.5 },
  none: { nationalism: 1.0, liberalism: 1.0, labour_organisation: 1.0, reaction: 1.0 },
};

// §2.2 per-interest susceptibility.
export const SUSCEPTIBILITY = {
  nationalism: {
    landed: 0.3,
    planters: 0.2,
    peasantry: 1.0,
    artisans: 0.8,
    labour: 0.5,
    capital: 0.4,
    officials: 0.5,
    clergy: 0.2,
    military: 0.6,
    pastoralists: 0.4,
    coerced: 0.2,
  },
  liberalism: {
    landed: 0.2,
    planters: 0.1,
    peasantry: 0.2,
    artisans: 0.6,
    labour: 0.3,
    capital: 1.0,
    officials: 0.6,
    clergy: 0.1,
    military: 0.2,
    pastoralists: 0.1,
    coerced: 0.0,
  },
  labour_organisation: {
    landed: 0.0,
    planters: 0.0,
    peasantry: 0.3,
    artisans: 0.5,
    labour: 1.0,
    capital: 0.0,
    officials: 0.1,
    clergy: 0.0,
    military: 0.0,
    pastoralists: 0.1,
    coerced: 0.3,
  },
  reaction: {
    landed: 0.8,
    planters: 0.6,
    peasantry: 0.3,
    artisans: 0.3,
    labour: 0.1,
    capital: 0.2,
    officials: 0.4,
    clergy: 1.0,
    military: 0.6,
    pastoralists: 0.4,
    coerced: 0.3,
  },
};

// §2.5 demand shifts at full effective presence, keyed [idea][interest].
export const DEMAND_DELTA = {
  nationalism: {
    landed: -0.05,
    planters: -0.05,
    peasantry: 0.1,
    artisans: 0.08,
    labour: 0.05,
    capital: -0.03,
    officials: 0.05,
    clergy: -0.02,
    military: 0.03,
    pastoralists: 0.03,
    coerced: 0.02,
  },
  liberalism: {
    landed: -0.05,
    planters: -0.03,
    peasantry: 0.02,
    artisans: 0.06,
    labour: 0.03,
    capital: 0.1,
    officials: 0.06,
    clergy: -0.05,
    military: -0.02,
    pastoralists: 0.0,
    coerced: 0.03,
  },
  labour_organisation: {
    landed: -0.05,
    planters: -0.04,
    peasantry: 0.04,
    artisans: 0.05,
    labour: 0.12,
    capital: -0.08,
    officials: 0.02,
    clergy: -0.02,
    military: 0.0,
    pastoralists: 0.01,
    coerced: 0.04,
  },
  reaction: {
    landed: 0.08,
    planters: 0.06,
    peasantry: 0.03,
    artisans: -0.02,
    labour: -0.06,
    capital: -0.03,
    officials: 0.04,
    clergy: 0.1,
    military: 0.05,
    pastoralists: 0.02,
    coerced: -0.04,
  },
};

// §2.5 instrument affinity (soft bias, 2A). No abolition row: 4A is conditional only.
export const INSTRUMENT_AFFINITY = {
  land_reform: { nationalism: 0.5, liberalism: 0.2 },
  labour_rights: { labour_organisation: 0.5, liberalism: 0.2 },
  representation_expand: { liberalism: 0.5, nationalism: 0.2, labour_organisation: 0.2 },
  church_subvention: { reaction: 0.5 },
  army_expand: { reaction: 0.3, nationalism: 0.3 },
  offices: { reaction: 0.2, liberalism: 0.1 },
  tax_cut: { liberalism: 0.2 },
  spend_relief: { labour_organisation: 0.2, nationalism: 0.1 },
  police_expand: { reaction: 0.2 },
  emergency_powers: { reaction: 0.2 },
  press_control: { reaction: 0.2 },
};

export const IDEA_BIAS_CAP = 1.5;

// §2.5 abolition bias (4A): conditional component only, coercion-freedom floor 40.
export const ABOLITION_BIAS = { liberalism: 0.5, labour_organisation: 0.25, floor: 40 };

// §2.6 national-question input weights.
export const NQ_WEIGHT = { gap: 0.6, extraction: 0.2, capacity: 0.2 };

const DEPENDENT_KINDS = ['colony', 'company', 'client', 'vassal', 'tributary', 'partitioned'];
const REACTION_REGIMES = ['absolutist', 'theocratic', 'colonial', 'plantation'];

function contradictionIntensity(nation, id) {
  return nation.contradictions?.[id]?.intensity ?? 0;
}

export function dependentOf(nation) {
  return DEPENDENT_KINDS.includes(nation.kind);
}

// §2.1 condition formula (clamped 0–1 at the seed site; raw elsewhere).
export function ideaCondition(nation, idea) {
  switch (idea) {
    case 'nationalism':
      return (
        (0.3 * contradictionIntensity(nation, 'extraction-autonomy')) / 100 +
        (0.2 * contradictionIntensity(nation, 'centre-periphery')) / 100 +
        (0.2 * nation.literacy) / 100 +
        (0.15 * nation.unrest) / 100 +
        0.15 * (dependentOf(nation) ? 1 : 0.3)
      );
    case 'liberalism':
      return (
        (0.3 * nation.capacity) / 100 +
        (0.25 * nation.literacy) / 100 +
        (0.25 * contradictionIntensity(nation, 'fiscal-consent')) / 100 +
        (0.2 * nation.dev) / 100
      );
    case 'labour_organisation':
      return (
        (0.35 * contradictionIntensity(nation, 'accumulation-labour')) / 100 +
        (0.25 * nation.urban) / 100 +
        (0.2 * nation.literacy) / 100 +
        (0.2 * nation.classes.workers) / 100
      );
    case 'reaction':
      return (
        (0.4 * nation.coercion) / 100 +
        0.3 * (REACTION_REGIMES.includes(nation.regime) ? 1 : 0.2) +
        0.2 * (1 - nation.literacy / 100) +
        (0.1 * nation.unrest) / 100
      );
    default:
      return 0;
  }
}

export function ideaSusceptibility(idea, interestId) {
  return SUSCEPTIBILITY[idea]?.[interestId] ?? 0;
}

// §2.3 suppression: 0 for reaction (coercion sustains the ruling ideology).
export function ideaSuppression(nation) {
  return clamp(
    SUPPRESSION_COERCION * (nation.coercion / 100) + (SUPPRESSION_BONUS[nation.regime] ?? 0),
    0,
    1,
  );
}

export function suppressionFor(nation, idea) {
  return idea === 'reaction' ? 0 : ideaSuppression(nation);
}

function effectivePresence(nation, interestId, idea) {
  const presence = nation.interests[interestId]?.ideas?.[idea] ?? 0;
  if (!(presence > 0)) return 0;
  return presence * (1 - SUPPRESSION_HIDE * suppressionFor(nation, idea));
}

// §2.2 seed: no floor, presence = max(10, 100·condition·susceptibility) when positive.
export function seedPresence(nation, idea, interestId) {
  const raw = 100 * clamp(ideaCondition(nation, idea), 0, 1) * ideaSusceptibility(idea, interestId);
  return raw > 0 ? Math.max(PRESENCE_FLOOR, round6(raw)) : 0;
}

export function primeShareCache(world) {
  for (const id of Object.keys(world.nations)) {
    const nation = world.nations[id];
    if (nation.kind === 'unexplored' || !(nation.pop > 0)) continue;
    SHARE_CACHE.set(nation, Float64Array.from(nationalView(nation).shares));
  }
  return world;
}

export function seedIdeas(world) {
  for (const id of Object.keys(world.nations).sort()) {
    const nation = world.nations[id];
    if (nation.kind === 'unexplored' || !(nation.pop > 0)) continue;
    for (const interestId of Object.keys(nation.interests).sort()) {
      const entry = nation.interests[interestId];
      const ideas = {};
      for (const idea of IDEA_IDS) {
        const presence = seedPresence(nation, idea, interestId);
        if (presence > 0) ideas[idea] = presence;
      }
      entry.ideas = sortIdeas(ideas);
    }
  }
  primeShareCache(world);
  return world;
}

function sortIdeas(ideas) {
  const out = {};
  for (const idea of IDEA_SORTED) {
    const presence = ideas[idea];
    if (presence > 0) out[idea] = presence;
  }
  return out;
}

// §2.3 social prevalence + raw conviction + B-prime shares in one pass per nation.
// One presence matrix, one context (share/access/power/consent) and typed accumulators keep the
// per-tick pass out of megamorphic keyed stores; both the pre- and post-update views reuse them.
const MAX_INTERESTS = 16;

const VIEW = {
  social: new Float64Array(IDEA_COUNT),
  raw: new Float64Array(IDEA_COUNT),
  shares: new Float64Array(IDEA_COUNT),
  dominant: 0,
};
const POST_VIEW = {
  social: new Float64Array(IDEA_COUNT),
  raw: new Float64Array(IDEA_COUNT),
  shares: new Float64Array(IDEA_COUNT),
  dominant: 0,
};
const VIEW_HIDE = new Float64Array(IDEA_COUNT);
const VIEW_MATRIX = new Float64Array(MAX_INTERESTS * IDEA_COUNT);
const POST_MATRIX = new Float64Array(MAX_INTERESTS * IDEA_COUNT);
const CTX = {
  shares: new Float64Array(MAX_INTERESTS),
  weights: new Float64Array(MAX_INTERESTS),
  ruling: new Int32Array(MAX_INTERESTS),
  count: 0,
  rulingCount: 0,
  shareSum: 0,
  blocWeight: 0,
};

// Per-nation constants: each interest's share, and for the ruling bloc its stored access, power
// and consent folded once into a vote weight. Independent of idea presence, so reused by both
// the pre- and the post-update view.
function contextOf(nation, ids, ctx) {
  let shareSum = 0;
  for (let m = 0; m < ids.length; m++) {
    const share = shareOf(ids[m], nation);
    ctx.shares[m] = share;
    ctx.weights[m] = 0;
    shareSum += share;
  }
  ctx.shareSum = shareSum;
  ctx.count = ids.length;

  let blocWeight = 0;
  let rulingCount = 0;
  const bloc = nation.rulingBloc;
  for (let b = 0; b < bloc.length; b++) {
    const id = bloc[b];
    const entry = nation.interests[id];
    if (!entry) continue;
    const access = entry.access ?? accessOf(nation.regime, id);
    const vote = entry.power * (ACCESS_BASE + ACCESS_WEIGHT * access);
    const consent =
      clamp((entry.loyalty - CONSENT_FLOOR) / CONSENT_SCALE, 0, 1) *
      (1 - (CONSENT_COERCION * nation.coercion) / 100);
    const weight = vote * consent;
    blocWeight += weight;
    let m = -1;
    for (let i = 0; i < ids.length; i++) {
      if (ids[i] === id) {
        m = i;
        break;
      }
    }
    if (m < 0) continue;
    ctx.weights[m] = weight;
    ctx.ruling[rulingCount++] = m;
  }
  ctx.blocWeight = blocWeight;
  ctx.rulingCount = rulingCount;
  return ctx;
}

// Sparse stored presence copied into a dense [interest][idea] matrix (0 for non-carriers).
function fillMatrix(nation, ids, matrix) {
  for (let m = 0; m < ids.length; m++) {
    const ideas = nation.interests[ids[m]].ideas;
    const base = m * IDEA_COUNT;
    if (!ideas) {
      for (let k = 0; k < IDEA_COUNT; k++) matrix[base + k] = 0;
      continue;
    }
    for (let k = 0; k < IDEA_COUNT; k++) {
      const presence = ideas[IDEA_IDS[k]];
      matrix[base + k] = presence > 0 ? presence : 0;
    }
  }
}

// Accumulation order matches the reference model: social over interest insertion order, raw over
// the ruling-bloc roster, each term multiplied share/power · presence · hide.
function viewFrom(nation, ids, matrix, ctx, out) {
  const supp = ideaSuppression(nation);
  const hide = VIEW_HIDE;
  const normalHide = 1 - SUPPRESSION_HIDE * supp;
  for (let k = 0; k < IDEA_COUNT; k++) {
    hide[k] = k === IDEA_INDEX.reaction ? 1 : normalHide;
  }

  const social = out.social;
  const raw = out.raw;
  const shares = out.shares;
  social.fill(0);
  raw.fill(0);

  const shareArr = ctx.shares;
  for (let m = 0; m < ids.length; m++) {
    const share = shareArr[m];
    const base = m * IDEA_COUNT;
    for (let k = 0; k < IDEA_COUNT; k++) {
      const presence = matrix[base + k];
      if (presence > 0) social[k] += share * presence * hide[k];
    }
  }
  const shareSum = ctx.shareSum;
  if (shareSum > 0) {
    for (let k = 0; k < IDEA_COUNT; k++) social[k] = round6(social[k] / shareSum);
  }

  const weights = ctx.weights;
  for (let b = 0; b < ctx.rulingCount; b++) {
    const m = ctx.ruling[b];
    const weight = weights[m];
    const base = m * IDEA_COUNT;
    for (let k = 0; k < IDEA_COUNT; k++) {
      const presence = matrix[base + k];
      if (presence > 0) raw[k] += weight * presence * hide[k];
    }
  }
  const blocWeight = ctx.blocWeight;
  if (blocWeight > 0) {
    for (let k = 0; k < IDEA_COUNT; k++) raw[k] = round6(raw[k] / blocWeight);
  }

  const ideologyWeight = IDEOLOGY_WEIGHT[nation.ideology];
  let total = 0;
  for (let k = 0; k < IDEA_COUNT; k++) {
    shares[k] = raw[k] * (ideologyWeight?.[IDEA_IDS[k]] ?? 1);
    total += shares[k];
  }
  for (let k = 0; k < IDEA_COUNT; k++) {
    shares[k] = total > 0 ? round6((100 * shares[k]) / total) : 0;
  }
  let dominant = 0;
  for (let k = 1; k < IDEA_COUNT; k++) {
    if (shares[k] > shares[dominant]) dominant = k;
  }
  out.dominant = dominant;
  return out;
}

function nationalView(nation, out = VIEW) {
  const ids = Object.keys(nation.interests);
  fillMatrix(nation, ids, VIEW_MATRIX);
  return viewFrom(nation, ids, VIEW_MATRIX, contextOf(nation, ids, CTX), out);
}

export function ideaSocial(world, nation, idea) {
  return nationalView(nation).social[IDEA_INDEX[idea]];
}

export function ideaRaw(world, nation, idea) {
  return nationalView(nation).raw[IDEA_INDEX[idea]];
}

// §2.3 B-prime relative shares; ties resolve to the earlier IDEA_IDS entry.
export function ideaShare(world, nation, idea) {
  return nationalView(nation).shares[IDEA_INDEX[idea]];
}

export function ideaDominant(world, nation) {
  return IDEA_IDS[nationalView(nation).dominant];
}

function projectionOf(view, k) {
  return view.dominant === k ? view.shares[k] : 0;
}

// §2.4 print factor. technology.js owns the mass-press multiplier (worker B); the level is
// absent until that module seeds it, so the factor is 1 (t=0 inert, §3.4).
function printFactorOf(nation) {
  const level = Array.isArray(nation.tech) ? nation.tech[3] : 0;
  return level > 0 ? Math.min(1.2, 1 + 0.2 * level) : 1;
}

// §2.5 soft instrument bias vector, one value per affinity instrument plus the conditional
// abolition row. Per-context: the shared regime table is never mutated.
export function ideaBiasFor(world, nation) {
  const cached = SHARE_CACHE.get(nation);
  const shares = cached ?? nationalView(nation).shares;
  const bias = {};
  for (const instrument of Object.keys(INSTRUMENT_AFFINITY).sort()) {
    let sum = 0;
    for (let k = 0; k < IDEA_COUNT; k++) {
      sum += ((INSTRUMENT_AFFINITY[instrument][IDEA_IDS[k]] ?? 0) * shares[k]) / 100;
    }
    bias[instrument] = round6(clamp(1 + sum, 1, IDEA_BIAS_CAP));
  }
  let abolition = 1;
  if (contradictionIntensity(nation, 'coercion-freedom') >= ABOLITION_BIAS.floor) {
    abolition +=
      (ABOLITION_BIAS.liberalism * shares[IDEA_INDEX.liberalism]) / 100 +
      (ABOLITION_BIAS.labour_organisation * shares[IDEA_INDEX.labour_organisation]) / 100;
  }
  bias.abolition_act = round6(clamp(abolition, 1, IDEA_BIAS_CAP));
  return bias;
}

// §2.5 per-group demand shift: Σ_idea DEMAND_DELTA[idea][id] · effective/100 (clamped by the
// caller inside demandTargetFor).
export function ideaDemandDelta(world, nation, interestId) {
  let delta = 0;
  for (const idea of IDEA_IDS) {
    delta += ((DEMAND_DELTA[idea]?.[interestId] ?? 0) * effectivePresence(nation, interestId, idea)) / 100;
  }
  return round6(delta);
}

// §2.6 structural gate for the national question (creation only).
export function nationalQuestionGate(nation) {
  if (dependentOf(nation)) return true;
  return contradictionIntensity(nation, 'centre-periphery') >= 50;
}

function nationalQuestionInputOf(nation, exportShare, socialNationalism, stateNationalism) {
  const gap =
    nation.kind === 'partitioned' ? socialNationalism : Math.max(0, socialNationalism - stateNationalism);
  const extractionPressure = clamp(2 * exportShare, 0, 1);
  const input =
    (NQ_WEIGHT.gap * gap) / 100 +
    NQ_WEIGHT.extraction * extractionPressure +
    NQ_WEIGHT.capacity * (1 - nation.capacity / 100);
  return round6(100 * clamp(input, 0, 1));
}

// §2.4 performance rule: one pass over trade.routes builds every partner share.
function partnerShares(world) {
  const { ids } = pairOrder();
  const totals = new Float64Array(PAIR_STRIDE);
  const pairFlows = new Map();
  for (const [pair, , flow] of world.trade.routes) {
    pairFlows.set(pair, (pairFlows.get(pair) ?? 0) + flow);
    const [i, j] = decodePairIndex(pair);
    totals[i] += flow;
    totals[j] += flow;
  }
  const partners = new Map();
  for (const id of ids) partners.set(id, []);
  for (const pair of [...pairFlows.keys()].sort((a, b) => a - b)) {
    const flow = pairFlows.get(pair);
    const [i, j] = decodePairIndex(pair);
    if (totals[i] > 0) partners.get(ids[i]).push([ids[j], flow / totals[i]]);
    if (totals[j] > 0) partners.get(ids[j]).push([ids[i], flow / totals[j]]);
  }
  return partners;
}

// One cached export-share pass per tick (§2.6 extraction pressure).
function exportShares(world) {
  const { ids, index: pairIndex } = pairOrder();
  const values = new Float64Array(PAIR_STRIDE);
  const prices = world.trade.prices;
  for (const [pair, commodity, flow] of world.trade.routes) {
    const [i, j] = decodePairIndex(pair);
    const value = flow * (prices[commodity] / PRICE_BASE);
    values[i] += value;
    values[j] += value;
  }
  const shares = new Map();
  for (const id of Object.keys(world.nations).sort()) {
    const nation = world.nations[id];
    if (nation.kind === 'unexplored' || !(nation.pop > 0) || !(nation.output > 0)) continue;
    const at = pairIndex.get(id);
    if (at === undefined) continue;
    shares.set(id, round6(values[at] / nation.output));
  }
  return shares;
}

// §2.6 derived input (0–100); not persisted.
export function nationalQuestionTarget(world, nation) {
  const view = nationalView(nation);
  return nationalQuestionInputOf(
    nation,
    exportShares(world).get(nation.id) ?? 0,
    view.social[IDEA_INDEX.nationalism],
    view.shares[IDEA_INDEX.nationalism],
  );
}

// §2.4 performance rule: one pass over trade.routes builds both the partner-share lists and
// the per-nation export shares, indexed by the relation pair order (no per-nation map lookups).
function tradePass(world) {
  const { ids, index } = pairOrder();
  const totals = new Float64Array(PAIR_STRIDE);
  const flows = new Float64Array(PAIR_STRIDE);
  const values = new Float64Array(PAIR_STRIDE);
  const prices = world.trade.prices;
  const used = [];
  for (const [pair, commodity, flow] of world.trade.routes) {
    if (flows[pair] === 0) used.push(pair);
    flows[pair] += flow;
    values[pair] += flow * (prices[commodity] / PRICE_BASE);
    const [i, j] = decodePairIndex(pair);
    totals[i] += flow;
    totals[j] += flow;
  }
  used.sort((a, b) => a - b);
  const lists = new Array(PAIR_STRIDE);
  for (const pair of used) {
    const flow = flows[pair];
    const [i, j] = decodePairIndex(pair);
    if (totals[i] > 0) {
      if (lists[i] === undefined) lists[i] = [];
      lists[i].push(j, flow / totals[i]);
    }
    if (totals[j] > 0) {
      if (lists[j] === undefined) lists[j] = [];
      lists[j].push(i, flow / totals[j]);
    }
  }
  const exportShare = new Float64Array(PAIR_STRIDE);
  for (let i = 0; i < ids.length; i++) {
    const nation = world.nations[ids[i]];
    if (!nation || nation.kind === 'unexplored' || !(nation.pop > 0) || !(nation.output > 0)) continue;
    exportShare[i] = round6(values[i] / nation.output);
  }
  return { ids, index, lists, exportShare, total: ids.length };
}

function enemyMap(world) {
  const enemies = new Map();
  for (const war of world.wars ?? []) {
    for (const a of war.sides.A) {
      for (const b of war.sides.B) {
        if (!enemies.has(a)) enemies.set(a, new Set());
        if (!enemies.has(b)) enemies.set(b, new Set());
        enemies.get(a).add(b);
        enemies.get(b).add(a);
      }
    }
  }
  return enemies;
}

// §2.4 monthly update: snapshot → exposures → growth → reproduction → suppression decay →
// clamp → social/state recompute → national-question check → events. No RNG draws.
export function runIdeas(world, events = []) {
  const nations = [];
  for (const id of Object.keys(world.nations).sort()) {
    const nation = world.nations[id];
    if (nation.kind === 'unexplored' || !(nation.pop > 0)) continue;
    nations.push(nation);
  }
  if (nations.length === 0) return world;

  const { index: pairIndex, lists, exportShare } = tradePass(world);
  const projSnap = new Float64Array(PAIR_STRIDE * IDEA_COUNT);
  const socialSnap = new Float64Array(PAIR_STRIDE * IDEA_COUNT);
  const player = world.nations[world.player];
  let playerBefore = null;

  // Pass 1: one national view per nation, before any presence changes.
  for (const nation of nations) {
    const ni = pairIndex.get(nation.id);
    const ids = Object.keys(nation.interests);
    fillMatrix(nation, ids, VIEW_MATRIX);
    const view = viewFrom(nation, ids, VIEW_MATRIX, contextOf(nation, ids, CTX), VIEW);
    const base = ni * IDEA_COUNT;
    for (let k = 0; k < IDEA_COUNT; k++) {
      projSnap[base + k] = projectionOf(view, k);
      socialSnap[base + k] = view.social[k];
    }
    if (nation === player) {
      playerBefore = { shares: Float64Array.from(view.shares), dominant: view.dominant };
    }
  }

  const prestigeTop = [...nations]
    .sort((a, b) => b.dev - a.dev || (a.id < b.id ? -1 : 1))
    .slice(0, PRESTIGE_TOP);
  const prestige = new Float64Array(IDEA_COUNT);
  for (let k = 0; k < IDEA_COUNT; k++) {
    let best = 0;
    for (const nation of prestigeTop) {
      const value = projSnap[pairIndex.get(nation.id) * IDEA_COUNT + k] / 100;
      if (value > best) best = value;
    }
    prestige[k] = best * PRESTIGE_SPREAD;
  }

  const enemies = enemyMap(world);
  const tradeVec = new Float64Array(IDEA_COUNT);

  // Pass 2: exposures from the snapshot, in-place presence update, then one post-update view
  // reused for the national question and the player's idea-shift baseline.
  let playerAfter = null;
  for (const nation of nations) {
    const ni = pairIndex.get(nation.id);
    const ids = Object.keys(nation.interests);
    const ctx = contextOf(nation, ids, CTX);
    fillMatrix(nation, ids, VIEW_MATRIX);
    const socialBase = ni * IDEA_COUNT;
    tradeVec.fill(0);
    const partnerList = lists[ni];
    if (partnerList) {
      for (let t = 0; t < partnerList.length; t += 2) {
        const base = partnerList[t] * IDEA_COUNT;
        const share = partnerList[t + 1];
        for (let k = 0; k < IDEA_COUNT; k++) {
          tradeVec[k] += (share * projSnap[base + k]) / 100;
        }
      }
    }

    const printBase = (nation.literacy / 100) * (nation.capacity / 100) * printFactorOf(nation);
    const prestigeBase = nation.dev / 100;
    const suppBase = ideaSuppression(nation);
    const foes = enemies.get(nation.id);
    for (let k = 0; k < IDEA_COUNT; k++) {
      const idea = IDEA_IDS[k];
      const supp = idea === 'reaction' ? 0 : suppBase;
      const keep = 1 - supp;
      const decay = SUPPRESSION_DECAY * supp;
      const trade = tradeVec[k];
      let war = 0;
      if (foes) {
        for (const enemyId of foes) {
          const base = pairIndex.get(enemyId) * IDEA_COUNT;
          const value = (projSnap[base + k] / 100) * WAR_SPREAD;
          if (value > war) war = value;
        }
      }
      const print = printBase * (socialSnap[socialBase + k] / 100);
      const prestigeTerm = prestigeBase * prestige[k];
      const exposure = clamp(
        ROUTE_WEIGHT.trade * trade +
          ROUTE_WEIGHT.war * war +
          ROUTE_WEIGHT.print * print +
          ROUTE_WEIGHT.prestige * prestigeTerm,
        0,
        1,
      );
      const condition = ideaCondition(nation, idea);
      const ideologyWeight = IDEOLOGY_WEIGHT[nation.ideology]?.[idea] ?? 1;
      const row = SUSCEPTIBILITY[idea];
      for (let m = 0; m < ids.length; m++) {
        const susceptibility = row[ids[m]] ?? 0;
        const base = m * IDEA_COUNT;
        let presence = VIEW_MATRIX[base + k];
        if (susceptibility === 0 && presence === 0) {
          POST_MATRIX[base + k] = 0;
          continue;
        }
        const target = Math.min(100, condition * 100 * susceptibility * ideologyWeight);
        presence += ((IDEA_RATE * susceptibility * exposure * (100 - presence)) / 100) * keep;
        presence += ((IDEA_REPRODUCTION * Math.max(0, target - presence)) / 100) * keep;
        presence -= (decay * Math.max(0, presence - PRESENCE_FLOOR)) / 100;
        POST_MATRIX[base + k] = presence > 0 ? round6(clamp(presence, PRESENCE_FLOOR, 100)) : 0;
      }
    }
    for (let m = 0; m < ids.length; m++) {
      writeIdeas(nation.interests[ids[m]], POST_MATRIX, m * IDEA_COUNT);
    }

    const view = viewFrom(nation, ids, POST_MATRIX, ctx, POST_VIEW);
    SHARE_CACHE.set(nation, Float64Array.from(view.shares));
    nation.nationalQuestionInput = nationalQuestionInputOf(
      nation,
      exportShare[ni],
      view.social[IDEA_INDEX.nationalism],
      view.shares[IDEA_INDEX.nationalism],
    );
    if (nation === player) {
      playerAfter = { shares: Float64Array.from(view.shares), dominant: view.dominant };
    }

    // §2.6 national question: contradiction added once, only past the social and structural gates.
    if (nation.nationalQuestion === true) continue;
    if (view.social[IDEA_INDEX.nationalism] < SOCIAL_ADOPT) continue;
    if (!nationalQuestionGate(nation)) continue;
    nation.contradictions['national-question'] = {
      intensity: nation.nationalQuestionInput,
      organisation: round6(0.5 * nation.nationalQuestionInput),
    };
    nation.contradictions = sortContradictions(nation.contradictions);
    nation.nationalQuestion = true;
    if (Array.isArray(events)) {
      events.push({
        kind: 'national_question',
        nation: nation.id,
        label:
          view.shares[IDEA_INDEX.nationalism] >= SOCIAL_ADOPT
            ? 'national integration'
            : 'national liberation',
        tick: world.clock.tick,
      });
    }
  }

  // §5 idea_shift: compare the player's shares at the start of the step with the post-update ones.
  if (playerBefore && playerAfter && Array.isArray(events)) {
    const emitted = new Set();
    if (playerAfter.dominant !== playerBefore.dominant) {
      events.push({
        kind: 'idea_shift',
        nation: player.id,
        idea: IDEA_IDS[playerAfter.dominant],
        from: IDEA_IDS[playerBefore.dominant],
        to: IDEA_IDS[playerAfter.dominant],
        tick: world.clock.tick,
      });
      emitted.add(playerAfter.dominant);
    }
    for (let k = 0; k < IDEA_COUNT; k++) {
      const before = playerBefore.shares[k];
      const now = playerAfter.shares[k];
      const crossed =
        (before < STATE_ADOPT && now >= STATE_ADOPT) || (before >= STATE_ADOPT && now < STATE_ADOPT);
      if (!crossed || emitted.has(k)) continue;
      events.push({
        kind: 'idea_shift',
        nation: player.id,
        idea: IDEA_IDS[k],
        from: before,
        to: now,
        tick: world.clock.tick,
      });
      emitted.add(k);
    }
  }

  return world;
}

// Rewrites a sparse carrier record in sorted key order, reusing the existing object when the
// carrier set is unchanged so the per-tick pass does not allocate.
function writeIdeas(entry, matrix, base) {
  const previous = entry.ideas;
  let present = 0;
  for (let k = 0; k < IDEA_COUNT; k++) {
    if (matrix[base + k] > 0) present++;
  }
  if (previous && Object.keys(previous).length === present) {
    let sameSet = true;
    for (let k = 0; k < IDEA_COUNT; k++) {
      if (matrix[base + k] > 0 && previous[IDEA_IDS[k]] === undefined) {
        sameSet = false;
        break;
      }
    }
    if (sameSet) {
      for (let k = 0; k < IDEA_COUNT; k++) {
        const value = matrix[base + k];
        if (value > 0) previous[IDEA_IDS[k]] = value;
      }
      return;
    }
  }
  const next = {};
  for (let k = 0; k < IDEA_COUNT; k++) {
    const value = matrix[base + IDEA_SORTED_INDEX[k]];
    if (value > 0) next[IDEA_SORTED[k]] = value;
  }
  entry.ideas = next;
}

function sortContradictions(contradictions) {
  const out = {};
  for (const id of Object.keys(contradictions).sort()) out[id] = contradictions[id];
  return out;
}
