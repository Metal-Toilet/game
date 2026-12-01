import { clamp, round6 } from './util.js';
import { DEMAND_PRIMARY, DEMAND_SECONDARY, voteFor } from './interests.js';
import { NEUTRAL_BIAS, ideologyBiasFor, ideologyFor, regimeFor } from './politics.js';
import {
  FLAGS,
  IDEOLOGY_INDEX,
  RECOGNITION,
  RIVALRIES,
  clearFlags,
  findRelation,
  flagsOf,
  gridMeta,
  isRivalry,
  pairKey,
  pairOrder,
  setFlags,
  stanceOf,
  structuralCached,
  structuralContext,
  trustOf,
} from './relations.js';
import { canFight, concludeWar, createWar, strengthWithTech, termsAllowed } from './war.js';

// Spec 015 §6/§7 — diplomacy budget, scoring, acceptance, call-up and casus belli.

export const DIPLO_ACTIONS = [
  'declare_war',
  'propose_alliance',
  'sue_for_peace',
  'impose_sanction',
  'concede_claim',
];

export const DIPLO_CD = {
  declare_war: 24,
  propose_alliance: 12,
  sue_for_peace: 6,
  impose_sanction: 6,
  concede_claim: 12,
};

export const DIPLO_LEG = {
  declare_war: -4,
  propose_alliance: -1,
  sue_for_peace: -2,
  impose_sanction: 0,
  concede_claim: -3,
};

export const CASUS_WEIGHTS = {
  claim: 1.0,
  treaty_violation: 1.0,
  alliance_callup: 1.0,
  rivalry: 0.9,
  colonial_rivalry: 0.7,
  trade_dispute: 0.5,
  border_incident: 0.4,
  regime_hostility: 0.3,
};

// §6.4 supplies these demand tokens for the diplomacy layer only; 014 keeps its own map.
export const DIPLO_SECONDARY = {
  landed: 'security',
  military: 'prestige',
  peasantry: 'peace',
  labour: 'peace',
  capital: 'trade_access',
  planters: 'trade_access',
  officials: 'security',
  clergy: 'moral_regulation',
  artisans: 'peace',
  pastoralists: 'security',
  coerced: 'peace',
};

// action → demanded token(s); not pinned in §6, recorded as an amendment in the evidence file.
export const DIPLO_TOKENS = {
  declare_war: ['security', 'prestige'],
  propose_alliance: ['security'],
  sue_for_peace: ['peace'],
  impose_sanction: ['trade_access'],
  concede_claim: ['prestige', 'peace'],
};

// Cost normalisation is left open by §6.2; leg/100 + the sanction output share (max 0.05).
// Execution cut-off calibrated so ~3 declarations and ~4 alliance attempts occur at t=0
// (G3 wants ≥20 wars / ≥5 alliances over 2400 ticks, while the 120-ring worldLog must keep
// whole war chains). Recorded as an amendment in the 015 evidence file.
export const DIPLO_THRESHOLD = 0.5;

export function diploBudget(nation) {
  return 1 + (nation.capacity >= 60 ? 1 : 0);
}

export function diplomacyBias(regime) {
  const bias = ideologyBiasFor(regime) ?? NEUTRAL_BIAS;
  const keys = Object.keys(bias);
  let total = 0;
  for (const key of keys) total += bias[key];
  return keys.length > 0 ? total / keys.length : 1;
}

export function alignDiplomacy(interestId, action) {
  const tokens = DIPLO_TOKENS[action] ?? [];
  let total = 0;
  for (const token of tokens) {
    if (DEMAND_PRIMARY[interestId] === token) total += 1;
    else if (DIPLO_SECONDARY[interestId] === token) total += 0.5;
  }
  return total;
}

export function blocPreference(nation, action) {
  const interests = nation.interests;
  // Sorted ids keep the floating-point sum identical after a save/load round-trip.
  const ids = Object.keys(interests).sort();
  let total = 0;
  for (const id of ids) total += voteFor(interests[id], id, nation.regime);
  if (!(total > 0)) return 0;
  let sum = 0;
  for (const id of ids)
    sum += (voteFor(interests[id], id, nation.regime) / total) * alignDiplomacy(id, action);
  return sum;
}

export function costNormalised(action) {
  return Math.abs(DIPLO_LEG[action] ?? 0) / 100 + (action === 'impose_sanction' ? 0.01 : 0);
}

export function strengthRatio(world, a, b) {
  const sa = strengthWithTech(world, world.nations[a]);
  const sb = strengthWithTech(world, world.nations[b]);
  if (sa + sb <= 0) return 0.5;
  return sa / (sa + sb);
}

export function sharedEnemy(world, a, b, hostile = null) {
  const sets = hostile ?? hostileSets(world);
  const left = sets.get(a);
  const right = sets.get(b);
  if (!left || !right) return 0;
  let common = 0;
  for (const id of left) if (right.has(id)) common += 1;
  return Math.min(1, common / 6);
}

export function hostileSets(world) {
  return buildContext(world).hostile;
}

const EMPTY_BUCKET = {
  warIds: [],
  warStance: [],
  warTrust: [],
  warFlags: [],
  allianceIds: [],
  allianceStance: [],
  allianceTrust: [],
};

// One pass per tick: bucket only actionable pairs per nation instead of cloning all
// 22,930 relations (keeps the diplomacy step inside the G8 budget). The context is
// reused per world so the per-tick buckets do not allocate thousands of arrays.
const contextCache = new WeakMap();

export function buildContext(world) {
  const { ids } = pairOrder();
  let ctx = contextCache.get(world);
  if (!ctx) {
    ctx = {
      ids,
      byNation: new Map(),
      allianceCount: new Map(),
      claims: new Map(),
      hostile: new Map(),
      regionIds: new Map(),
    };
    for (const id of ids) {
      const region = world.nations[id].region;
      if (!ctx.regionIds.has(region)) ctx.regionIds.set(region, []);
      ctx.regionIds.get(region).push(id);
    }
    contextCache.set(world, ctx);
  }
  for (const bucket of ctx.byNation.values()) {
    bucket.warIds.length = 0;
    bucket.warStance.length = 0;
    bucket.warTrust.length = 0;
    bucket.warFlags.length = 0;
    bucket.allianceIds.length = 0;
    bucket.allianceStance.length = 0;
    bucket.allianceTrust.length = 0;
  }
  ctx.allianceCount.clear();
  ctx.claims.clear();
  for (const set of ctx.hostile.values()) set.clear();

  const { byNation, allianceCount, claims, hostile } = ctx;
  const get = (id) => {
    let bucket = byNation.get(id);
    if (!bucket) {
      bucket = {
        warIds: [],
        warStance: [],
        warTrust: [],
        warFlags: [],
        allianceIds: [],
        allianceStance: [],
        allianceTrust: [],
      };
      byNation.set(id, bucket);
    }
    return bucket;
  };
  const getHostile = (id) => {
    let set = hostile.get(id);
    if (!set) {
      set = new Set();
      hostile.set(id, set);
    }
    return set;
  };
  // Flat primitive arrays per bucket: no per-pair objects to collect every tick.
  const pushPair = (id, other, stance, trust, flags, kind) => {
    const bucket = get(id);
    bucket[`${kind}Ids`].push(other);
    bucket[`${kind}Stance`].push(stance);
    bucket[`${kind}Trust`].push(trust);
    if (kind === 'war') bucket.warFlags.push(flags);
  };
  for (const entry of world.relations) {
    const i = Math.floor(entry[0] / 333);
    const j = entry[0] - i * 333;
    const a = ids[i];
    const b = ids[j];
    const stance = entry[1];
    const trust = entry[2];
    const flags = entry[3];
    if (stance <= -20) {
      pushPair(a, b, stance, trust, flags, 'war');
      pushPair(b, a, stance, trust, flags, 'war');
      getHostile(a).add(b);
      getHostile(b).add(a);
    }
    if (stance >= 0 && trust >= 35 && !(flags & FLAGS.atWar)) {
      pushPair(a, b, stance, trust, flags, 'alliance');
      pushPair(b, a, stance, trust, flags, 'alliance');
    }
    if (flags & FLAGS.alliance) {
      allianceCount.set(a, (allianceCount.get(a) || 0) + 1);
      allianceCount.set(b, (allianceCount.get(b) || 0) + 1);
    }
    if (flags & (FLAGS.claimA | FLAGS.claimB)) {
      const claimant = flags & FLAGS.claimA ? a : b;
      const target = claimant === a ? b : a;
      if (!claims.has(claimant)) claims.set(claimant, []);
      claims.get(claimant).push(target);
    }
  }
  return ctx;
}

function adjacency(world) {
  return structuralContext(world).meta.adjacency;
}

function sharesColonialRegion(world, a, b) {
  const context = structuralContext(world);
  const domainA = context.domainOf(a);
  const domainB = context.domainOf(b);
  if (domainA === domainB) return 0;
  const homeA = context.regionOf(domainA);
  const homeB = context.regionOf(domainB);
  const areaA = context.domainArea.get(domainA) || new Map();
  const areaB = context.domainArea.get(domainB) || new Map();
  for (const [region, px] of areaA) {
    if (region === homeA || region === homeB) continue;
    if (px >= 200 && (areaB.get(region) || 0) >= 200) return 1;
  }
  return 0;
}

function ideologyGap(world, a, b) {
  const na = world.nations[a];
  const nb = world.nations[b];
  const ia = IDEOLOGY_INDEX[ideologyFor(na.regime ?? regimeFor(na))] ?? 2;
  const ib = IDEOLOGY_INDEX[ideologyFor(nb.regime ?? regimeFor(nb))] ?? 2;
  return Math.abs(ia - ib);
}

export function claimantOf(world, a, b) {
  return claimantFrom(flagsOf(world, a, b), a, b);
}

function claimantFrom(flags, a, b) {
  if (!(flags & (FLAGS.claimA | FLAGS.claimB))) return null;
  const { index } = pairOrder();
  const lower = index.get(a) < index.get(b) ? a : b;
  const higher = lower === a ? b : a;
  return flags & FLAGS.claimA ? lower : higher;
}

// §7: every available kind is stored with its own `from` nation.
export function casusBelliFor(world, attacker, defender) {
  const list = [];
  const stance = stanceOf(world, attacker, defender);
  const flags = flagsOf(world, attacker, defender);
  const claimant = claimantOf(world, attacker, defender);
  if (claimant) {
    list.push({ kind: 'claim', from: claimant, target: claimant === attacker ? defender : attacker });
  }
  if (flags & (FLAGS.alliance | FLAGS.nonAggression | FLAGS.tradeAgreement)) {
    list.push({ kind: 'treaty_violation', from: defender, target: attacker });
  }
  if (isRivalry(attacker, defender)) list.push({ kind: 'rivalry', from: attacker, target: defender });
  if (sharesColonialRegion(world, attacker, defender)) {
    list.push({ kind: 'colonial_rivalry', from: attacker, target: defender });
  }
  const na = world.nations[attacker];
  const nb = world.nations[defender];
  if (stance <= -40 && na.dev >= 40 && nb.dev >= 40) {
    list.push({ kind: 'trade_dispute', from: attacker, target: defender });
  }
  if (adjacency(world).has(pairKey(attacker, defender)) && stance <= -30) {
    list.push({ kind: 'border_incident', from: attacker, target: defender });
  }
  if (ideologyGap(world, attacker, defender) >= 2 && stance <= -40) {
    list.push({ kind: 'regime_hostility', from: attacker, target: defender });
  }
  return list;
}

export function casusWeight(list) {
  let total = 0;
  for (const cause of list) total += CASUS_WEIGHTS[cause.kind] ?? 0;
  return total;
}

function warOf(world, id) {
  for (const war of world.wars) {
    if (war.sides.A.includes(id) || war.sides.B.includes(id)) return war;
  }
  return null;
}

function sideOf(war, id) {
  if (war.sides.A.includes(id)) return 'A';
  if (war.sides.B.includes(id)) return 'B';
  return null;
}

function perspectiveScore(war, id) {
  return sideOf(war, id) === 'B' ? -war.score : war.score;
}

function exhaustionOf(world, id) {
  let max = 0;
  for (const war of world.wars) {
    if (war.exhaustion && war.exhaustion[id] !== undefined) {
      max = Math.max(max, war.exhaustion[id]);
    }
  }
  return max;
}

export function strategicValue(world, action, actor, target, ctx = {}) {
  const stance = ctx.stance ?? stanceOf(world, actor, target);
  if (action === 'declare_war') {
    const claim = claimantOf(world, actor, target) ? 1 : 0;
    return 0.6 * (1 - strengthRatio(world, actor, target)) + 0.3 * claim + 0.1 * (-stance / 100);
  }
  if (action === 'propose_alliance') {
    return (
      0.5 * sharedEnemy(world, actor, target, ctx.hostile) +
      0.3 * (1 - Math.abs(stance - 30) / 100) +
      0.2 * ((ctx.trust ?? trustOf(world, actor, target)) / 100)
    );
  }
  if (action === 'sue_for_peace') {
    const war = ctx.war ?? warOf(world, actor);
    if (!war) return 0;
    return 0.6 * (1 - perspectiveScore(war, actor) / 100) + 0.4 * (exhaustionOf(world, actor) / 100);
  }
  if (action === 'impose_sanction') {
    return 0.5 * (-stance / 100) + 0.5 * (1 - strengthRatio(world, actor, target));
  }
  if (action === 'concede_claim') {
    return 0.6 * (exhaustionOf(world, actor) / 100) + 0.4 * (1 - strengthRatio(world, actor, target));
  }
  return 0;
}

export function utility(world, action, actor, target, ctx = {}) {
  const nation = world.nations[actor];
  return (
    0.55 * blocPreference(nation, action) +
    0.3 * strategicValue(world, action, actor, target, ctx) +
    0.15 * diplomacyBias(nation.regime) -
    costNormalised(action)
  );
}

export function actionLegal(world, actor, action, target, ctx = {}) {
  if (actor === target) return false;
  const a = world.nations[actor];
  const b = world.nations[target];
  if (!a || !b) return false;
  const stance = stanceOf(world, actor, target);
  const flags = flagsOf(world, actor, target);
  if (action === 'declare_war') {
    if (!canFight(a) || !canFight(b)) return false;
    if (flags & FLAGS.atWar) return false;
    if (flags & FLAGS.alliance) return false;
    if (a.warStatus === 'war' || b.warStatus === 'war') return false;
    if (!ctx.cheap) {
      const causes = casusBelliFor(world, actor, target);
      if (casusWeight(causes) < 0.4) return false;
    }
    return stance <= -20 || Boolean(claimantOf(world, actor, target)) || isRivalry(actor, target);
  }
  if (action === 'propose_alliance') {
    if (RECOGNITION.indexOf(a.recognition) > 1 || RECOGNITION.indexOf(b.recognition) > 1) return false;
    if (flags & (FLAGS.atWar | FLAGS.alliance)) return false;
    if (stance < 0 || trustOf(world, actor, target) < 35) return false;
    if ((ctx.allianceCount?.get(actor) || 0) >= 4 || (ctx.allianceCount?.get(target) || 0) >= 4) {
      return false;
    }
    return sharedEnemy(world, actor, target, ctx.hostile) > 0;
  }
  if (action === 'sue_for_peace') {
    return Boolean(ctx.war ?? warOf(world, actor));
  }
  if (action === 'impose_sanction') {
    return stance <= -10 && !(flags & FLAGS.alliance);
  }
  if (action === 'concede_claim') {
    return claimantOf(world, actor, target) === actor;
  }
  return false;
}

export function acceptAlliance(world, proposer, target, hostile = null) {
  const stance = stanceOf(world, proposer, target);
  const trust = trustOf(world, proposer, target);
  const common = sharedEnemy(world, proposer, target, hostile);
  return 0.3 * (stance / 100) + 0.4 * (trust / 100) + 0.3 * common > 0.35;
}

export function acceptPeace(world, war, actor) {
  const score = perspectiveScore(war, actor);
  const trust = trustOf(world, actor, war.sides[sideOf(war, actor) === 'A' ? 'B' : 'A'][0]);
  const stance = stanceOf(world, actor, war.sides[sideOf(war, actor) === 'A' ? 'B' : 'A'][0]);
  return (
    0.4 * (exhaustionOf(world, actor) / 100) +
      0.3 * (1 - score / 100) +
      0.2 * (trust / 100) +
      0.1 * (-stance / 100) >
    0.45
  );
}

// §9 cap: recheck against live state because several proposals can land in one month.
export function allianceCountOf(world, id) {
  const { ids } = pairOrder();
  let count = 0;
  for (const entry of world.relations) {
    if (!(entry[3] & FLAGS.alliance)) continue;
    const i = Math.floor(entry[0] / 333);
    const j = entry[0] - i * 333;
    if (ids[i] === id || ids[j] === id) count += 1;
  }
  return count;
}

function cooldownReady(actor, action, tick) {
  const last = actor.diploCd?.[action];
  if (last === undefined) return true;
  return tick - last >= DIPLO_CD[action];
}

export function pushWorldLog(world, entry) {
  const log = world.records.worldLog;
  log.push(entry);
  while (log.length > 120) log.shift();
}

function logEntry(world, kind, actor, target, extra = {}) {
  return { tick: world.clock.tick, kind, actor, target, warId: extra.warId ?? null, ...extra };
}

// §8.4: only the defender's allies are called; one hop, no cascade.
export function callUpAllies(world, war, events = [], hostile = null) {
  const { ids } = pairOrder();
  const attackerSide = new Set(war.sides.A);
  const defenderSide = new Set(war.sides.B);
  const joiners = [];
  for (const entry of [...world.relations]) {
    if (!(entry[3] & FLAGS.alliance)) continue;
    const i = Math.floor(entry[0] / 333);
    const j = entry[0] - i * 333;
    const a = ids[i];
    const b = ids[j];
    let ally = null;
    let defender = null;
    if (defenderSide.has(a) && !attackerSide.has(b)) {
      ally = b;
      defender = a;
    } else if (defenderSide.has(b) && !attackerSide.has(a)) {
      ally = a;
      defender = b;
    }
    if (!ally || defenderSide.has(ally) || attackerSide.has(ally)) continue;
    const nation = world.nations[ally];
    if (!canFight(nation)) continue;
    // §8.4 guard: an ally already at war with any member of this war (either side)
    // cannot join again, or createWar would store the same atWar pair under two wars.
    let atWarWithMember = false;
    for (const member of [...war.sides.A, ...war.sides.B]) {
      if (member === ally) continue;
      if (flagsOf(world, ally, member) & FLAGS.atWar) {
        atWarWithMember = true;
        break;
      }
    }
    if (atWarWithMember) continue;
    if (flagsOf(world, ally, war.sides.A[0]) & FLAGS.alliance) continue;
    const callup =
      trustOf(world, ally, defender) +
      0.3 * sharedEnemy(world, ally, defender, hostile) * 100 -
      0.4 * exhaustionOf(world, ally) -
      0.5 * nation.unrest;
    if (callup > 35) {
      war.sides.B.push(ally);
      defenderSide.add(ally);
      nation.warStatus = 'war';
      war.exhaustion[ally] = 0;
      war.casusBelli.push({ kind: 'alliance_callup', from: ally, target: war.sides.A[0] });
      for (const enemy of war.sides.A) setFlags(world, ally, enemy, FLAGS.atWar);
      pushWorldLog(
        world,
        logEntry(world, 'callup', ally, war.sides.A[0], {
          warId: war.id,
          casusBelli: [war.casusBelli[war.casusBelli.length - 1]],
        }),
      );
      events.push({ kind: 'callup', actor: ally, target: war.sides.A[0], warId: war.id });
      joiners.push(ally);
    } else {
      const trust = trustOf(world, ally, defender);
      const relation = findRelation(world, ally, defender);
      if (relation) relation[2] = round6(clamp(trust - 15, 0, 100));
      if (trust < 25) clearFlags(world, ally, defender, FLAGS.alliance);
    }
  }
  return joiners;
}

function shiftStance(world, a, b, delta, trustDelta = 0) {
  const entry = findRelation(world, a, b);
  if (!entry) return;
  entry[1] = round6(clamp(entry[1] + delta, -100, 100));
  if (trustDelta !== 0) entry[2] = round6(clamp(entry[2] + trustDelta, 0, 100));
}

export function declareWar(world, attacker, defender, events = [], ctx = {}) {
  const causes = casusBelliFor(world, attacker, defender);
  const war = createWar(world, {
    attacker,
    defender,
    casusBelli: causes,
    aims: aimsFor(world, attacker),
  });
  shiftStance(world, attacker, defender, -30, -20);
  clearFlags(world, attacker, defender, FLAGS.nonAggression | FLAGS.tradeAgreement);
  pushWorldLog(
    world,
    logEntry(world, 'declaration', attacker, defender, {
      warId: war.id,
      casusBelli: causes,
      theatres: [],
      terms: [],
    }),
  );
  events.push({ kind: 'declaration', actor: attacker, target: defender, warId: war.id });
  callUpAllies(world, war, events, ctx.hostile);
  return war;
}

export function aimsFor(world, actor) {
  const nation = world.nations[actor];
  const aims = [];
  const military = nation.interests.military;
  const capital = nation.interests.capital;
  if (military && military.loyalty >= 40) aims.push('prestige');
  if (capital && capital.loyalty >= 40) aims.push('trade_access');
  if (aims.length === 0) aims.push('security');
  return [...new Set(aims)];
}

function execute(world, actor, choice, rng, events, ctx) {
  const nation = world.nations[actor];
  const { action, target } = choice;
  nation.diploCd = nation.diploCd ?? {};
  nation.diploCd[action] = world.clock.tick;
  if (!actionLegal(world, actor, action, target, { ...ctx, war: choice.war })) {
    return null;
  }
  if (action === 'declare_war') {
    nation.legitimacy = round6(clamp(nation.legitimacy + DIPLO_LEG.declare_war, 0, 100));
    return declareWar(world, actor, target, events, ctx);
  }
  if (action === 'propose_alliance') {
    nation.legitimacy = round6(clamp(nation.legitimacy + DIPLO_LEG.propose_alliance, 0, 100));
    if ((ctx.allianceCount?.get(actor) || 0) >= 4 || (ctx.allianceCount?.get(target) || 0) >= 4) {
      return null;
    }
    if (acceptAlliance(world, actor, target, ctx.hostile)) {
      setFlags(world, actor, target, FLAGS.alliance);
      clearFlags(world, actor, target, FLAGS.tradeSanction); // §6.4
      ctx.allianceCount?.set(actor, (ctx.allianceCount.get(actor) || 0) + 1);
      ctx.allianceCount?.set(target, (ctx.allianceCount.get(target) || 0) + 1);
      shiftStance(world, actor, target, 0, 10);
      pushWorldLog(world, logEntry(world, 'alliance', actor, target));
      events.push({ kind: 'alliance', actor, target });
    } else {
      shiftStance(world, actor, target, 0, -5);
    }
    return null;
  }
  if (action === 'sue_for_peace') {
    const war = choice.war ?? warOf(world, actor);
    if (!war) return null;
    nation.legitimacy = round6(clamp(nation.legitimacy + DIPLO_LEG.sue_for_peace, 0, 100));
    if (acceptPeace(world, war, actor)) {
      const count = Math.abs(war.score) >= 60 ? 2 : Math.abs(war.score) >= 30 ? 1 : 0;
      const terms =
        war.score > 0
          ? termsAllowed(world, war, war.sides.A[0], war.sides.B[0], count)
          : war.score < 0
            ? termsAllowed(world, war, war.sides.B[0], war.sides.A[0], count)
            : [];
      const result = concludeWar(world, war, terms);
      events.push({ kind: 'peace', actor, target, warId: war.id });
      return result;
    }
    return null;
  }
  if (action === 'impose_sanction') {
    nation.debt = round6(nation.debt + 0.01 * nation.output);
    // Residual 016: clamp to the 3x annual-revenue ceiling tickNation and war.js enforce.
    if (nation.revenue > 0) {
      const ceiling = 3 * nation.revenue * 12;
      if (nation.debt > ceiling) nation.debt = round6(ceiling);
    }
    shiftStance(world, actor, target, -10, -5);
    clearFlags(world, actor, target, FLAGS.tradeAgreement);
    setFlags(world, actor, target, FLAGS.tradeSanction); // §6.4: peacetime trade blockade
    pushWorldLog(world, logEntry(world, 'sanction', actor, target));
    events.push({ kind: 'sanction', actor, target });
    return null;
  }
  if (action === 'concede_claim') {
    nation.legitimacy = round6(clamp(nation.legitimacy + DIPLO_LEG.concede_claim, 0, 100));
    clearFlags(world, actor, target, FLAGS.claimA | FLAGS.claimB);
    shiftStance(world, actor, target, 10, 5);
    return null;
  }
  return null;
}

const SCRATCH_ACTIONS = {
  declare_war: [],
  propose_alliance: [],
  sue_for_peace: [],
  impose_sanction: [],
  concede_claim: [],
};
const SCRATCH_PLAN = new Map();
const SCRATCH_FINALS = [];

export function chooseAction(world, actor, ctx, used, rng) {
  const nation = world.nations[actor];
  const tick = world.clock.tick;
  const bias = diplomacyBias(nation.regime);
  const ready = {
    declare_war: cooldownReady(nation, 'declare_war', tick),
    propose_alliance: cooldownReady(nation, 'propose_alliance', tick),
    sue_for_peace: cooldownReady(nation, 'sue_for_peace', tick),
    impose_sanction: cooldownReady(nation, 'impose_sanction', tick),
    concede_claim: cooldownReady(nation, 'concede_claim', tick),
  };

  const bucket = ctx.byNation.get(actor) ?? EMPTY_BUCKET;
  const claims = ctx.claims.get(actor);
  const possible = {
    declare_war: bucket.warIds.length > 0 || Boolean(claims),
    propose_alliance: bucket.allianceIds.length > 0 || (ctx.regionIds?.get(nation.region)?.length ?? 0) > 1,
    sue_for_peace: nation.warStatus === 'war',
    impose_sanction: bucket.warIds.length > 0,
    concede_claim: Boolean(claims),
  };

  // §6.2: a nation only spends a slot on an action that can still clear the cut-off.
  const plan = SCRATCH_PLAN;
  plan.clear();
  for (const action of DIPLO_ACTIONS) {
    if (!ready[action] || !possible[action]) continue;
    const bloc = blocPreference(nation, action);
    const base = 0.55 * bloc + 0.15 * bias - costNormalised(action);
    const required = (DIPLO_THRESHOLD - base) / 0.3;
    if (required <= 1) plan.set(action, { bloc, required });
  }
  if (plan.size === 0) return null;

  const byAction = SCRATCH_ACTIONS;
  for (const action of DIPLO_ACTIONS) byAction[action].length = 0;

  if (plan.has('sue_for_peace') && nation.warStatus === 'war') {
    const war = warOf(world, actor);
    if (war) {
      const other = sideOf(war, actor) === 'A' ? war.sides.B[0] : war.sides.A[0];
      if (other) byAction.sue_for_peace.push({ action: 'sue_for_peace', target: other, war });
    }
  }

  if (plan.has('declare_war')) {
    const { required } = plan.get('declare_war');
    for (let k = 0; k < bucket.warIds.length; k++) {
      const other = bucket.warIds[k];
      if (used.has(other)) continue;
      const claim = Boolean(bucket.warFlags[k] & (FLAGS.claimA | FLAGS.claimB));
      // 0.6·(1−ratio) + 0.3·claim + 0.1 ≤ claim ? 1 : 0.7
      if ((claim ? 1 : 0.7) < required) continue;
      byAction.declare_war.push({
        action: 'declare_war',
        target: other,
        key: other,
        stance: bucket.warStance[k],
        trust: bucket.warTrust[k],
        claim,
      });
    }
    // Claims and seeded rivalries can qualify below the −20 hostility bar.
    for (const target of ctx.claims.get(actor) ?? []) {
      const key = target;
      if (used.has(key) || byAction.declare_war.some((entry) => entry.key === key)) continue;
      byAction.declare_war.push({
        action: 'declare_war',
        target,
        key,
        stance: stanceOf(world, actor, target),
        trust: trustOf(world, actor, target),
        claim: true,
      });
    }
    for (const [a, b] of RIVALRIES) {
      const target = a === actor ? b : b === actor ? a : null;
      if (!target) continue;
      const key = target;
      if (used.has(key) || byAction.declare_war.some((entry) => entry.key === key)) continue;
      const flags = flagsOf(world, actor, target);
      byAction.declare_war.push({
        action: 'declare_war',
        target,
        key,
        stance: stanceOf(world, actor, target),
        trust: trustOf(world, actor, target),
        claim: Boolean(flags & (FLAGS.claimA | FLAGS.claimB)),
      });
    }
  }

  if (plan.has('propose_alliance')) {
    const seenAlliance = new Set();
    for (let k = 0; k < bucket.allianceIds.length; k++) {
      const other = bucket.allianceIds[k];
      if (used.has(other)) continue;
      seenAlliance.add(other);
      byAction.propose_alliance.push({
        action: 'propose_alliance',
        target: other,
        key: other,
        stance: bucket.allianceStance[k],
        trust: bucket.allianceTrust[k],
      });
    }
    // Absent (unstored) pairs read {stance:0, trust:35}; sample the same region so a
    // neutral partner can still be courted without scanning all 55k pairs.
    const region = nation.region;
    const regional = ctx.regionIds?.get(region) ?? [];
    let sampled = 0;
    for (const other of regional) {
      if (sampled >= 3) break;
      if (other === actor || seenAlliance.has(other)) continue;
      const key = other;
      if (used.has(key)) continue;
      const flags = flagsOf(world, actor, other);
      if (flags & (FLAGS.atWar | FLAGS.alliance)) continue;
      const stance = stanceOf(world, actor, other);
      const trust = trustOf(world, actor, other);
      if (stance < 0 || trust < 35) continue;
      sampled += 1;
      byAction.propose_alliance.push({
        action: 'propose_alliance',
        target: other,
        key,
        stance,
        trust,
      });
    }
  }

  if (plan.has('impose_sanction')) {
    const { required } = plan.get('impose_sanction');
    for (let k = 0; k < bucket.warIds.length; k++) {
      if (bucket.warFlags[k] & FLAGS.alliance) continue;
      if (0.5 * (-bucket.warStance[k] / 100) + 0.5 < required) continue;
      if (used.has(bucket.warIds[k])) continue;
      byAction.impose_sanction.push({
        action: 'impose_sanction',
        target: bucket.warIds[k],
        key: bucket.warIds[k],
        stance: bucket.warStance[k],
        trust: bucket.warTrust[k],
      });
    }
  }

  if (plan.has('concede_claim')) {
    for (const target of ctx.claims.get(actor) ?? []) {
      const key = target;
      if (used.has(key)) continue;
      byAction.concede_claim.push({ action: 'concede_claim', target, key });
    }
  }

  const finalists = SCRATCH_FINALS;
  finalists.length = 0;
  for (const action of DIPLO_ACTIONS) {
    const entry = plan.get(action);
    if (!entry) continue;
    const list = byAction[action];
    if (list.length === 0) continue;
    for (const candidate of list) {
      candidate.strategic = strategicValue(world, action, actor, candidate.target, {
        ...ctx,
        war: candidate.war,
        stance: candidate.stance,
        trust: candidate.trust,
      });
    }
    list.sort((left, right) => right.strategic - left.strategic || left.target.localeCompare(right.target));
    for (const candidate of list.slice(0, 5)) {
      if (
        !actionLegal(world, actor, action, candidate.target, {
          ...ctx,
          war: candidate.war,
          cheap: action === 'declare_war',
        })
      ) {
        continue;
      }
      candidate.utility =
        0.55 * entry.bloc + 0.3 * candidate.strategic + 0.15 * bias - costNormalised(action);
      finalists.push(candidate);
    }
  }

  if (finalists.length === 0) return null;
  let best = -Infinity;
  for (const candidate of finalists) {
    if (candidate.utility > best) best = candidate.utility;
  }
  if (best < DIPLO_THRESHOLD) return null;
  const tied = finalists.filter((candidate) => candidate.utility >= best - 0.05 * Math.abs(best));
  let choice = tied[0];
  if (tied.length > 1) choice = tied[Math.floor(rng.nextFloat() * tied.length)];
  return choice;
}

export function runDiplomacy(world, rng, events = []) {
  const ctx = buildContext(world);
  const ids = Object.keys(world.nations).sort();
  for (const actor of ids) {
    const nation = world.nations[actor];
    if (!canFight(nation)) continue;
    const used = new Set();
    let slots = diploBudget(nation);
    while (slots > 0) {
      slots -= 1;
      const choice = chooseAction(world, actor, ctx, used, rng);
      if (!choice) break;
      if (choice.key) used.add(choice.key);
      else used.add(choice.action);
      execute(world, actor, choice, rng, events, ctx);
    }
  }
  return events;
}
