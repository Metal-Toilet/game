import { clamp, round6 } from './util.js';
import { DEMAND_PRIMARY, DEMAND_SECONDARY, debtRatioOf } from './interests.js';
import { warBlockade } from './blockade.js';
import { techNavyFactor, techWarFactor } from './technology.js';
import {
  FLAGS,
  FLAG_MASK,
  RECOGNITION,
  clearFlags,
  findRelation,
  flagsOf,
  gridMeta,
  pairKey,
  pairOrder,
  setFlags,
  setNonAggression,
  setStance,
  structuralContext,
} from './relations.js';

// Spec 015 §8 — war state, theatre derivation, monthly resolution, termination and terms.

export const THEATRE_KINDS = ['metropolitan', 'colonial', 'naval'];
export const WAR_CAP_MONTHS = 24;
export const HOME_BONUS_THRESHOLD = 60;
export const TERM_ORDER = [
  'recognition',
  'tribute',
  'indemnity',
  'trade_concession',
  'client',
  'alliance_dissolution',
];
export const TERRITORIAL_TERMS = ['territory', 'annexation', 'cession', 'transfer'];

export function canFight(nation) {
  return Boolean(nation) && nation.pop > 0 && nation.kind !== 'unexplored';
}

export function strength(nation) {
  if (!nation) return 0;
  return (
    nation.coercion * (nation.capacity / 100) * (1 - nation.unrest / 200) * Math.sqrt(nation.legitimacy / 100)
  );
}

export function warSides(war) {
  return { A: war.sides.A, B: war.sides.B };
}

export function warMembers(war) {
  return [...war.sides.A, ...war.sides.B];
}

// §3.4: effective navy = stored navy × navy factor; stored `navy` is never mutated.
export function navySide(world, ids) {
  let max = 0;
  for (const id of ids) {
    const nation = world.nations[id];
    if (!nation) continue;
    const effective = nation.navy * techNavyFactor(world, nation);
    if (effective > max) max = effective;
  }
  return max;
}

// §3.4: war strength with the steel multiplier; base `strength` stays untouched.
export function strengthWithTech(world, nation) {
  return strength(nation) * techWarFactor(world, nation);
}

export function sideStrength(world, ids) {
  let total = 0;
  for (const id of ids) total += strengthWithTech(world, world.nations[id]);
  return total;
}

// ---------------------------------------------------------------------------
// Static geography (§8.2)
// ---------------------------------------------------------------------------

let areaCache = null;

function domainAreaIndex() {
  if (areaCache === null) {
    const meta = gridMeta();
    const domains = new Map();
    for (const [name, owner] of Object.entries(meta.owners)) {
      if (!owner.areaPx) continue;
      let byRegion = domains.get(owner.domain);
      if (!byRegion) {
        byRegion = new Map();
        domains.set(owner.domain, byRegion);
      }
      byRegion.set(owner.region, (byRegion.get(owner.region) || 0) + owner.areaPx);
    }
    areaCache = domains;
  }
  return areaCache;
}

function domainOf(world, id) {
  return structuralContext(world).domainOf(id);
}

function totalDomainArea(domain) {
  const byRegion = domainAreaIndex().get(domain);
  let total = 0;
  if (byRegion) for (const px of byRegion.values()) total += px;
  return total;
}

function sideArea(world, ids) {
  const terms = new Map();
  const domains = new Set();
  for (const id of ids) {
    const domain = domainOf(world, id);
    if (domains.has(domain)) continue;
    domains.add(domain);
    for (const [region, px] of domainAreaIndex().get(domain) || []) {
      terms.set(region, (terms.get(region) || 0) + px);
    }
  }
  let total = 0;
  for (const px of terms.values()) total += px;
  return { byRegion: terms, total };
}

function centroidOf(id) {
  const owner = gridMeta().owners[id];
  return owner && owner.centroid ? owner.centroid : [0, 0];
}

function largestInRegion(world, ids, region) {
  let best = null;
  const meta = gridMeta();
  for (const id of ids) {
    const owner = meta.owners[id];
    if (!owner || owner.region !== region || !owner.areaPx) continue;
    if (best === null || owner.areaPx > meta.owners[best].areaPx) best = id;
  }
  return best;
}

function regionDistance(world, idsA, idsB, region) {
  const a = largestInRegion(world, idsA, region);
  const b = largestInRegion(world, idsB, region);
  if (!a || !b) return 0;
  const [ax, ay] = centroidOf(a);
  const [bx, by] = centroidOf(b);
  // Saved state is 6 dp; keep the live value identical across a save/load replay.
  return round6(Math.hypot(ax - bx, ay - by));
}

function hasBorderPair(world, idsA, idsB, region) {
  const adjacency = structuralContext(world).meta.adjacency;
  for (const a of idsA) {
    const ownerA = gridMeta().owners[a];
    if (!ownerA || ownerA.region !== region) continue;
    for (const b of idsB) {
      const ownerB = gridMeta().owners[b];
      if (!ownerB || ownerB.region !== region) continue;
      if (adjacency.has(pairKey(a, b))) return true;
    }
  }
  return false;
}

function homeRegionOf(world, ids) {
  const nation = world.nations[ids[0]];
  return nation ? nation.region : 'europe';
}

function theatre(base) {
  return {
    id: null,
    kind: 'naval',
    home: false,
    region: 'europe',
    control: 0,
    weight: 1,
    distance: 0,
    ...base,
  };
}

// Lazy derivation: the seeded war ships with `theatres: []` (§8.2).
export function deriveTheatres(world, war) {
  if (war.theatres.length > 0) return war.theatres;
  const A = war.sides.A;
  const B = war.sides.B;
  const homeA = homeRegionOf(world, A);
  const homeB = homeRegionOf(world, B);
  const theatres = [];

  const borderA = [];
  const borderB = [];
  const adjacency = structuralContext(world).meta.adjacency;
  for (const a of A) {
    for (const b of B) {
      if (!adjacency.has(pairKey(a, b))) continue;
      const regionA = gridMeta().owners[a]?.region;
      const regionB = gridMeta().owners[b]?.region;
      if (regionA !== homeA && regionA !== homeB) continue;
      if (regionB !== homeA && regionB !== homeB) continue;
      borderA.push(a);
      borderB.push(b);
    }
  }
  if (borderA.length > 0) {
    theatres.push(
      theatre({
        kind: 'metropolitan',
        home: true,
        region: homeA,
        weight: 2,
        distance: regionDistance(world, A, B, homeA),
      }),
    );
  } else {
    theatres.push(theatre({ kind: 'naval', home: true, region: homeA, weight: 1.5 }));
  }

  const areaA = sideArea(world, A);
  const areaB = sideArea(world, B);
  const colonial = [];
  for (const [region, pxA] of areaA.byRegion) {
    if (region === homeA || region === homeB) continue;
    const pxB = areaB.byRegion.get(region) || 0;
    if (pxA < 200 || pxB < 200) continue;
    const share = Math.max(pxA / Math.max(areaA.total, 1), pxB / Math.max(areaB.total, 1));
    colonial.push({ region, pxA, pxB, share });
  }
  colonial.sort((left, right) => right.pxA + right.pxB - (left.pxA + left.pxB));
  for (const region of colonial.slice(0, 2)) {
    theatres.push(
      theatre({
        kind: 'colonial',
        region: region.region,
        weight: round6(clamp(region.share, 0.2, 1)),
        distance: regionDistance(world, A, B, region.region),
      }),
    );
  }

  if (theatres.length < 3) {
    const used = new Set(theatres.map((entry) => entry.region));
    const candidates = [];
    const navyA = navySide(world, A);
    const navyB = navySide(world, B);
    if (navyA > 20 || navyB > 20) {
      for (const [region, pxA] of areaA.byRegion) {
        if (region === homeA || region === homeB || used.has(region)) continue;
        const pxB = areaB.byRegion.get(region) || 0;
        if (pxA <= 0 || pxB <= 0) continue;
        if (hasBorderPair(world, A, B, region)) continue;
        candidates.push({ region, combined: pxA + pxB });
      }
    }
    candidates.sort((left, right) => right.combined - left.combined);
    if (candidates.length > 0) {
      theatres.push(theatre({ kind: 'naval', region: candidates[0].region, weight: 0.5 }));
    }
  }

  if (theatres.length > 3) theatres.length = 3;
  theatres.forEach((entry, index) => {
    entry.id = `theatre:${index + 1}`;
    entry.control = 0;
  });
  war.theatres = theatres;
  return war.theatres;
}

// ---------------------------------------------------------------------------
// Monthly resolution (§8.3)
// ---------------------------------------------------------------------------

function theatreValue(entry) {
  return entry.weight * Math.exp(-entry.distance / 400);
}

function distribute(world, ids, theatres) {
  const values = theatres.map(theatreValue);
  const sum = values.reduce((total, value) => total + value, 0) || 1;
  const commits = new Map();
  for (const id of ids) {
    const power = strengthWithTech(world, world.nations[id]);
    const cap = 0.6 * power;
    const shares = values.map((value) => (power * value) / sum);
    let total = shares.reduce((left, right) => left + right, 0);
    for (let pass = 0; pass < 8 && total > 0; pass++) {
      let excess = 0;
      let openValue = 0;
      for (let index = 0; index < shares.length; index++) {
        if (shares[index] > cap) {
          excess += shares[index] - cap;
          shares[index] = cap;
        }
        if (shares[index] < cap) openValue += values[index];
      }
      if (excess <= 0 || openValue <= 0) break;
      for (let index = 0; index < shares.length; index++) {
        if (shares[index] >= cap) continue;
        shares[index] += (excess * values[index]) / openValue;
      }
      total = shares.reduce((left, right) => left + right, 0);
    }
    commits.set(
      id,
      shares.map((value) => round6(clamp(value, 0, cap))),
    );
  }
  return commits;
}

function multFor(world, kind, ids) {
  if (kind !== 'naval') return 1;
  return 0.5 + (0.5 * navySide(world, ids)) / 100;
}

function committedSide(world, ids, commits, theatreIndex) {
  let total = 0;
  for (const id of ids) total += commits.get(id)[theatreIndex];
  return total;
}

function controlScore(war) {
  let weighted = 0;
  let total = 0;
  for (const entry of war.theatres) {
    weighted += entry.weight * entry.control;
    total += entry.weight;
  }
  let score = total > 0 ? weighted / total : 0;
  const home = war.theatres.find((entry) => entry.home);
  if (home && Math.abs(home.control) >= HOME_BONUS_THRESHOLD) score += Math.sign(home.control) * 10;
  return clamp(score, -100, 100);
}

export function resolveWarMonth(world, war, rng) {
  const theatres = deriveTheatres(world, war);
  const A = war.sides.A;
  const B = war.sides.B;
  const commitsA = distribute(world, A, theatres);
  const commitsB = distribute(world, B, theatres);

  for (let index = 0; index < theatres.length; index++) {
    const entry = theatres[index];
    const totalA = committedSide(world, A, commitsA, index);
    const totalB = committedSide(world, B, commitsB, index);
    const weightedA = totalA * multFor(world, entry.kind, A);
    const weightedB = totalB * multFor(world, entry.kind, B);
    if (weightedA + weightedB <= 0) continue;
    const ratio = weightedA / (weightedA + weightedB);
    const drift = 12 * (ratio - 0.5) + (rng ? rng.nextFloat() * 6 - 3 : 0);
    entry.control = round6(clamp(entry.control + drift, -100, 100));
  }

  war.score = round6(controlScore(war));
  war.months += 1;

  const strengthA = sideStrength(world, A);
  const strengthB = sideStrength(world, B);
  const totalStrength = strengthA + strengthB;
  const warRatioA = totalStrength > 0 ? strengthA / totalStrength : 0.5;
  const warRatioB = totalStrength > 0 ? strengthB / totalStrength : 0.5;

  const shares = new Map();
  for (const side of [A, B]) {
    for (const id of side) {
      const commits = side === A ? commitsA.get(id) : commitsB.get(id);
      const total = commits.reduce((left, right) => left + right, 0);
      let overseas = 0;
      for (let index = 0; index < theatres.length; index++) {
        const entry = theatres[index];
        if (!entry.home) overseas += commits[index];
      }
      shares.set(id, total > 0 ? clamp(overseas / total, 0, 1) : 0);
    }
  }

  for (const side of [A, B]) {
    const warRatio = side === A ? warRatioA : warRatioB;
    for (const id of side) {
      const nation = world.nations[id];
      if (!nation) continue;
      const next =
        (war.exhaustion[id] || 0) +
        0.5 +
        debtRatioOf(nation) / 4 +
        nation.unrest / 200 +
        1.5 * (1 - warRatio) +
        0.3 * (shares.get(id) || 0);
      war.exhaustion[id] = round6(clamp(next, 0, 100));
    }
  }

  return {
    score: war.score,
    months: war.months,
    exhaustion: war.exhaustion,
    armistice: armisticeDue(war),
  };
}

export function armisticeDue(war) {
  if (Math.abs(war.score) >= 60) return true;
  if (war.months >= WAR_CAP_MONTHS) return true;
  for (const id of Object.keys(war.exhaustion)) {
    if (war.exhaustion[id] >= 70) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Peace terms (§8.5)
// ---------------------------------------------------------------------------

export function termsAllowed(world, war, winner, loser, count) {
  const selected = [];
  if (!winner || !loser || count <= 0) return selected;
  for (const term of TERM_ORDER) {
    if (selected.length >= count) break;
    if (!termLegal(world, war, winner, loser, term)) continue;
    selected.push(term);
  }
  return selected;
}

export function termLegal(world, war, winner, loser, term) {
  if (TERRITORIAL_TERMS.includes(term)) return false;
  if (!TERM_ORDER.includes(term)) return false;
  if (term === 'client') {
    const loserNation = world.nations[loser];
    const winnerNation = world.nations[winner];
    if (!loserNation || !winnerNation) return false;
    if (loserNation.clientOf !== null) return false;
    if (winnerNation.clientOf !== null) return false;
    return true;
  }
  if (term === 'alliance_dissolution') {
    return alliancePartner(world, loser, winner) !== null;
  }
  return true;
}

function alliancePartner(world, loser, winner) {
  const { ids } = pairOrder();
  for (const entry of world.relations) {
    if (!(entry[3] & FLAGS.alliance)) continue;
    const i = Math.floor(entry[0] / 333);
    const j = entry[0] - i * 333;
    const a = ids[i];
    const b = ids[j];
    if (a === loser && b !== winner) return b;
    if (b === loser && a !== winner) return a;
  }
  return null;
}

export function applyPeaceTerms(world, war, winner, loser, terms) {
  if (war.termsApplied) return [];
  for (const term of terms) {
    if (TERRITORIAL_TERMS.includes(term)) {
      throw new Error(`territorial term "${term}" is not part of 015`);
    }
  }
  war.termsApplied = true;
  const applied = [];
  for (const term of terms) {
    if (!termLegal(world, war, winner, loser, term)) continue;
    applied.push(term);
    const winnerNation = world.nations[winner];
    const loserNation = world.nations[loser];
    if (term === 'tribute') {
      loserNation.debt = round6(loserNation.debt + 0.5 * loserNation.output);
      winnerNation.debt = round6(Math.max(0, winnerNation.debt - 0.5 * loserNation.output));
    } else if (term === 'indemnity') {
      loserNation.debt = round6(3 * loserNation.revenue * 12);
      winnerNation.legitimacy = round6(clamp(winnerNation.legitimacy + 5, 0, 100));
    } else if (term === 'recognition') {
      loserNation.recognition = RECOGNITION[Math.min(RECOGNITION.indexOf(loserNation.recognition) + 1, 3)];
      winnerNation.recognition = RECOGNITION[Math.max(RECOGNITION.indexOf(winnerNation.recognition) - 1, 0)];
    } else if (term === 'client') {
      loserNation.clientOf = winner;
      loserNation.recognition = 'limited';
    } else if (term === 'trade_concession') {
      setFlags(world, winner, loser, FLAGS.tradeAgreement);
    } else if (term === 'alliance_dissolution') {
      const partner = alliancePartner(world, loser, winner);
      if (partner) {
        clearFlags(world, loser, partner, FLAGS.alliance);
        setStance(
          world,
          loser,
          partner,
          -10,
          Math.max(0, (findRelation(world, loser, partner)?.[2] ?? 35) - 20),
        );
      }
    }
  }

  if (winner && loser) {
    const winnerNation = world.nations[winner];
    const loserNation = world.nations[loser];
    winnerNation.legitimacy = round6(clamp(winnerNation.legitimacy + 5, 0, 100));
    loserNation.legitimacy = round6(clamp(loserNation.legitimacy - 5, 0, 100));
    // Residual 016: a tribute term can push debt past the 3x annual-revenue ceiling;
    // clamp with the same ceiling tickNation enforces (tax-only revenue basis).
    if (loserNation.revenue > 0) {
      const ceiling = 3 * loserNation.revenue * 12;
      if (loserNation.debt > ceiling) loserNation.debt = round6(ceiling);
    }
    for (const [id, delta] of [
      [winner, -5],
      [loser, 5],
    ]) {
      const nation = world.nations[id];
      for (const key of ['fiscal-consent', 'world-subordination']) {
        const entry = nation.contradictions[key];
        if (entry) entry.intensity = round6(clamp(entry.intensity + delta, 0, 100));
      }
      for (const interestId of Object.keys(nation.interests)) {
        if (DEMAND_PRIMARY[interestId] !== 'peace' && DEMAND_SECONDARY[interestId] !== 'peace') continue;
        const entry = nation.interests[interestId];
        entry.demandFulfil = round6(clamp(entry.demandFulfil + 0.1, 0, 1));
      }
    }
  }
  return applied;
}

function pushLog(world, entry) {
  const log = world.records.worldLog;
  log.push(entry);
  while (log.length > 120) log.shift();
}

export function warLogEntry(world, war, kind, extra = {}) {
  return {
    tick: world.clock.tick,
    kind,
    warId: war.id,
    actor: war.sides.A[0],
    target: war.sides.B[0],
    ...extra,
  };
}

export function concludeWar(world, war, terms, blockades = null) {
  const members = warMembers(war);
  // §8.5: winner = score sign, but |score| < 10 is a draw (white peace).
  const draw = Math.abs(war.score) < 10;
  const winnerSide = draw ? null : war.score > 0 ? 'A' : 'B';
  const winner = winnerSide ? war.sides[winnerSide][0] : null;
  const loserSide = winnerSide === 'A' ? 'B' : winnerSide === 'B' ? 'A' : null;
  const loser = loserSide ? war.sides[loserSide][0] : null;

  const applied = winner && loser ? applyPeaceTerms(world, war, winner, loser, terms) : [];

  // §9.2: white peace stores a 24-month expiry on the 0-based clock.
  let expiry = null;
  if (applied.length === 0) {
    const total = world.clock.year * 12 + world.clock.month + 24;
    expiry = { year: Math.floor(total / 12), month: total % 12 };
  }

  for (const a of war.sides.A) {
    for (const b of war.sides.B) {
      // §6.4: peace clears the peacetime trade sanction on the pair.
      clearFlags(world, a, b, FLAGS.atWar | FLAGS.tradeSanction);
      const entry = findRelation(world, a, b);
      if (entry) {
        entry[1] = round6(Math.min(entry[1], -10));
        entry[2] = round6(clamp(entry[2] + 10, 0, 100));
        if (applied.length === 0) {
          entry[3] = (entry[3] | FLAGS.nonAggression) & FLAG_MASK;
          setNonAggression(world, entry[0], expiry);
        }
      }
    }
  }
  for (const id of members) {
    const nation = world.nations[id];
    if (nation) nation.warStatus = 'peace';
  }
  // §10: blockade_end inside concludeWar, using the top-of-tick strength when supplied.
  // Logged before the peace entry so the peace stays the terminal entry of the chain.
  const blockade = warBlockade(world, war);
  if (blockade) {
    const top =
      blockades && typeof blockades.get === 'function' ? blockades.get(blockade.blockaded) : undefined;
    const strength = top === undefined ? blockade.strength : top;
    if (strength > 0) {
      pushLog(world, {
        tick: world.clock.tick,
        kind: 'blockade_end',
        actor: blockade.blockader,
        target: blockade.blockaded,
        strength: round6(strength),
      });
    }
  }
  pushLog(
    world,
    warLogEntry(world, war, 'peace', {
      winner,
      loser,
      terms: applied,
      score: war.score,
      months: war.months,
      nonAggressionMonths: applied.length === 0 ? 24 : 0,
    }),
  );
  const index = world.wars.indexOf(war);
  if (index >= 0) world.wars.splice(index, 1);
  return { winner, loser, terms: applied };
}

// Resolves one month, logs the battle, and concludes the war if the armistice rule fires.
export function advanceWar(world, war, rng, { blockades = null } = {}) {
  const result = resolveWarMonth(world, war, rng);
  // Quarterly battle snapshots keep whole war chains inside the 120-entry worldLog ring.
  if (war.months === 1 || war.months % 3 === 0) {
    pushLog(
      world,
      warLogEntry(world, war, 'battle', {
        month: war.months,
        score: war.score,
        theatres: war.theatres.map((entry) => ({
          id: entry.id,
          kind: entry.kind,
          control: entry.control,
        })),
      }),
    );
  }
  if (!result.armistice) return { ...result, concluded: null };
  const count = Math.abs(war.score) >= 60 ? 2 : Math.abs(war.score) >= 30 ? 1 : 0;
  const terms =
    war.score > 0
      ? termsAllowed(world, war, war.sides.A[0], war.sides.B[0], count)
      : war.score < 0
        ? termsAllowed(world, war, war.sides.B[0], war.sides.A[0], count)
        : [];
  const concluded = concludeWar(world, war, terms, blockades);
  return { ...result, concluded };
}

// ---------------------------------------------------------------------------
// Declaration (§8.2 sides)
// ---------------------------------------------------------------------------

function dependentsOf(world, root) {
  const out = [];
  for (const id of Object.keys(world.nations)) {
    if (id === root) continue;
    const nation = world.nations[id];
    if (!canFight(nation)) continue;
    const pointer = nation.clientOf ?? domainOf(world, id);
    if (pointer === root) out.push(id);
  }
  return out.sort();
}

export function buildSides(world, attacker, defender) {
  if (!world.nations[attacker] || !world.nations[defender]) {
    throw new Error(`unknown belligerent ${attacker}/${defender}`);
  }
  const inA = new Set([attacker, ...dependentsOf(world, attacker)]);
  const inB = new Set([defender, ...dependentsOf(world, defender)]);
  // The explicit belligerents always stay on their own side; only dependents that
  // point at both sides are dropped (§8.2). Keeping them prevents an empty side when
  // a dependent declares on its own domain root.
  const depA = [...inA].filter((id) => id !== attacker && !inB.has(id));
  const depB = [...inB].filter((id) => id !== defender && !inA.has(id));
  // §8.4: a dependent already at war with an opposite-side member must not be pulled
  // into this war, or the same atWar pair would belong to two wars. The dependent is
  // dropped, never the explicit belligerent: A dependents are filtered against every
  // possible B member first, then B dependents against the kept A side.
  const atWar = (x, y) => Boolean(flagsOf(world, x, y) & FLAGS.atWar);
  const sideA = [attacker, ...depA.filter((id) => ![defender, ...depB].some((other) => atWar(id, other)))];
  const sideB = [defender, ...depB.filter((id) => !sideA.some((other) => atWar(id, other)))];
  return { A: sideA, B: sideB };
}

export function nextWarId(world) {
  let max = 0;
  const scan = (id) => {
    const match = /^war:(\d+)$/.exec(id ?? '');
    if (match) max = Math.max(max, Number(match[1]));
  };
  for (const war of world.wars) scan(war.id);
  // The log ring keeps ids monotonic after a war is removed from `world.wars`.
  for (const entry of world.records.worldLog) scan(entry.warId);
  return `war:${max + 1}`;
}

export function createWar(world, { attacker, defender, casusBelli, aims = [] }) {
  const sides = buildSides(world, attacker, defender);
  const war = {
    id: nextWarId(world),
    sides,
    casusBelli: Array.isArray(casusBelli) ? casusBelli : [],
    aims: [...aims],
    started: { year: world.clock.year, month: world.clock.month },
    months: 0,
    score: 0,
    theatres: [],
    exhaustion: {},
  };
  for (const id of warMembers(war)) {
    war.exhaustion[id] = 0;
    world.nations[id].warStatus = 'war';
  }
  for (const a of sides.A) {
    for (const b of sides.B) setFlags(world, a, b, FLAGS.atWar);
  }
  world.wars.push(war);
  return war;
}
