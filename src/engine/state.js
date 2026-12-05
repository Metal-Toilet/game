import { WORLD } from '../world-data.js';
import { BASE_PROFILES, profileAt } from './profiles.js';
import { clamp, hashString, round6, stableStringify } from './util.js';
import { IDEOLOGY_BY_REGIME, REGIMES, coercionFor, regimeFor } from './politics.js';
import { INTERESTS, initialInterests, rulingBlocFor } from './interests.js';
import { CONTRADICTION_IDS, CONTRADICTIONS, initialContradictions, polePresent } from './contradictions.js';
import {
  FLAGS,
  FLAG_MASK,
  PAIR_STRIDE,
  decodePairIndex,
  initRelations,
  pairOrder,
  RECOGNITION,
  WAR_STATUS,
} from './relations.js';
import { COMMODITY_COUNT, initialTariffs, maxPairIndex, seedTrade } from './trade.js';
import { IDEA_IDS, seedIdeas } from './ideas.js';
import { TECH_IDS, seedTech } from './technology.js';

export const CLASS_KEYS = [
  'landowners',
  'peasants',
  'artisans',
  'workers',
  'merchants',
  'bureaucrats',
  'coerced',
  'pastoral',
];

export const INDEX_KEYS = ['dev', 'urban', 'literacy', 'capacity', 'legitimacy', 'unrest'];

export const INTEREST_KEYS = ['power', 'access', 'legal', 'organisation', 'loyalty', 'demandFulfil'];

export const PLAYER_DEFAULT = 'United Kingdom';

const IDEOLOGIES = Object.values(IDEOLOGY_BY_REGIME);

export const NAVY_BONUS = {
  'United Kingdom': 25,
  Netherlands: 18,
  Portugal: 12,
  France: 15,
  Spain: 12,
  'United States': 5,
};

const RECOGNITION_BY_KIND = {
  sovereign: 'recognized',
  client: 'limited',
  vassal: 'limited',
  tributary: 'limited',
  partitioned: 'limited',
  colony: 'limited',
  company: 'limited',
  contested: 'contested',
  'de-facto': 'none',
  customary: 'none',
  unexplored: 'none',
};

export function recognitionFor(kind) {
  return RECOGNITION_BY_KIND[kind] ?? 'none';
}

const navyMetaCache = new Map();

function ownerMetaFor(id) {
  if (navyMetaCache.has(id)) return navyMetaCache.get(id);
  const owners = (WORLD.gridMeta && WORLD.gridMeta.owners) || {};
  const owner = owners[id] || { areaPx: 0, coastalPx: 0 };
  navyMetaCache.set(id, owner);
  return owner;
}

export function navyTarget(nation) {
  if (nation.kind === 'unexplored') return 0;
  const owner = ownerMetaFor(nation.id);
  const areaPx = owner.areaPx || 0;
  const coastalPx = owner.coastalPx || 0;
  const coastalShare = coastalPx / Math.max(areaPx, 1);
  if (coastalShare === 0) return 0;
  const coastalScore = coastalPx / (coastalPx + 400);
  const bonus = NAVY_BONUS[nation.id] ?? 0;
  return round6(clamp(50 * coastalScore + 40 * (nation.capacity / 100) + bonus, 0, 100));
}

export function navyTick(world) {
  for (const id of Object.keys(world.nations).sort()) {
    const nation = world.nations[id];
    const target = navyTarget(nation);
    nation.navy = round6(clamp(nation.navy + (target - nation.navy) / 120, 0, 100));
  }
  return world;
}

function entityEntries() {
  const entries = new Map();
  for (const entry of WORLD.countries) entries.set(entry.name, entry);
  for (const entry of WORLD.nations) entries.set(entry.name, entry);
  return [...entries.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

export function universeIds() {
  return entityEntries().map(([name]) => name);
}

function contradictionPoles(id) {
  const entry = CONTRADICTIONS.find((item) => item.id === id);
  return entry ? entry.poles : [];
}

function sortKeys(object) {
  const out = {};
  for (const key of Object.keys(object).sort()) out[key] = object[key];
  return out;
}

export function derivePoliticalState(nation) {
  nation.regime = regimeFor(nation);
  nation.ideology = IDEOLOGY_BY_REGIME[nation.regime];
  nation.coercion = coercionFor(nation);
  nation.shortfallMonths = 0;
  nation.cooldowns = {};
  nation.recentActions = [];
  nation.interests = initialInterests(nation);
  nation.contradictions = initialContradictions(nation);
  nation.rulingBloc = rulingBlocFor(nation.interests, nation.regime);
  nation.nationalQuestion = false;
  nation.nationalQuestionInput = 0;
  return nation;
}

export function initialNation(name, entry, year) {
  const kind = entry ? entry.kind : 'customary';
  const region = entry ? entry.region : 'europe';
  const fiscal = Boolean(entry && entry.group !== 'nations');
  const curated = Object.hasOwn(BASE_PROFILES, name);
  const provenance = curated ? 'curated' : entry ? 'prior' : 'assumption';
  const confidence = curated ? 0.7 : entry ? 0.4 : 0.2;
  const profile = profileAt(name, entry, year);
  const unexplored = kind === 'unexplored';

  const pop = unexplored ? 0 : round6(clamp(profile.pop, 0, Infinity));
  const dev = round6(clamp(profile.dev, 0, 100));
  const urban = round6(clamp(profile.urban, 0, 100));
  const literacy = round6(clamp(profile.literacy, 0, 100));
  const capacity = round6(clamp(profile.capacity, 0, 100));
  const legitimacy = round6(clamp(profile.legitimacy, 0, 100));

  const output = round6(pop * (0.5 + dev / 50));
  const annualRevenue = round6(output * 0.08 * (capacity / 100));
  const classes = {};
  for (const key of CLASS_KEYS) {
    classes[key] = round6(profile.classes[key]);
  }

  const nation = {
    id: name,
    kind,
    region,
    archetype: profile.archetype,
    fiscal,
    provenance,
    confidence,
    pop,
    output,
    revenue: 0,
    expense: 0,
    debt: fiscal ? annualRevenue : 0,
    dev,
    urban,
    literacy,
    capacity,
    legitimacy,
    unrest: round6(clamp(100 - legitimacy + (100 - dev) * 0.18)),
    classes,
    alive: true,
  };

  nation.navy = navyTarget(nation);
  nation.recognition = recognitionFor(kind);
  nation.warStatus = 'peace';
  nation.clientOf = null;
  nation.diploCd = {};
  nation.tariffs = initialTariffs(nation);
  nation.tradeRevenue = 0;
  nation.captivesAbolished = false;
  // §4.1: technology levels, seeded where the 1804 gate holds (seedTech below).
  nation.tech = new Array(TECH_IDS.length).fill(0);

  return derivePoliticalState(nation);
}

export function createWorld({ seed = 1804, year = 1804, month = 2 } = {}) {
  const clock = { year, month, tick: 0, seed, rngState: seed >>> 0 };
  const nations = {};
  const provenanceCounts = { curated: 0, prior: 0, assumption: 0 };
  const profiles = {};

  for (const [name, entry] of entityEntries()) {
    const nation = initialNation(name, entry, year);
    nations[name] = nation;
    provenanceCounts[nation.provenance] += 1;

    const profile = profileAt(name, entry, year);
    profiles[name] = {
      pop: round6(profile.pop),
      dev: round6(profile.dev),
      urban: round6(profile.urban),
      literacy: round6(profile.literacy),
      gdp: round6(profile.gdp),
      capacity: round6(profile.capacity),
      legitimacy: round6(profile.legitimacy),
      archetype: profile.archetype,
    };
  }

  const world = {
    version: 7,
    engine: 5,
    clock,
    nations,
    player: PLAYER_DEFAULT,
    meta: {
      profileHash: hashString(stableStringify(profiles)),
      provenanceCounts,
      gridMetaHash: hashString(stableStringify(WORLD.gridMeta ?? null)),
    },
    relations: [],
    wars: [],
    nonAggression: [],
    records: {
      bulletins: [],
      history: [],
      outcomes: [],
      worldLog: [],
      instrumentCounts: {},
    },
  };
  initRelations(world);
  world.wars = [seededWar(clock)];
  world.records.worldLog = [seededDeclaration(clock)];
  seedTrade(world);
  seedIdeas(world);
  seedTech(world);
  return world;
}

export function seededWar(clock) {
  return {
    id: 'war:1',
    sides: { A: ['United Kingdom'], B: ['France'] },
    casusBelli: [
      { kind: 'rivalry', from: 'United Kingdom', target: 'France' },
      { kind: 'trade_dispute', from: 'United Kingdom', target: 'France' },
    ],
    aims: [],
    started: { year: clock.year, month: clock.month },
    months: 0,
    score: 0,
    theatres: [],
    exhaustion: { 'United Kingdom': 0, France: 0 },
  };
}

export function seededDeclaration(clock) {
  return {
    tick: clock.tick,
    kind: 'declaration',
    actor: 'United Kingdom',
    target: 'France',
    warId: 'war:1',
    casusBelli: [
      { kind: 'rivalry', from: 'United Kingdom', target: 'France' },
      { kind: 'trade_dispute', from: 'United Kingdom', target: 'France' },
    ],
    theatres: [],
    terms: [],
  };
}

export function cloneWorld(world) {
  return structuredClone(world);
}

export function worldHash(world) {
  return hashString(stableStringify(world));
}

function isSixDp(value) {
  return round6(value) === value;
}

function checkInterestRecord(id, interestId, entry, legacy = false) {
  if (!entry || typeof entry !== 'object') throw new Error(`${id}: interest ${interestId} is missing`);
  for (const key of INTEREST_KEYS) {
    if (!Number.isFinite(entry[key])) throw new Error(`${id}: ${interestId}.${key} is not finite`);
    if (!isSixDp(entry[key])) throw new Error(`${id}: ${interestId}.${key} is not 6 dp`);
  }
  if (entry.power < 0) throw new Error(`${id}: ${interestId}.power is negative`);
  if (entry.access < 0 || entry.access > 1) throw new Error(`${id}: ${interestId}.access is out of bounds`);
  if (entry.legal < 0 || entry.legal > 1) throw new Error(`${id}: ${interestId}.legal is out of bounds`);
  for (const key of ['organisation', 'loyalty']) {
    if (entry[key] < 0 || entry[key] > 100) throw new Error(`${id}: ${interestId}.${key} is out of bounds`);
  }
  if (entry.demandFulfil < 0 || entry.demandFulfil > 1) {
    throw new Error(`${id}: ${interestId}.demandFulfil is out of bounds`);
  }
  if (legacy) return;
  checkIdeasRecord(id, interestId, entry.ideas);
}

// Spec 017 §4.1: sparse per-interest idea presence — carrier-only, 10–100 at 6 dp, sorted.
function checkIdeasRecord(id, interestId, ideas) {
  if (!ideas || typeof ideas !== 'object' || Array.isArray(ideas)) {
    throw new Error(`${id}: ${interestId}.ideas is missing`);
  }
  const keys = Object.keys(ideas);
  const sorted = [...keys].sort();
  if (keys.join('|') !== sorted.join('|')) throw new Error(`${id}: ${interestId}.ideas is not sorted`);
  for (const ideaId of keys) {
    if (!IDEA_IDS.includes(ideaId)) throw new Error(`${id}: ${interestId}: unknown idea ${ideaId}`);
    const value = ideas[ideaId];
    if (!Number.isFinite(value)) throw new Error(`${id}: ${interestId}.ideas.${ideaId} is not finite`);
    if (!isSixDp(value)) throw new Error(`${id}: ${interestId}.ideas.${ideaId} is not 6 dp`);
    if (!(value > 0)) throw new Error(`${id}: ${interestId}.ideas.${ideaId} is not a carrier`);
    if (value < 10 || value > 100) {
      throw new Error(`${id}: ${interestId}.ideas.${ideaId} is out of bounds`);
    }
  }
}

function checkContradictionRecord(id, contradictionId, entry) {
  if (!entry || typeof entry !== 'object') {
    throw new Error(`${id}: contradiction ${contradictionId} is missing`);
  }
  for (const key of ['intensity', 'organisation']) {
    if (!Number.isFinite(entry[key])) {
      throw new Error(`${id}: ${contradictionId}.${key} is not finite`);
    }
    if (!isSixDp(entry[key])) throw new Error(`${id}: ${contradictionId}.${key} is not 6 dp`);
    if (entry[key] < 0 || entry[key] > 100) {
      throw new Error(`${id}: ${contradictionId}.${key} is out of bounds`);
    }
  }
}

export function assertInvariants(world, legacy = false) {
  if (!world || typeof world !== 'object') throw new Error('world state must be an object');
  if (legacy || world.version === 4 || world.version === 5) {
    if (world.version !== 4 && world.version !== 5) {
      throw new Error(`unsupported state version: ${world.version}`);
    }
    if (world.version === 4 && world.engine !== 2) {
      throw new Error(`unsupported engine version: ${world.engine}`);
    }
    if (world.version === 5 && world.engine !== 3) {
      throw new Error(`unsupported engine version: ${world.engine}`);
    }
    legacy = true;
  } else {
    if (world.version !== 7) throw new Error(`unsupported state version: ${world.version}`);
    if (world.engine !== 5) throw new Error(`unsupported engine version: ${world.engine}`);
  }
  if (!world.clock || !world.nations) throw new Error('world state is missing clock or nations');
  if (!world.records || !world.meta) throw new Error('world state is missing records or meta');
  for (const key of ['bulletins', 'history', 'outcomes']) {
    if (!Array.isArray(world.records[key])) throw new Error(`records.${key} is not an array`);
  }
  if (!legacy && !Array.isArray(world.records.worldLog)) {
    throw new Error('records.worldLog is not an array');
  }
  if (!world.records.instrumentCounts || typeof world.records.instrumentCounts !== 'object') {
    throw new Error('records.instrumentCounts is not an object');
  }
  if (typeof world.player !== 'string') throw new Error('world.player is not a string');

  const expected = universeIds();
  const actual = Object.keys(world.nations).sort();
  if (actual.length !== expected.length) {
    throw new Error(`expected ${expected.length} entities, found ${actual.length}`);
  }
  for (let i = 0; i < expected.length; i++) {
    if (actual[i] !== expected[i]) throw new Error(`unknown or missing entity id: ${actual[i]}`);
  }
  if (!Object.hasOwn(world.nations, world.player)) throw new Error(`unknown player nation: ${world.player}`);

  for (const id of actual) {
    const n = world.nations[id];
    if (n.id !== id) throw new Error(`entity id mismatch: ${id}`);
    for (const field of ['pop', 'output', 'revenue', 'expense', 'debt', 'confidence', ...INDEX_KEYS]) {
      if (!Number.isFinite(n[field])) throw new Error(`${id}: ${field} is not finite`);
    }
    for (const field of ['pop', 'output', 'revenue', 'expense', 'debt']) {
      if (n[field] < 0) throw new Error(`${id}: ${field} is negative`);
    }
    for (const field of INDEX_KEYS) {
      if (n[field] < 0 || n[field] > 100) throw new Error(`${id}: ${field} is out of bounds`);
    }
    if (n.confidence < 0 || n.confidence > 1) throw new Error(`${id}: confidence is out of bounds`);
    for (const field of [
      'pop',
      'output',
      'revenue',
      'expense',
      'debt',
      ...INDEX_KEYS,
      'coercion',
      'confidence',
    ]) {
      if (!isSixDp(n[field])) throw new Error(`${id}: ${field} is not 6 dp`);
    }
    let sum = 0;
    for (const key of CLASS_KEYS) {
      const share = n.classes[key];
      if (!Number.isFinite(share) || share < 0) throw new Error(`${id}: class ${key} is invalid`);
      sum += share;
    }
    if (Math.abs(sum - 100) > 0.5) throw new Error(`${id}: class shares sum to ${sum}`);

    if (!Number.isFinite(n.coercion) || n.coercion < 0 || n.coercion > 100) {
      throw new Error(`${id}: coercion is out of bounds`);
    }
    if (!REGIMES.includes(n.regime)) throw new Error(`${id}: unknown regime ${n.regime}`);
    if (!IDEOLOGIES.includes(n.ideology)) throw new Error(`${id}: unknown ideology ${n.ideology}`);
    if (!Number.isInteger(n.shortfallMonths) || n.shortfallMonths < 0) {
      throw new Error(`${id}: shortfallMonths is invalid`);
    }
    if (!n.cooldowns || typeof n.cooldowns !== 'object' || Array.isArray(n.cooldowns)) {
      throw new Error(`${id}: cooldowns is invalid`);
    }
    for (const instrumentId of Object.keys(n.cooldowns)) {
      const lastTick = n.cooldowns[instrumentId];
      if (!Number.isInteger(lastTick) || lastTick < 0) {
        throw new Error(`${id}: cooldowns.${instrumentId} is invalid`);
      }
    }
    if (!Array.isArray(n.recentActions) || n.recentActions.length > 18) {
      throw new Error(`${id}: recentActions is invalid`);
    }
    for (const entry of n.recentActions) {
      if (!Number.isInteger(entry) || entry < 0) {
        throw new Error(`${id}: recentActions has a bad entry`);
      }
    }

    const interestIds = Object.keys(n.interests || {});
    const sortedInterests = [...interestIds].sort();
    if (interestIds.join('|') !== sortedInterests.join('|')) {
      throw new Error(`${id}: interest keys are not sorted`);
    }
    for (const interestId of interestIds) {
      if (!INTERESTS.includes(interestId)) throw new Error(`${id}: unknown interest ${interestId}`);
      checkInterestRecord(id, interestId, n.interests[interestId], legacy);
    }

    if (!legacy) {
      if (typeof n.nationalQuestion !== 'boolean') {
        throw new Error(`${id}: nationalQuestion is not a boolean`);
      }
      if (n.nationalQuestion && !Object.hasOwn(n.contradictions || {}, 'national-question')) {
        throw new Error(`${id}: nationalQuestion is true without a national-question entry`);
      }
      if (
        !Number.isFinite(n.nationalQuestionInput) ||
        n.nationalQuestionInput < 0 ||
        n.nationalQuestionInput > 100 ||
        !isSixDp(n.nationalQuestionInput)
      ) {
        throw new Error(`${id}: nationalQuestionInput is invalid`);
      }
      if (!Array.isArray(n.tech) || n.tech.length !== TECH_IDS.length) {
        throw new Error(`${id}: tech must have ${TECH_IDS.length} entries`);
      }
      for (const level of n.tech) {
        if (!Number.isFinite(level) || level < 0 || level > 1) {
          throw new Error(`${id}: tech level is out of bounds`);
        }
        if (!isSixDp(level)) throw new Error(`${id}: tech level is not 6 dp`);
      }
    }

    const contradictionIds = Object.keys(n.contradictions || {});
    const sortedContradictions = [...contradictionIds].sort();
    if (contradictionIds.join('|') !== sortedContradictions.join('|')) {
      throw new Error(`${id}: contradiction keys are not sorted`);
    }
    for (const contradictionId of contradictionIds) {
      if (!CONTRADICTION_IDS.includes(contradictionId)) {
        throw new Error(`${id}: unknown contradiction ${contradictionId}`);
      }
      checkContradictionRecord(id, contradictionId, n.contradictions[contradictionId]);
    }
    for (const contradictionId of contradictionIds) {
      const entry = CONTRADICTION_IDS.includes(contradictionId)
        ? { poles: contradictionPoles(contradictionId) }
        : null;
      if (!entry) continue;
      for (const pole of entry.poles) {
        if (!polePresent(pole, interestIds)) {
          throw new Error(`${id}: ${contradictionId} pole ${pole} is outside the roster`);
        }
      }
    }

    const emptyRoster = interestIds.length === 0;
    if (emptyRoster !== (n.kind === 'unexplored' || !(n.pop > 0))) {
      throw new Error(`${id}: roster emptiness does not match kind/pop`);
    }
    const totalPower = interestIds.reduce((acc, interestId) => acc + n.interests[interestId].power, 0);
    if (emptyRoster !== !(totalPower > 0)) throw new Error(`${id}: total power does not match roster`);

    if (!Array.isArray(n.rulingBloc)) throw new Error(`${id}: rulingBloc is not an array`);
    if (n.rulingBloc.length > 3) throw new Error(`${id}: rulingBloc has too many entries`);
    for (const interestId of n.rulingBloc) {
      if (!interestIds.includes(interestId)) throw new Error(`${id}: rulingBloc has ${interestId}`);
    }
    if (!legacy) {
      if (!Number.isFinite(n.navy) || n.navy < 0 || n.navy > 100) {
        throw new Error(`${id}: navy is out of bounds`);
      }
      if (!isSixDp(n.navy)) throw new Error(`${id}: navy is not 6 dp`);
      if (!RECOGNITION.includes(n.recognition)) throw new Error(`${id}: unknown recognition`);
      if (!WAR_STATUS.includes(n.warStatus)) throw new Error(`${id}: unknown warStatus`);
      if (n.clientOf !== null && !Object.hasOwn(world.nations, n.clientOf)) {
        throw new Error(`${id}: clientOf is not a nation`);
      }
      if (n.clientOf === id) throw new Error(`${id}: clientOf is self`);
      if (n.clientOf !== null && world.nations[n.clientOf].clientOf !== null) {
        throw new Error(`${id}: clientOf chain is deeper than one`);
      }
      if (!n.diploCd || typeof n.diploCd !== 'object' || Array.isArray(n.diploCd)) {
        throw new Error(`${id}: diploCd is invalid`);
      }
      for (const action of Object.keys(n.diploCd)) {
        const lastTick = n.diploCd[action];
        if (!Number.isInteger(lastTick) || lastTick < 0) {
          throw new Error(`${id}: diploCd.${action} is invalid`);
        }
      }
      if (!Array.isArray(n.tariffs) || n.tariffs.length !== COMMODITY_COUNT) {
        throw new Error(`${id}: tariffs is invalid`);
      }
      for (const rate of n.tariffs) {
        if (!Number.isInteger(rate) || rate < 0 || rate > 40) {
          throw new Error(`${id}: tariffs is out of bounds`);
        }
      }
      if (!Number.isFinite(n.tradeRevenue) || n.tradeRevenue < 0 || !isSixDp(n.tradeRevenue)) {
        throw new Error(`${id}: tradeRevenue is invalid`);
      }
      if (typeof n.captivesAbolished !== 'boolean') {
        throw new Error(`${id}: captivesAbolished is invalid`);
      }
    }
  }

  if (!legacy) {
    assertRelations(world);
    assertTrade(world);
  }
  return true;
}

function assertRelations(world) {
  if (!Array.isArray(world.relations)) throw new Error('world.relations is not an array');
  if (!Array.isArray(world.wars)) throw new Error('world.wars is not an array');
  if (world.records.worldLog.length > 120) throw new Error('records.worldLog exceeds its ring');
  if (!Number.isFinite(world.meta.gridMetaHash)) throw new Error('meta.gridMetaHash is missing');
  if (!Object.hasOwn(world.nations, world.player)) throw new Error('player is unknown');

  const { ids, index } = pairOrder();
  let previous = -1;
  const atWar = new Map();
  const alliances = new Map();
  for (const entry of world.relations) {
    if (!Array.isArray(entry) || entry.length !== 4) throw new Error('relation entry has the wrong shape');
    const [value, stance, trust, flags] = entry;
    if (!Number.isInteger(value) || value < 0) throw new Error('relation pairIndex is invalid');
    if (value <= previous) throw new Error('relations are not sorted and unique');
    previous = value;
    const i = Math.floor(value / 333);
    const j = value - i * 333;
    if (i === j || i < 0 || j >= ids.length || i >= j) throw new Error('relation pairIndex is malformed');
    if (!Number.isFinite(stance) || stance < -100 || stance > 100) {
      throw new Error(`relation ${ids[i]}/${ids[j]} stance is out of bounds`);
    }
    if (!Number.isFinite(trust) || trust < 0 || trust > 100) {
      throw new Error(`relation ${ids[i]}/${ids[j]} trust is out of bounds`);
    }
    if (!isSixDp(stance) || !isSixDp(trust)) throw new Error('relation value is not 6 dp');
    if (!Number.isInteger(flags) || flags < 0 || (flags & ~FLAG_MASK) !== 0) {
      throw new Error(`relation ${ids[i]}/${ids[j]} flags are invalid`);
    }
    if (flags === 0 && Math.abs(stance) < 10) {
      throw new Error(`relation ${ids[i]}/${ids[j]} should not be stored`);
    }
    if (flags & FLAGS.atWar)
      atWar.set(`${ids[i]}\u0000${ids[j]}`, (atWar.get(`${ids[i]}\u0000${ids[j]}`) || 0) + 1);
    if (flags & FLAGS.alliance) {
      for (const id of [ids[i], ids[j]]) alliances.set(id, (alliances.get(id) || 0) + 1);
    }
  }
  for (const [id, count] of alliances) {
    if (count > 4) throw new Error(`${id}: more than 4 alliances`);
  }

  const seenWarIds = new Set();
  for (const war of world.wars) {
    if (typeof war.id !== 'string' || seenWarIds.has(war.id)) throw new Error('war id is invalid');
    seenWarIds.add(war.id);
    const sideA = war.sides && war.sides.A;
    const sideB = war.sides && war.sides.B;
    if (!Array.isArray(sideA) || !Array.isArray(sideB) || sideA.length === 0 || sideB.length === 0) {
      throw new Error(`${war.id}: sides are invalid`);
    }
    const members = new Set();
    for (const id of [...sideA, ...sideB]) {
      if (!Object.hasOwn(world.nations, id)) throw new Error(`${war.id}: unknown belligerent ${id}`);
      if (members.has(id)) throw new Error(`${war.id}: duplicate belligerent ${id}`);
      members.add(id);
      const nation = world.nations[id];
      if (!(nation.pop > 0) || nation.kind === 'unexplored') {
        throw new Error(`${war.id}: ${id} cannot fight`);
      }
    }
    if (members.size < 2) throw new Error(`${war.id}: fewer than two belligerents`);
    if (!Array.isArray(war.casusBelli) || war.casusBelli.length === 0) {
      throw new Error(`${war.id}: casus-belli chain is empty`);
    }
    for (const cause of war.casusBelli) {
      if (!cause || typeof cause.kind !== 'string' || typeof cause.from !== 'string') {
        throw new Error(`${war.id}: casus-belli entry is invalid`);
      }
      if (!index.has(cause.from) || !index.has(cause.target)) {
        throw new Error(`${war.id}: casus-belli nation is unknown`);
      }
    }
    for (const a of sideA) {
      for (const b of sideB) {
        const key = a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
        if (!atWar.has(key)) throw new Error(`${war.id}: ${a}/${b} is not flagged atWar`);
      }
    }
  }
  for (const [key, count] of atWar) {
    if (count !== 1) throw new Error(`atWar pair ${key} is stored ${count} times`);
    const [a, b] = key.split('\u0000');
    const wars = world.wars.filter(
      (war) =>
        (war.sides.A.includes(a) && war.sides.B.includes(b)) ||
        (war.sides.B.includes(a) && war.sides.A.includes(b)),
    );
    if (wars.length !== 1) throw new Error(`atWar pair ${a}/${b} belongs to ${wars.length} wars`);
  }
}

function assertPairIndex(value, label) {
  if (!Number.isInteger(value) || value < 0 || value > maxPairIndex()) {
    throw new Error(`${label}: pairIndex ${value} is out of bounds`);
  }
  const [i, j] = decodePairIndex(value);
  if (i >= j || j >= PAIR_STRIDE) throw new Error(`${label}: pairIndex ${value} is malformed`);
}

function assertTrade(world) {
  const trade = world.trade;
  if (!trade || typeof trade !== 'object') throw new Error('world.trade is missing');
  if (!Number.isFinite(trade.nu) || !(trade.nu > 0)) throw new Error('trade.nu is invalid');

  for (const key of ['prices', 'ref']) {
    if (!Array.isArray(trade[key]) || trade[key].length !== COMMODITY_COUNT) {
      throw new Error(`trade.${key} is invalid`);
    }
    for (const value of trade[key]) {
      if (!Number.isFinite(value)) throw new Error(`trade.${key} has a non-finite entry`);
      if (!isSixDp(value)) throw new Error(`trade.${key} has an entry that is not 6 dp`);
    }
  }
  for (const price of trade.prices) {
    if (price < 40 || price > 250) throw new Error('trade.prices is out of bounds');
  }
  for (const ref of trade.ref) {
    if (ref < 0) throw new Error('trade.ref is negative');
  }

  if (!Array.isArray(trade.pairs)) throw new Error('trade.pairs is not an array');
  let previousPair = -1;
  for (const pair of trade.pairs) {
    assertPairIndex(pair, 'trade.pairs');
    if (pair <= previousPair) throw new Error('trade.pairs is not sorted and unique');
    previousPair = pair;
  }
  const pairSet = new Set(trade.pairs);

  if (!Array.isArray(trade.routes)) throw new Error('trade.routes is not an array');
  let lastPair = -1;
  let lastCommodity = -1;
  for (const entry of trade.routes) {
    if (!Array.isArray(entry) || entry.length !== 3)
      throw new Error('trade.routes entry has the wrong shape');
    const [pair, commodity, flow] = entry;
    assertPairIndex(pair, 'trade.routes');
    if (!pairSet.has(pair)) throw new Error(`trade.routes pair ${pair} is not in trade.pairs`);
    if (!Number.isInteger(commodity) || commodity < 0 || commodity >= COMMODITY_COUNT) {
      throw new Error('trade.routes commodity is invalid');
    }
    if (pair < lastPair || (pair === lastPair && commodity <= lastCommodity)) {
      throw new Error('trade.routes is not sorted and unique');
    }
    lastPair = pair;
    lastCommodity = commodity;
    if (!Number.isFinite(flow) || !(flow > 0) || !isSixDp(flow)) {
      throw new Error('trade.routes flow is invalid');
    }
  }

  if (!Array.isArray(world.nonAggression)) throw new Error('world.nonAggression is not an array');
  let previousExpiry = -1;
  for (const entry of world.nonAggression) {
    if (!Array.isArray(entry) || entry.length !== 2)
      throw new Error('nonAggression entry has the wrong shape');
    const [pair, expiry] = entry;
    assertPairIndex(pair, 'nonAggression');
    if (pair <= previousExpiry) throw new Error('nonAggression is not sorted and unique');
    previousExpiry = pair;
    if (!expiry || typeof expiry !== 'object') throw new Error('nonAggression expiry is invalid');
    if (!Number.isInteger(expiry.year) || !Number.isInteger(expiry.month)) {
      throw new Error('nonAggression expiry date is invalid');
    }
  }
}
