import { clamp, round6 } from './util.js';
import { CONTRADICTION_EFFECTS, TIER_RANK, deriveTier, principalContradiction } from './contradictions.js';
import { INSTRUMENT_IDS } from './instruments.js';
import { debtRatioOf } from './interests.js';

export const BULLETIN_KINDS = [
  'contradiction_tier',
  'rank_shift',
  'demand_petition',
  'material_shortfall',
  'outcome',
  'digest',
  'deadline_lapsed',
  'declaration',
  'callup',
  'battle',
  'peace',
  'sanction',
  'alliance',
  'trade_shock',
  'blockade',
  'idea_shift',
  'tech_adopted',
];

// §6 per-kind deadlines in months; deadline_lapsed is terminal (no deadline).
export const BULLETIN_DEADLINES = {
  contradiction_tier: 2,
  rank_shift: 6,
  demand_petition: 3,
  material_shortfall: 2,
  outcome: 1,
  digest: 1,
  deadline_lapsed: null,
  declaration: 2,
  callup: 2,
  battle: 1,
  peace: 2,
  sanction: 2,
  alliance: 3,
  trade_shock: 1,
  blockade: 2,
  idea_shift: 1,
  tech_adopted: 2,
};

// §11 severities; `battle` is 2 + |controlChange|/100 (supplied per event).
export const WORLD_SEVERITY = {
  declaration: 3,
  callup: 2,
  battle: 2,
  peace: 3,
  sanction: 1,
  alliance: 2,
  trade_shock: 1,
  blockade: 2,
  idea_shift: 1,
  tech_adopted: 1,
};

export const PENDING_CAP = 12;
export const HISTORY_CAP = 120;
export const OUTCOME_CAP = 240;
export const SURFACE_CAP = 4;
export const DIGEST_CAP = 1;
export const MONTH_INSERTS = SURFACE_CAP + DIGEST_CAP;

export function addMonths(date, months) {
  let year = date.year;
  let month = date.month + months;
  while (month > 11) {
    month -= 12;
    year += 1;
  }
  return { year, month };
}

export function dueAtOf(date, deadline) {
  return deadline === null || deadline === undefined ? null : addMonths(date, deadline);
}

// §6 severity = maxTierRank(cited) + (any cited is principal ? 1 : 0) + maxOrganisation(cited)/100.
export function severityOf(nation, contradictions, interests) {
  const principal = principalContradiction(nation.contradictions);
  let maxTier = 0;
  let maxOrganisation = 0;
  let citesPrincipal = false;
  for (const id of contradictions) {
    const entry = nation.contradictions[id];
    if (!entry) continue;
    maxTier = Math.max(maxTier, TIER_RANK[deriveTier(entry.intensity)]);
    maxOrganisation = Math.max(maxOrganisation, entry.organisation);
    if (id === principal) citesPrincipal = true;
  }
  for (const id of interests) {
    const entry = nation.interests[id];
    if (entry) maxOrganisation = Math.max(maxOrganisation, entry.organisation);
  }
  return round6(maxTier + (citesPrincipal ? 1 : 0) + maxOrganisation / 100);
}

export function instrumentsFor(contradictions) {
  const cited = new Set(contradictions);
  return INSTRUMENT_IDS.filter((id) => {
    const effects = CONTRADICTION_EFFECTS[id] ?? {};
    return Object.keys(effects).some((contradictionId) => cited.has(contradictionId));
  });
}

export function bulletinSeq(id) {
  const parts = String(id).split(':');
  const seq = Number(parts[parts.length - 1]);
  return Number.isFinite(seq) ? seq : 0;
}

export function maxSeq(world) {
  let max = 0;
  for (const entry of world.records.bulletins) max = Math.max(max, bulletinSeq(entry.id));
  for (const month of world.records.history) {
    for (const entry of month.bulletins ?? []) max = Math.max(max, bulletinSeq(entry.id));
  }
  return max;
}

// §5/§6 stakes template: '{kind}: {principalId} ({nation})'.
export function stakesFor(nation, kind) {
  const principal = principalContradiction(nation.contradictions);
  return `${kind}: ${principal ?? 'none'} (${nation.id})`;
}

function createWorldBulletin(world, nation, event, nextSeq) {
  const date = { year: world.clock.year, month: world.clock.month };
  const deadline = BULLETIN_DEADLINES[event.kind] ?? null;
  return {
    id: `b:${nation.id}:${nextSeq()}`,
    date,
    source: 'world',
    target: nation.id,
    kind: event.kind,
    contradictions: [],
    interests: [],
    stakes: `${event.kind}: ${event.actor ?? 'unknown'} → ${event.target ?? 'unknown'}`,
    deadline,
    dueAt: dueAtOf(date, deadline),
    instruments: [],
    severity: round6(event.severity ?? WORLD_SEVERITY[event.kind] ?? 1),
    refs: [event.actor, event.target].filter(Boolean).sort(),
    warId: event.warId ?? null,
  };
}

function createDedicatedWorldBulletin(world, nation, kind, severity, nextSeq, fields) {
  const date = { year: world.clock.year, month: world.clock.month };
  const deadline = BULLETIN_DEADLINES[kind] ?? null;
  return {
    id: `b:${nation.id}:${nextSeq()}`,
    date,
    source: 'world',
    target: nation.id,
    kind,
    contradictions: [],
    interests: [],
    stakes: fields.stakes,
    deadline,
    dueAt: dueAtOf(date, deadline),
    instruments: [],
    severity,
    refs: fields.refs,
    warId: fields.warId ?? null,
  };
}

// §10: a commodity price moved more than 15 % in one month; target is the player.
export function createTradeShockBulletin(world, nation, moves, nextSeq) {
  const listed = moves
    .map((move) => `${move.commodity} ${move.change > 0 ? '+' : ''}${(move.change * 100).toFixed(1)}%`)
    .join(', ');
  return createDedicatedWorldBulletin(world, nation, 'trade_shock', 1, nextSeq, {
    stakes: `trade_shock: ${listed}`,
    refs: [nation.id],
  });
}

// §10: a new blockade started against the player; target is the player.
export function createBlockadeBulletin(world, nation, event, nextSeq) {
  return createDedicatedWorldBulletin(world, nation, 'blockade', 2, nextSeq, {
    stakes: `blockade: ${event.actor ?? 'unknown'} → ${event.target ?? 'unknown'}`,
    refs: [event.actor, event.target].filter(Boolean).sort(),
    warId: event.warId ?? null,
  });
}

function createBulletin(world, nation, kind, contradictions, interests, nextSeq) {
  const date = { year: world.clock.year, month: world.clock.month };
  const deadline = BULLETIN_DEADLINES[kind] ?? null;
  const sortedContradictions = [...new Set(contradictions)].sort();
  const sortedInterests = [...new Set(interests)].sort();
  return {
    id: `b:${nation.id}:${nextSeq()}`,
    date,
    source: 'nation',
    target: nation.id,
    kind,
    contradictions: sortedContradictions,
    interests: sortedInterests,
    stakes: stakesFor(nation, kind),
    deadline,
    dueAt: dueAtOf(date, deadline),
    instruments: instrumentsFor(sortedContradictions),
    severity: severityOf(nation, sortedContradictions, sortedInterests),
  };
}

function citesPrincipal(bulletin, principal) {
  return Boolean(principal) && bulletin.contradictions.includes(principal);
}

export function chooseEviction(world, nation) {
  const pending = world.records.bulletins;
  const principal = principalContradiction(nation.contradictions);
  const spared = pending.filter((bulletin) => !citesPrincipal(bulletin, principal));
  const pool = spared.length > 0 ? spared : pending;
  let victim = pool[0];
  for (const bulletin of pool) {
    if (bulletin.severity < victim.severity) victim = bulletin;
    else if (bulletin.severity === victim.severity && bulletinSeq(bulletin.id) < bulletinSeq(victim.id)) {
      victim = bulletin;
    }
  }
  return victim;
}

export function insertPending(world, nation, bulletin) {
  const pending = world.records.bulletins;
  if (pending.length >= PENDING_CAP) {
    const victim = chooseEviction(world, nation);
    pending.splice(pending.indexOf(victim), 1);
  }
  pending.push(bulletin);
  return bulletin;
}

export function generateCandidates(world, nation, ctx, nextSeq) {
  const candidates = [];
  const principal = principalContradiction(nation.contradictions);
  const before = ctx.before;

  if (before) {
    for (const id of Object.keys(nation.contradictions).sort()) {
      const tier = deriveTier(nation.contradictions[id].intensity);
      const prior = before.tiers[id];
      if (!prior || TIER_RANK[tier] <= TIER_RANK[prior]) continue;
      candidates.push(createBulletin(world, nation, 'contradiction_tier', [id], [], nextSeq));
    }
    if (principal && before.principal && principal !== before.principal) {
      candidates.push(
        createBulletin(world, nation, 'rank_shift', [before.principal, principal], [], nextSeq),
      );
    }
  }

  for (const id of Object.keys(nation.interests).sort()) {
    const loyalty = nation.interests[id].loyalty;
    if (!(loyalty < 30)) continue;
    if (before && before.loyalties[id] !== undefined && before.loyalties[id] < 30) continue;
    candidates.push(createBulletin(world, nation, 'demand_petition', [], [id], nextSeq));
  }

  const debtRatio = debtRatioOf(nation);
  const crossed = debtRatio >= 2.5 && (!before || before.debtRatio < 2.5);
  if (nation.shortfallMonths >= 3 || crossed) {
    candidates.push(
      createBulletin(world, nation, 'material_shortfall', principal ? [principal] : [], [], nextSeq),
    );
  }

  for (const outcome of ctx.outcomes ?? []) {
    if (outcome.nation !== nation.id) continue;
    candidates.push(createBulletin(world, nation, 'outcome', [outcome.contradiction], [], nextSeq));
  }

  for (const event of ctx.worldEvents ?? []) {
    if (event.kind === 'trade_shock') continue;
    if (event.kind === 'blockade') {
      if (nation.id !== world.player) continue;
      const targeted = event.target === nation.id || (event.targets ?? []).includes(nation.id);
      if (targeted) candidates.push(createBlockadeBulletin(world, nation, event, nextSeq));
      continue;
    }
    if (event.kind === 'idea_shift' || event.kind === 'tech_adopted') {
      if (nation.id !== world.player || event.nation !== nation.id) continue;
      candidates.push(
        createDedicatedWorldBulletin(world, nation, event.kind, 1, nextSeq, {
          stakes:
            event.kind === 'idea_shift'
              ? `idea_shift: ${event.idea} ${event.from}→${event.to}`
              : `tech_adopted: ${event.tech} ${event.level}`,
          refs: [nation.id],
        }),
      );
      continue;
    }
    if (event.kind === 'national_question') {
      if (nation.id !== world.player || event.nation !== nation.id) continue;
      candidates.push(
        createDedicatedWorldBulletin(world, nation, 'contradiction_tier', 2, nextSeq, {
          stakes: `national_question: ${event.label}`,
          refs: [nation.id],
        }),
      );
      continue;
    }
    if (event.actor !== nation.id && event.target !== nation.id) continue;
    candidates.push(createWorldBulletin(world, nation, event, nextSeq));
  }

  if (nation.id === world.player && Array.isArray(ctx.tradeShock) && ctx.tradeShock.length > 0) {
    candidates.push(createTradeShockBulletin(world, nation, ctx.tradeShock, nextSeq));
  }

  return candidates;
}

function makeDigest(world, nation, constituents, nextSeq) {
  const contradictions = [];
  const interests = [];
  for (const bulletin of constituents) {
    contradictions.push(...bulletin.contradictions);
    interests.push(...bulletin.interests);
  }
  const digest = createBulletin(world, nation, 'digest', contradictions, interests, nextSeq);
  digest.stakes = `digest: ${constituents.length} situations`;
  digest.severity = round6(Math.max(...constituents.map((bulletin) => bulletin.severity)));
  return digest;
}

export function surfaceCandidates(world, nation, candidates, nextSeq) {
  const ordered = candidates
    .map((bulletin, index) => ({ bulletin, index }))
    .sort((a, b) => b.bulletin.severity - a.bulletin.severity || a.index - b.index)
    .map((entry) => entry.bulletin);
  const surfaced = ordered.slice(0, SURFACE_CAP);
  const rest = ordered.slice(SURFACE_CAP);
  for (const bulletin of surfaced) insertPending(world, nation, bulletin);
  if (rest.length > 0 && DIGEST_CAP > 0)
    insertPending(world, nation, makeDigest(world, nation, rest, nextSeq));
  return surfaced;
}

function lapseTarget(nation, bulletin) {
  const principal = principalContradiction(nation.contradictions);
  if (principal && bulletin.contradictions.includes(principal)) return principal;
  if (principal) return principal;
  return bulletin.contradictions.find((id) => Object.hasOwn(nation.contradictions, id)) ?? null;
}

// §6 expiry: clock >= dueAt → remove, emit deadline_lapsed, +4 intensity on the principal contradiction.
export function expirePending(world, nation) {
  const pending = world.records.bulletins;
  const date = { year: world.clock.year, month: world.clock.month };
  const lapsed = [];
  let seq = maxSeq(world);
  const nextSeq = () => {
    seq += 1;
    return seq;
  };
  for (let i = pending.length - 1; i >= 0; i--) {
    const bulletin = pending[i];
    if (!bulletin.dueAt) continue;
    const due = bulletin.dueAt;
    const reached = date.year > due.year || (date.year === due.year && date.month >= due.month);
    if (!reached) continue;
    pending.splice(i, 1);
    const contradiction = lapseTarget(nation, bulletin);
    if (contradiction && Object.hasOwn(nation.contradictions, contradiction)) {
      const entry = nation.contradictions[contradiction];
      entry.intensity = round6(clamp(entry.intensity + 4, 0, 100));
    }
    const notice = createBulletin(
      world,
      nation,
      'deadline_lapsed',
      contradiction ? [contradiction] : bulletin.contradictions,
      bulletin.interests,
      nextSeq,
    );
    lapsed.push(notice);
  }
  return lapsed.reverse();
}

export function appendHistory(world, entries) {
  const history = world.records.history;
  history.push({
    date: { year: world.clock.year, month: world.clock.month },
    bulletins: entries,
  });
  if (history.length > HISTORY_CAP) history.splice(0, history.length - HISTORY_CAP);
  return history;
}

export function trimOutcomes(world) {
  const outcomes = world.records.outcomes;
  if (outcomes.length > OUTCOME_CAP) outcomes.splice(0, outcomes.length - OUTCOME_CAP);
  return outcomes;
}

// §6 records step: expiry, surfacing (<= 4 + <= 1 digest), history ring, outcomes ring.
export function recordMonth(world, ctx = {}) {
  const nation = world.nations[world.player];
  const entries = [];
  if (nation) entries.push(...expirePending(world, nation));
  if (nation && Object.keys(nation.interests).length > 0) {
    let seq = maxSeq(world);
    const nextSeq = () => {
      seq += 1;
      return seq;
    };
    const candidates = generateCandidates(world, nation, ctx, nextSeq);
    entries.push(...surfaceCandidates(world, nation, candidates, nextSeq));
  }
  appendHistory(world, entries);
  trimOutcomes(world);
  return entries;
}
