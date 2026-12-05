import {
  assertInvariants,
  CLASS_KEYS,
  createWorld,
  derivePoliticalState,
  INDEX_KEYS,
  navyTarget,
  PLAYER_DEFAULT,
  recognitionFor,
  seededDeclaration,
  seededWar,
  universeIds,
} from './state.js';
import { FLAGS, FLAG_MASK, PAIR_STRIDE, RECOGNITION, WAR_STATUS, initRelations } from './relations.js';
import { COMMODITY_COUNT, initialTariffs, maxPairIndex, seedTrade } from './trade.js';
import { hashString, round6, stableStringify } from './util.js';
import {
  SOCIAL_ADOPT,
  ideaSocial,
  nationalQuestionGate,
  nationalQuestionTarget,
  primeShareCache,
  seedIdeas,
} from './ideas.js';
import { seedTech } from './technology.js';
import { WORLD } from '../world-data.js';

export class SaveError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SaveError';
  }
}

// §9.3: the v5 validation profile keeps the pre-016 mask. `tradeSanction` (128) is v6-only.
const V5_FLAG_MASK = 127;

function encodeTradeV6(trade) {
  return {
    nu: trade.nu, // §3.4: full precision, never rounded
    pairs: [...trade.pairs],
    ref: trade.ref.map((value) => round6(value)),
    prices: trade.prices.map((value) => round6(value)),
    routes: trade.routes.map(([pair, commodity, flow]) => [pair, commodity, round6(flow)]),
  };
}

function encodeNonAggression(entries) {
  return entries.map(([pair, expiry]) => [pair, { year: expiry.year, month: expiry.month }]);
}

const V3_NATION_FIELDS = [
  'pop',
  'output',
  'revenue',
  'expense',
  'debt',
  'dev',
  'urban',
  'literacy',
  'capacity',
  'legitimacy',
  'unrest',
];

const V4_NATION_FIELDS = [
  'pop',
  'output',
  'revenue',
  'expense',
  'debt',
  'dev',
  'urban',
  'literacy',
  'capacity',
  'legitimacy',
  'unrest',
  'coercion',
];

function encodeNationV3(nation) {
  const out = {
    id: nation.id,
    kind: nation.kind,
    region: nation.region,
    archetype: nation.archetype,
    fiscal: nation.fiscal,
    provenance: nation.provenance,
    confidence: round6(nation.confidence),
    alive: nation.alive,
    classes: {},
  };
  for (const field of V3_NATION_FIELDS) out[field] = round6(nation[field]);
  for (const key of CLASS_KEYS) out.classes[key] = round6(nation.classes[key]);
  return out;
}

function encodeNationV4(nation) {
  const out = {
    id: nation.id,
    kind: nation.kind,
    region: nation.region,
    archetype: nation.archetype,
    fiscal: nation.fiscal,
    provenance: nation.provenance,
    confidence: round6(nation.confidence),
    alive: nation.alive,
    regime: nation.regime,
    ideology: nation.ideology,
    shortfallMonths: nation.shortfallMonths,
    cooldowns: { ...nation.cooldowns },
    recentActions: [...nation.recentActions],
    rulingBloc: [...nation.rulingBloc],
    classes: {},
    interests: {},
    contradictions: {},
  };
  for (const field of V4_NATION_FIELDS) out[field] = round6(nation[field]);
  for (const key of CLASS_KEYS) out.classes[key] = round6(nation.classes[key]);
  for (const id of Object.keys(nation.interests).sort()) {
    const entry = nation.interests[id];
    out.interests[id] = {
      power: round6(entry.power),
      access: round6(entry.access),
      legal: round6(entry.legal),
      organisation: round6(entry.organisation),
      loyalty: round6(entry.loyalty),
      demandFulfil: round6(entry.demandFulfil),
    };
  }
  for (const id of Object.keys(nation.contradictions).sort()) {
    const entry = nation.contradictions[id];
    out.contradictions[id] = {
      intensity: round6(entry.intensity),
      organisation: round6(entry.organisation),
    };
  }
  return out;
}

function encodeClock(clock) {
  return {
    year: clock.year,
    month: clock.month,
    tick: clock.tick,
    seed: clock.seed,
    rngState: clock.rngState,
  };
}

function encodeMeta(meta) {
  const out = {
    profileHash: meta.profileHash,
    provenanceCounts: { ...meta.provenanceCounts },
  };
  if (meta.legacyUi) out.legacyUi = structuredClone(meta.legacyUi);
  return out;
}

function roundDeep(value) {
  if (Array.isArray(value)) return value.map(roundDeep);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = roundDeep(value[key]);
    return out;
  }
  if (typeof value === 'number') return round6(value);
  return value;
}

export function encodeV3(world) {
  if (world.version !== 3) throw new SaveError(`encodeV3 cannot encode version ${world.version}`);
  const out = {
    version: 3,
    engine: 1,
    clock: encodeClock(world.clock),
    nations: {},
    meta: encodeMeta(world.meta),
  };
  for (const id of Object.keys(world.nations).sort()) {
    out.nations[id] = encodeNationV3(world.nations[id]);
  }
  return stableStringify(out);
}

export function encodeV4(world) {
  const out = {
    version: 4,
    engine: 2,
    clock: encodeClock(world.clock),
    player: world.player,
    nations: {},
    meta: encodeMeta(world.meta),
    records: {
      bulletins: roundDeep(world.records.bulletins),
      history: roundDeep(world.records.history),
      outcomes: roundDeep(world.records.outcomes),
      instrumentCounts: roundDeep(world.records.instrumentCounts),
    },
  };
  for (const id of Object.keys(world.nations).sort()) {
    out.nations[id] = encodeNationV4(world.nations[id]);
  }
  return stableStringify(out);
}

// Shared v5/v6 body validation (everything after the version/engine header). The flag mask is
// a parameter so the v5 profile keeps 127 while the v6 profile accepts the 016 tradeSanction bit.
function assertV5Body(data, flagMask) {
  if (!data || typeof data !== 'object') throw new Error('save state must be an object');
  if (!data.clock || !data.nations) throw new Error('world state is missing clock or nations');
  if (!data.records || !data.meta) throw new Error('world state is missing records or meta');
  if (!Array.isArray(data.relations)) throw new Error('world.relations is not an array');
  if (!Array.isArray(data.wars)) throw new Error('world.wars is not an array');
  for (const key of ['bulletins', 'history', 'outcomes', 'worldLog']) {
    if (!Array.isArray(data.records[key])) throw new Error(`records.${key} is not an array`);
  }
  if (!data.records.instrumentCounts || typeof data.records.instrumentCounts !== 'object') {
    throw new Error('records.instrumentCounts is not an object');
  }
  if (!Number.isFinite(data.meta.profileHash)) throw new Error('meta.profileHash is missing');
  if (!Number.isFinite(data.meta.gridMetaHash)) throw new Error('meta.gridMetaHash is missing');
  if (typeof data.player !== 'string') throw new Error('world.player is not a string');

  const expected = universeIds();
  const actual = Object.keys(data.nations).sort();
  if (actual.length !== expected.length) {
    throw new Error(`expected ${expected.length} entities, found ${actual.length}`);
  }
  for (let i = 0; i < expected.length; i++) {
    if (actual[i] !== expected[i]) throw new Error(`unknown or missing entity id: ${actual[i]}`);
  }
  if (!Object.hasOwn(data.nations, data.player)) throw new Error(`unknown player nation: ${data.player}`);

  // v5 field set: navy/recognition/warStatus/clientOf/diploCd, and no v6 trade fields required.
  for (const id of actual) {
    const n = data.nations[id];
    if (!n || typeof n !== 'object') throw new Error(`entity ${id} is missing`);
    if (n.id !== id) throw new Error(`entity id mismatch: ${id}`);
    for (const field of ['pop', 'output', 'revenue', 'expense', 'debt', 'coercion', 'confidence']) {
      if (!Number.isFinite(n[field])) throw new Error(`${id}: ${field} is not finite`);
    }
    for (const field of ['pop', 'output', 'revenue', 'expense', 'debt']) {
      if (n[field] < 0) throw new Error(`${id}: ${field} is negative`);
    }
    for (const field of INDEX_KEYS) {
      if (!Number.isFinite(n[field]) || n[field] < 0 || n[field] > 100) {
        throw new Error(`${id}: ${field} is out of bounds`);
      }
    }
    let shareSum = 0;
    for (const key of CLASS_KEYS) {
      const share = n.classes && n.classes[key];
      if (!Number.isFinite(share) || share < 0) throw new Error(`${id}: class ${key} is invalid`);
      shareSum += share;
    }
    if (Math.abs(shareSum - 100) > 0.5) throw new Error(`${id}: class shares sum to ${shareSum}`);
    if (!Number.isInteger(n.shortfallMonths) || n.shortfallMonths < 0) {
      throw new Error(`${id}: shortfallMonths is invalid`);
    }
    if (!n.cooldowns || typeof n.cooldowns !== 'object' || Array.isArray(n.cooldowns)) {
      throw new Error(`${id}: cooldowns is invalid`);
    }
    for (const key of Object.keys(n.cooldowns)) {
      if (!Number.isInteger(n.cooldowns[key]) || n.cooldowns[key] < 0) {
        throw new Error(`${id}: cooldowns.${key} is invalid`);
      }
    }
    if (!Array.isArray(n.recentActions) || n.recentActions.length > 18) {
      throw new Error(`${id}: recentActions is invalid`);
    }
    for (const entry of n.recentActions) {
      // v5 packs 4-bit (tick*16 + index); the v5 profile stays on that encoding.
      if (!Number.isInteger(entry) || entry < 0) throw new Error(`${id}: recentActions has a bad entry`);
    }
    if (!Array.isArray(n.rulingBloc) || n.rulingBloc.length > 3) {
      throw new Error(`${id}: rulingBloc is invalid`);
    }
    const interestIds = Object.keys(n.interests || {});
    if (interestIds.join('|') !== [...interestIds].sort().join('|')) {
      throw new Error(`${id}: interest keys are not sorted`);
    }
    for (const interestId of interestIds) {
      const entry = n.interests[interestId];
      for (const key of ['power', 'access', 'legal', 'organisation', 'loyalty', 'demandFulfil']) {
        if (!Number.isFinite(entry[key])) throw new Error(`${id}: ${interestId}.${key} is not finite`);
      }
    }
    const contradictionIds = Object.keys(n.contradictions || {});
    if (contradictionIds.join('|') !== [...contradictionIds].sort().join('|')) {
      throw new Error(`${id}: contradiction keys are not sorted`);
    }
    for (const contradictionId of contradictionIds) {
      const entry = n.contradictions[contradictionId];
      for (const key of ['intensity', 'organisation']) {
        if (!Number.isFinite(entry[key]) || entry[key] < 0 || entry[key] > 100) {
          throw new Error(`${id}: ${contradictionId}.${key} is out of bounds`);
        }
      }
    }
    if (!Number.isFinite(n.navy) || n.navy < 0 || n.navy > 100) {
      throw new Error(`${id}: navy is out of bounds`);
    }
    if (!RECOGNITION.includes(n.recognition)) throw new Error(`${id}: unknown recognition`);
    if (!WAR_STATUS.includes(n.warStatus)) throw new Error(`${id}: unknown warStatus`);
    if (n.clientOf !== null && !Object.hasOwn(data.nations, n.clientOf)) {
      throw new Error(`${id}: clientOf is not a nation`);
    }
    if (!n.diploCd || typeof n.diploCd !== 'object' || Array.isArray(n.diploCd)) {
      throw new Error(`${id}: diploCd is invalid`);
    }
  }

  let previous = -1;
  for (const entry of data.relations) {
    if (!Array.isArray(entry) || entry.length !== 4) throw new Error('relation entry has the wrong shape');
    const [value, stance, trust, flags] = entry;
    if (!Number.isInteger(value) || value < 0) throw new Error('relation pairIndex is invalid');
    if (value <= previous) throw new Error('relations are not sorted and unique');
    previous = value;
    const i = Math.floor(value / PAIR_STRIDE);
    const j = value - i * PAIR_STRIDE;
    if (i === j || i < 0 || j >= expected.length || i >= j)
      throw new Error('relation pairIndex is malformed');
    if (!Number.isFinite(stance) || stance < -100 || stance > 100) {
      throw new Error(`relation ${value} stance is out of bounds`);
    }
    if (!Number.isFinite(trust) || trust < 0 || trust > 100) {
      throw new Error(`relation ${value} trust is out of bounds`);
    }
    if (round6(stance) !== stance || round6(trust) !== trust) {
      throw new Error(`relation ${value} is not 6 dp`);
    }
    // §9.3: the v5 profile keeps mask 127, so a bit-128 flag stays malformed in v5.
    if (!Number.isInteger(flags) || flags < 0 || (flags & ~flagMask) !== 0) {
      throw new Error(`relation ${value} flags are invalid`);
    }
    if (flags === 0 && Math.abs(stance) < 10) throw new Error(`relation ${value} should not be stored`);
  }

  for (const war of data.wars) {
    if (!war || typeof war.id !== 'string') throw new Error('war id is invalid');
    for (const side of ['A', 'B']) {
      const members = war.sides && war.sides[side];
      if (!Array.isArray(members) || members.length === 0) throw new Error(`${war.id}: sides are invalid`);
      for (const id of members) {
        if (!Object.hasOwn(data.nations, id)) throw new Error(`${war.id}: unknown belligerent ${id}`);
      }
    }
  }
}

function assertV5Invariants(data) {
  if (!data || typeof data !== 'object') throw new Error('save state must be an object');
  if (data.version !== 5) throw new Error(`unsupported state version: ${data.version}`);
  if (data.engine !== 3) throw new Error(`unsupported engine version: ${data.engine}`);
  assertV5Body(data, V5_FLAG_MASK);
}

// Spec 017 §4.2: v6 profile — the 016 body plus tariffs/tradeRevenue/captivesAbolished and the
// v6 trade/non-aggression tables; no v7 tech/ideas/nationalQuestion.
export function assertV6Invariants(data) {
  if (!data || typeof data !== 'object') throw new Error('save state must be an object');
  if (data.version !== 6) throw new Error(`unsupported state version: ${data.version}`);
  if (data.engine !== 4) throw new Error(`unsupported engine version: ${data.engine}`);
  assertV5Body(data, FLAG_MASK);
  for (const id of Object.keys(data.nations).sort()) {
    const nation = data.nations[id];
    if (!Array.isArray(nation.tariffs) || nation.tariffs.length !== COMMODITY_COUNT) {
      throw new Error(`${id}: tariffs is invalid`);
    }
    for (const rate of nation.tariffs) {
      if (!Number.isInteger(rate) || rate < 0 || rate > 40) {
        throw new Error(`${id}: tariffs is out of bounds`);
      }
    }
    if (!Number.isFinite(nation.tradeRevenue) || nation.tradeRevenue < 0) {
      throw new Error(`${id}: tradeRevenue is invalid`);
    }
    if (typeof nation.captivesAbolished !== 'boolean') {
      throw new Error(`${id}: captivesAbolished is invalid`);
    }
  }
  assertV6Trade(data);
}

function assertV6Trade(data) {
  if (!Array.isArray(data.nonAggression)) throw new Error('world.nonAggression is not an array');
  let previousExpiry = -1;
  for (const entry of data.nonAggression) {
    if (!Array.isArray(entry) || entry.length !== 2) {
      throw new Error('nonAggression entry has the wrong shape');
    }
    const [pair, expiry] = entry;
    if (!Number.isInteger(pair) || pair <= previousExpiry) {
      throw new Error('nonAggression is not sorted and unique');
    }
    previousExpiry = pair;
    if (!expiry || !Number.isInteger(expiry.year) || !Number.isInteger(expiry.month)) {
      throw new Error('nonAggression expiry date is invalid');
    }
  }

  const trade = data.trade;
  if (!trade || typeof trade !== 'object') throw new Error('world.trade is missing');
  if (!Number.isFinite(trade.nu) || !(trade.nu > 0)) throw new Error('trade.nu is invalid');
  for (const key of ['prices', 'ref']) {
    if (!Array.isArray(trade[key]) || trade[key].length !== COMMODITY_COUNT) {
      throw new Error(`trade.${key} is invalid`);
    }
    for (const value of trade[key]) {
      if (!Number.isFinite(value)) throw new Error(`trade.${key} has a non-finite entry`);
    }
  }
  if (!Array.isArray(trade.pairs)) throw new Error('trade.pairs is not an array');
  let previousPair = -1;
  for (const pair of trade.pairs) {
    if (!Number.isInteger(pair) || pair <= previousPair || pair > maxPairIndex()) {
      throw new Error('trade.pairs is invalid');
    }
    previousPair = pair;
  }
  const pairSet = new Set(trade.pairs);
  if (!Array.isArray(trade.routes)) throw new Error('trade.routes is not an array');
  let lastPair = -1;
  let lastCommodity = -1;
  for (const entry of trade.routes) {
    if (!Array.isArray(entry) || entry.length !== 3) {
      throw new Error('trade.routes entry has the wrong shape');
    }
    const [pair, commodity, flow] = entry;
    if (!pairSet.has(pair)) throw new Error(`trade.routes pair ${pair} is not in trade.pairs`);
    if (!Number.isInteger(commodity) || commodity < 0 || commodity >= COMMODITY_COUNT) {
      throw new Error('trade.routes commodity is invalid');
    }
    if (pair < lastPair || (pair === lastPair && commodity <= lastCommodity)) {
      throw new Error('trade.routes is not sorted and unique');
    }
    lastPair = pair;
    lastCommodity = commodity;
    if (!Number.isFinite(flow) || !(flow > 0)) throw new Error('trade.routes flow is invalid');
  }
}

function encodeNationV5(nation) {
  const out = encodeNationV4(nation);
  out.navy = round6(nation.navy);
  out.recognition = nation.recognition;
  out.warStatus = nation.warStatus;
  out.clientOf = nation.clientOf;
  out.diploCd = { ...nation.diploCd };
  return out;
}

function encodeNationV6(nation) {
  const out = encodeNationV5(nation);
  out.tariffs = [...nation.tariffs];
  out.tradeRevenue = round6(nation.tradeRevenue);
  out.captivesAbolished = Boolean(nation.captivesAbolished);
  return out;
}

// Spec 017 §4.2: the v7 nation adds technology, the persisted nationalQuestion boolean and the
// sparse per-interest idea presence. The shared encodeNationV4 base keeps dropping all three, so
// the v5/v6 projections stay their own field sets.
function encodeNationV7(nation) {
  const out = encodeNationV6(nation);
  out.tech = nation.tech.map((level) => round6(level));
  out.nationalQuestion = Boolean(nation.nationalQuestion);
  out.nationalQuestionInput = round6(nation.nationalQuestionInput ?? 0);
  for (const id of Object.keys(nation.interests).sort()) {
    const encoded = {};
    for (const idea of Object.keys(nation.interests[id].ideas ?? {}).sort()) {
      encoded[idea] = round6(nation.interests[id].ideas[idea]);
    }
    out.interests[id].ideas = encoded;
  }
  return out;
}

function encodeRelations(relations) {
  return relations.map(([value, stance, trust, flags]) => [value, round6(stance), round6(trust), flags]);
}

function encodeWorldV6Body(world) {
  const out = {
    version: 6,
    engine: 4,
    clock: encodeClock(world.clock),
    player: world.player,
    nations: {},
    meta: { ...encodeMeta(world.meta), gridMetaHash: world.meta.gridMetaHash },
    relations: encodeRelations(world.relations),
    wars: roundDeep(world.wars),
    nonAggression: encodeNonAggression(world.nonAggression),
    trade: encodeTradeV6(world.trade),
    records: {
      bulletins: roundDeep(world.records.bulletins),
      history: roundDeep(world.records.history),
      outcomes: roundDeep(world.records.outcomes),
      worldLog: roundDeep(world.records.worldLog),
      instrumentCounts: roundDeep(world.records.instrumentCounts),
    },
  };
  for (const id of Object.keys(world.nations).sort()) {
    out.nations[id] = encodeNationV6(world.nations[id]);
  }
  return out;
}

export function encodeV6(world) {
  if (world.version !== 6 && world.version !== 7) {
    throw new SaveError(`encodeV6 cannot encode version ${world.version}`);
  }
  return stableStringify(encodeWorldV6Body(world));
}

export function decodeV6(json) {
  let data;
  try {
    data = JSON.parse(json);
  } catch (error) {
    throw new SaveError(`invalid save JSON: ${error.message}`);
  }
  if (!data || data.version !== 6) throw new SaveError(`unsupported save version: ${data && data.version}`);
  if (data.engine !== 4) throw new SaveError(`unsupported save engine: ${data.engine}`);
  try {
    assertV6Invariants(data);
  } catch (error) {
    throw new SaveError(`invalid save state: ${error.message}`);
  }
  return data;
}

// Spec 017 §4.2: canonical v7 body (engine 5), the live world after A/B.
function encodeWorldV7Body(world) {
  const out = {
    version: 7,
    engine: 5,
    clock: encodeClock(world.clock),
    player: world.player,
    nations: {},
    meta: { ...encodeMeta(world.meta), gridMetaHash: world.meta.gridMetaHash },
    relations: encodeRelations(world.relations),
    wars: roundDeep(world.wars),
    nonAggression: encodeNonAggression(world.nonAggression),
    trade: encodeTradeV6(world.trade),
    records: {
      bulletins: roundDeep(world.records.bulletins),
      history: roundDeep(world.records.history),
      outcomes: roundDeep(world.records.outcomes),
      worldLog: roundDeep(world.records.worldLog),
      instrumentCounts: roundDeep(world.records.instrumentCounts),
    },
  };
  for (const id of Object.keys(world.nations).sort()) {
    out.nations[id] = encodeNationV7(world.nations[id]);
  }
  return out;
}

export function encodeV7(world) {
  if (world.version !== 7) throw new SaveError(`encodeV7 cannot encode version ${world.version}`);
  return stableStringify(encodeWorldV7Body(world));
}

export function decodeV7(json) {
  let data;
  try {
    data = JSON.parse(json);
  } catch (error) {
    throw new SaveError(`invalid save JSON: ${error.message}`);
  }
  if (!data || data.version !== 7) throw new SaveError(`unsupported save version: ${data && data.version}`);
  if (data.engine !== 5) throw new SaveError(`unsupported save engine: ${data.engine}`);
  try {
    assertInvariants(data);
  } catch (error) {
    throw new SaveError(`invalid save state: ${error.message}`);
  }
  primeShareCache(data);
  return data;
}

// Spec 017 §4.2: v6 → v7. Validate with the v6 profile, seed technology before seedTrade (so a
// mid-game migration sees the moved levels), seed ideas from the current conditions, add the
// national question where the social/structural gates hold; clock/player/meta/wars/relations/
// nonAggression/records are preserved. Deterministic (two runs are byte-identical).
export function migrateV6(v6) {
  if (!v6 || typeof v6 !== 'object') throw new SaveError('invalid v6 save');
  if (v6.version !== 6) throw new SaveError(`migrateV6 requires version 6, got ${v6.version}`);
  if (v6.engine !== 4) throw new SaveError(`migrateV6 requires engine 4, got ${v6.engine}`);
  try {
    assertV6Invariants(v6);
  } catch (error) {
    throw new SaveError(`invalid v6 save state: ${error.message}`);
  }

  const world = structuredClone(v6);
  world.version = 7;
  world.engine = 5;
  for (const id of Object.keys(world.nations).sort()) {
    const nation = world.nations[id];
    nation.tech = new Array(8).fill(0);
    nation.nationalQuestion = false;
    nation.nationalQuestionInput = 0;
  }
  seedTech(world);
  seedTrade(world);
  seedIdeas(world);
  for (const id of Object.keys(world.nations).sort()) {
    const nation = world.nations[id];
    if (nation.kind === 'unexplored' || !(nation.pop > 0)) continue;
    nation.nationalQuestionInput = nationalQuestionTarget(world, nation);
  }
  addMigratedNationalQuestion(world);
  return world;
}

function addMigratedNationalQuestion(world) {
  for (const id of Object.keys(world.nations).sort()) {
    const nation = world.nations[id];
    if (nation.kind === 'unexplored' || !(nation.pop > 0)) continue;
    if (ideaSocial(world, nation, 'nationalism') < SOCIAL_ADOPT) continue;
    if (!nationalQuestionGate(nation)) continue;
    const input = nationalQuestionTarget(world, nation);
    nation.contradictions['national-question'] = {
      intensity: input,
      organisation: round6(0.5 * input),
    };
    nation.contradictions = sortContradictionKeys(nation.contradictions);
    nation.nationalQuestion = true;
  }
}

function sortContradictionKeys(contradictions) {
  const out = {};
  for (const id of Object.keys(contradictions).sort()) out[id] = contradictions[id];
  return out;
}

// v5 body for genuine v5 data; a v6 world is projected so the v5 codec keeps working on
// the current in-memory state (pre-016 round-trip tests still call encodeV5/decodeV5).
function encodeWorldV5Body(world) {
  const out = {
    version: 5,
    engine: 3,
    clock: encodeClock(world.clock),
    player: world.player,
    nations: {},
    meta: { ...encodeMeta(world.meta), gridMetaHash: world.meta.gridMetaHash },
    relations: encodeRelations(world.relations),
    wars: roundDeep(world.wars),
    records: {
      bulletins: roundDeep(world.records.bulletins),
      history: roundDeep(world.records.history),
      outcomes: roundDeep(world.records.outcomes),
      worldLog: roundDeep(world.records.worldLog),
      instrumentCounts: roundDeep(world.records.instrumentCounts),
    },
  };
  if (world.version >= 6) {
    out.nonAggression = encodeNonAggression(world.nonAggression);
    out.trade = encodeTradeV6(world.trade);
  }
  for (const id of Object.keys(world.nations).sort()) {
    out.nations[id] =
      world.version >= 6 ? encodeNationV6(world.nations[id]) : encodeNationV5(world.nations[id]);
  }
  return out;
}

export function encodeV5(world) {
  if (world.version !== 5 && world.version !== 6 && world.version !== 7) {
    throw new SaveError(`encodeV5 cannot encode version ${world.version}`);
  }
  return stableStringify(encodeWorldV5Body(world));
}

export function decodeV5(json) {
  let data;
  try {
    data = JSON.parse(json);
  } catch (error) {
    throw new SaveError(`invalid save JSON: ${error.message}`);
  }
  if (!data || data.version !== 5) throw new SaveError(`unsupported save version: ${data && data.version}`);
  if (data.engine !== 3) throw new SaveError(`unsupported save engine: ${data.engine}`);
  try {
    assertV5Invariants(data);
  } catch (error) {
    throw new SaveError(`invalid save state: ${error.message}`);
  }
  // A v5-tagged payload that carries the v6 field set is a projection of the live world;
  // decode it as v6 (the genuine-v5 shape has neither `trade` nor `nonAggression`).
  if (data.trade !== undefined || data.nonAggression !== undefined) {
    const v6 = { ...data, version: 6, engine: 4 };
    try {
      assertV6Invariants(v6);
    } catch (error) {
      throw new SaveError(`invalid save state: ${error.message}`);
    }
    return v6;
  }
  return data;
}

// §9.3 (016): v5 → v6 migration. Tariffs from §5.1, trade recomputed from §3 at the
// migrated tick, prices 100, ν full precision, recentActions cleared (4-bit → 6-bit),
// non-aggression expiries synthesised 24 months ahead for flagged pairs.
export function migrateV5(v5) {
  if (!v5 || typeof v5 !== 'object') throw new SaveError('invalid v5 save');
  if (v5.version !== 5) throw new SaveError(`migrateV5 requires version 5, got ${v5.version}`);
  if (v5.engine !== 3) throw new SaveError(`migrateV5 requires engine 3, got ${v5.engine}`);
  try {
    assertV5Invariants(v5);
  } catch (error) {
    throw new SaveError(`invalid v5 save state: ${error.message}`);
  }

  const clock = encodeClock(v5.clock);
  const nations = {};
  for (const id of Object.keys(v5.nations).sort()) {
    const nation = structuredClone(v5.nations[id]);
    nation.recentActions = [];
    nation.tariffs = initialTariffs(nation);
    nation.tradeRevenue = 0;
    nation.captivesAbolished = false;
    nations[id] = nation;
  }

  const world = {
    version: 6,
    engine: 4,
    clock,
    nations,
    player: v5.player,
    meta: {
      profileHash: v5.meta.profileHash,
      provenanceCounts: { ...v5.meta.provenanceCounts },
      gridMetaHash: v5.meta.gridMetaHash,
    },
    relations: structuredClone(v5.relations),
    wars: structuredClone(v5.wars),
    nonAggression: [],
    records: {
      bulletins: structuredClone(v5.records.bulletins),
      history: structuredClone(v5.records.history),
      outcomes: structuredClone(v5.records.outcomes),
      worldLog: structuredClone(v5.records.worldLog),
      instrumentCounts: structuredClone(v5.records.instrumentCounts),
    },
  };
  if (v5.meta.legacyUi) world.meta.legacyUi = structuredClone(v5.meta.legacyUi);

  const expiries = [];
  for (const entry of world.relations) {
    if (!(entry[3] & FLAGS.nonAggression)) continue;
    const total = clock.year * 12 + clock.month + 24; // 0-based month (§9.2)
    expiries.push([entry[0], { year: Math.floor(total / 12), month: total % 12 }]);
  }
  expiries.sort((left, right) => left[0] - right[0]);
  world.nonAggression = expiries;

  seedTrade(world);
  return world;
}

// Canonical v4 view of a world, used by the legacy codecs and v2/v3 migration.
export function projectV4(world) {
  const v4 = {
    version: 4,
    engine: 2,
    clock: encodeClock(world.clock),
    player: world.player,
    nations: structuredClone(world.nations),
    meta: encodeMeta(world.meta),
    records: {
      bulletins: structuredClone(world.records.bulletins),
      history: structuredClone(world.records.history),
      outcomes: structuredClone(world.records.outcomes),
      instrumentCounts: structuredClone(world.records.instrumentCounts),
    },
  };
  return JSON.parse(encodeV4(v4));
}

export function migrateV4(v4) {
  if (!v4 || typeof v4 !== 'object') throw new SaveError('invalid v4 save');
  if (v4.version !== 4) throw new SaveError(`migrateV4 requires version 4, got ${v4.version}`);
  if (v4.engine !== 2) throw new SaveError(`migrateV4 requires engine 2, got ${v4.engine}`);
  try {
    assertInvariants(v4, true);
  } catch (error) {
    throw new SaveError(`invalid v4 save state: ${error.message}`);
  }

  const clock = encodeClock(v4.clock);
  const nations = {};
  for (const id of Object.keys(v4.nations).sort()) {
    const stored = structuredClone(v4.nations[id]);
    stored.navy = navyTarget(stored);
    stored.recognition = recognitionFor(stored.kind);
    stored.warStatus = 'peace';
    stored.clientOf = null;
    stored.diploCd = {};
    nations[id] = stored;
  }

  const world = {
    version: 5,
    engine: 3,
    clock,
    nations,
    player: v4.player ?? PLAYER_DEFAULT,
    meta: {
      profileHash: v4.meta.profileHash,
      provenanceCounts: { ...v4.meta.provenanceCounts },
      gridMetaHash: hashString(stableStringify(WORLD.gridMeta ?? null)),
    },
    relations: [],
    wars: [],
    records: {
      bulletins: structuredClone(v4.records.bulletins),
      history: structuredClone(v4.records.history),
      outcomes: structuredClone(v4.records.outcomes),
      worldLog: [],
      instrumentCounts: structuredClone(v4.records.instrumentCounts),
    },
  };
  if (v4.meta.legacyUi) world.meta.legacyUi = structuredClone(v4.meta.legacyUi);
  initRelations(world);
  world.wars = [seededWar(clock)];
  world.records.worldLog = [seededDeclaration(clock)];
  return world;
}

function assertV3Invariants(data) {
  if (!data.clock || !data.nations) throw new Error('save is missing clock or nations');
  const expected = universeIds();
  const actual = Object.keys(data.nations).sort();
  if (actual.length !== expected.length) {
    throw new Error(`expected ${expected.length} entities, found ${actual.length}`);
  }
  for (let i = 0; i < expected.length; i++) {
    if (actual[i] !== expected[i]) throw new Error(`unknown or missing entity id: ${actual[i]}`);
  }
  for (const id of actual) {
    const nation = data.nations[id];
    if (nation.id !== id) throw new Error(`entity id mismatch: ${id}`);
    for (const field of [...V3_NATION_FIELDS, 'confidence']) {
      if (!Number.isFinite(nation[field])) throw new Error(`${id}: ${field} is not finite`);
    }
    for (const field of ['pop', 'output', 'revenue', 'expense', 'debt']) {
      if (nation[field] < 0) throw new Error(`${id}: ${field} is negative`);
    }
    let sum = 0;
    for (const key of CLASS_KEYS) {
      const share = nation.classes[key];
      if (!Number.isFinite(share) || share < 0) throw new Error(`${id}: class ${key} is invalid`);
      sum += share;
    }
    if (Math.abs(sum - 100) > 0.5) throw new Error(`${id}: class shares sum to ${sum}`);
  }
}

export function decodeV3(json) {
  let data;
  try {
    data = JSON.parse(json);
  } catch (error) {
    throw new SaveError(`invalid save JSON: ${error.message}`);
  }
  if (!data || data.version !== 3) throw new SaveError(`unsupported save version: ${data && data.version}`);
  if (data.engine !== 1) throw new SaveError(`unsupported save engine: ${data.engine}`);
  try {
    assertV3Invariants(data);
  } catch (error) {
    throw new SaveError(`invalid save state: ${error.message}`);
  }
  return data;
}

export function decodeV4(json) {
  let data;
  try {
    data = JSON.parse(json);
  } catch (error) {
    throw new SaveError(`invalid save JSON: ${error.message}`);
  }
  if (!data || data.version !== 4) throw new SaveError(`unsupported save version: ${data && data.version}`);
  if (data.engine !== 2) throw new SaveError(`unsupported save engine: ${data.engine}`);
  try {
    assertInvariants(data, true);
  } catch (error) {
    throw new SaveError(`invalid save state: ${error.message}`);
  }
  return data;
}

export function migrateV2(v2) {
  if (!v2 || typeof v2 !== 'object') throw new SaveError('invalid v2 save');
  const year = Number.isFinite(v2.year) ? Math.round(v2.year) : 1804;
  const month = Number.isFinite(v2.month) ? Math.round(v2.month) : 2;
  const world = createWorld({ seed: 1804, year, month });
  let count = 0;
  for (const id of Object.keys(world.nations)) {
    const nation = world.nations[id];
    nation.provenance = 'prior';
    nation.confidence = 0.4;
    count += 1;
  }
  world.clock.tick = 0;
  world.meta.provenanceCounts = { curated: 0, prior: count, assumption: 0 };
  world.meta.legacyUi = {
    selected: v2.selected,
    mode: v2.mode,
    events: v2.events,
    panel: v2.panel,
    split: v2.split,
    legendCollapsed: v2.legendCollapsed,
    visibleModules: v2.visibleModules,
  };
  return projectV4(world);
}

export function migrateV3(v3) {
  if (!v3 || typeof v3 !== 'object') throw new SaveError('invalid v3 save');
  if (v3.version !== 3) throw new SaveError(`migrateV3 requires version 3, got ${v3.version}`);
  if (v3.engine !== 1) throw new SaveError(`migrateV3 requires engine 1, got ${v3.engine}`);
  try {
    assertV3Invariants(v3);
  } catch (error) {
    throw new SaveError(`invalid v3 save state: ${error.message}`);
  }

  const clock = encodeClock(v3.clock);
  const nations = {};
  for (const id of Object.keys(v3.nations).sort()) {
    const stored = v3.nations[id];
    const nation = {
      id,
      kind: stored.kind,
      region: stored.region,
      archetype: stored.archetype,
      fiscal: Boolean(stored.fiscal),
      provenance: stored.provenance,
      confidence: round6(stored.confidence),
      pop: round6(stored.pop),
      output: round6(stored.output),
      revenue: round6(stored.revenue),
      expense: round6(stored.expense),
      debt: round6(stored.debt),
      dev: round6(stored.dev),
      urban: round6(stored.urban),
      literacy: round6(stored.literacy),
      capacity: round6(stored.capacity),
      legitimacy: round6(stored.legitimacy),
      unrest: round6(stored.unrest),
      classes: {},
      alive: Boolean(stored.alive),
    };
    for (const key of CLASS_KEYS) nation.classes[key] = round6(stored.classes[key]);
    nations[id] = derivePoliticalState(nation);
  }

  const world = {
    version: 4,
    engine: 2,
    clock,
    nations,
    player: PLAYER_DEFAULT,
    meta: {
      profileHash: v3.meta.profileHash,
      provenanceCounts: { ...v3.meta.provenanceCounts },
    },
    records: { bulletins: [], history: [], outcomes: [], instrumentCounts: {} },
  };
  if (v3.meta.legacyUi) world.meta.legacyUi = structuredClone(v3.meta.legacyUi);
  return world;
}
