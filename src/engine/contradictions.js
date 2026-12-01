import { clamp, round6 } from './util.js';
import {
  debtRatioOf,
  legalAverage,
  legalOf,
  powerShares,
  refreshPowers,
  rulingBlocFor,
  sortKeys,
} from './interests.js';

export const CONTRADICTION_IDS = [
  'surplus-tenure',
  'accumulation-labour',
  'coercion-freedom',
  'extraction-autonomy',
  'fiscal-consent',
  'enclosure-mobility',
  'rights-dependence',
  'world-subordination',
  'church-state',
  'centre-periphery',
  'national-question',
];

export const TIERS = ['latent', 'trenchant', 'antagonistic'];

export const TIER_RANK = { latent: 1, trenchant: 2, antagonistic: 3 };

const EXTRACTION_KINDS = ['colony', 'company', 'client', 'vassal', 'tributary', 'partitioned'];

export const CONTRADICTIONS = [
  {
    id: 'surplus-tenure',
    poles: ['landed', 'peasantry'],
    channel: 'fiscal',
    input: (c) => 0.45 * (1 - c.fulfil('peasantry')) + 0.3 * (c.unrest / 100) + 0.25 * c.powerShare('landed'),
  },
  {
    id: 'accumulation-labour',
    poles: ['capital', 'labour'],
    channel: 'legislative',
    input: (c) => 0.35 * (c.urban / 100) + 0.25 * (c.dev / 100) + 0.4 * (1 - c.fulfil('labour')),
  },
  {
    id: 'coercion-freedom',
    poles: ['planters', 'coerced'],
    channel: 'legislative',
    input: (c) => 0.6 * (c.coerced / 100) + 0.4 * (1 - c.legal('coerced')),
  },
  {
    id: 'extraction-autonomy',
    poles: ['officials', 'peasantry'],
    channel: 'colonial',
    input: (c) => 0.35 * c.extraction + 0.35 * (1 - c.dev / 100) + 0.3 * (1 - c.literacy / 100),
  },
  {
    id: 'fiscal-consent',
    poles: ['officials', '@state'],
    channel: 'fiscal',
    input: (c) => 0.5 * (c.debtRatio / 3) + 0.3 * (1 - c.legitimacy / 100) + 0.2 * (1 - c.fulfil('capital')),
  },
  {
    id: 'enclosure-mobility',
    poles: ['landed', 'pastoralists'],
    channel: 'coercive',
    input: (c) =>
      0.5 * Math.min(1, c.pastoral / 25) + 0.3 * (1 - c.fulfil('pastoralists')) + 0.2 * (1 - c.dev / 100),
  },
  {
    id: 'rights-dependence',
    poles: ['@labour_or_peasantry', '@legalOrder'],
    channel: 'legislative',
    input: (c) => 0.5 * (1 - c.legalAvg) + 0.3 * (c.literacy / 100) + 0.2 * (1 - c.fulfil('artisans')),
  },
  {
    id: 'world-subordination',
    poles: ['capital', '@world'],
    channel: 'market',
    input: (c) =>
      0.5 * Math.max(0, (60 - c.dev) / 60) + 0.3 * (1 - c.fulfil('capital')) + 0.2 * (1 - c.capacity / 100),
  },
  {
    id: 'church-state',
    poles: ['clergy', 'officials'],
    channel: 'ecclesiastical',
    input: (c) => 0.5 * c.powerShare('clergy') + 0.3 * (1 - c.capacity / 100) + 0.2 * (1 - c.literacy / 100),
  },
  {
    id: 'centre-periphery',
    poles: ['officials', 'landed'],
    channel: 'fiscal',
    input: (c) => 0.6 * Math.min(1, c.pop / 100) + 0.4 * (1 - c.capacity / 100),
  },
  {
    // §2.6: created only by the ideas step; the input is the derived, non-persisted field.
    id: 'national-question',
    poles: ['@nation', '@state'],
    channel: 'national',
    input: (c) => c.nationalQuestionInput / 100,
  },
];

// §5 signed contradiction effects per instrument, exported for part B.
export const CONTRADICTION_EFFECTS = {
  tax_raise: { 'fiscal-consent': 5, 'rights-dependence': 2 },
  tax_cut: { 'fiscal-consent': -4, 'world-subordination': -2 },
  spend_relief: { 'surplus-tenure': -3, 'fiscal-consent': -3, 'enclosure-mobility': -4 },
  borrow: { 'fiscal-consent': 2 },
  army_expand: { 'fiscal-consent': 3 },
  land_reform: {
    'surplus-tenure': -10,
    'rights-dependence': -3,
    'extraction-autonomy': -3,
    'enclosure-mobility': -4,
  },
  labour_rights: { 'accumulation-labour': -8, 'rights-dependence': -4 },
  representation_expand: { 'rights-dependence': -6, 'national-question': -4 },
  abolition_act: { 'coercion-freedom': -25 },
  offices: { 'fiscal-consent': 2, 'centre-periphery': -4 },
  church_subvention: { 'church-state': -6 },
  build_canals: { 'world-subordination': -2, 'extraction-autonomy': -3, 'centre-periphery': -3 },
};

export const CONTRADICTION_REDUCERS = (() => {
  const reducers = {};
  for (const id of CONTRADICTION_IDS) reducers[id] = [];
  for (const instrument of Object.keys(CONTRADICTION_EFFECTS).sort()) {
    for (const [id, delta] of Object.entries(CONTRADICTION_EFFECTS[instrument])) {
      if (delta < 0) reducers[id].push({ instrument, delta });
    }
  }
  return reducers;
})();

export function contradictionGate(id, nation) {
  if (id === 'extraction-autonomy') return EXTRACTION_KINDS.includes(nation.kind);
  if (id === 'fiscal-consent') return Boolean(nation.fiscal);
  if (id === 'centre-periphery') return nation.pop >= 5;
  if (id === 'national-question') return nation.nationalQuestion === true;
  return true;
}

export function polePresent(pole, rosterIds) {
  if (pole === '@labour_or_peasantry') return rosterIds.includes('labour') || rosterIds.includes('peasantry');
  if (pole.startsWith('@')) return true;
  return rosterIds.includes(pole);
}

export function contradictionContext(nation) {
  const interests = nation.interests;
  const shares = powerShares(interests);
  const regime = nation.regime;
  const legalAvg = legalAverage(interests, regime);
  const extraction = clamp(nation.revenue / (0.08 * Math.max(nation.output, 1e-9)), 0, 2) / 2;
  return {
    pop: nation.pop,
    dev: nation.dev,
    urban: nation.urban,
    literacy: nation.literacy,
    capacity: nation.capacity,
    legitimacy: nation.legitimacy,
    unrest: nation.unrest,
    coercion: nation.coercion,
    coerced: nation.classes.coerced,
    pastoral: nation.classes.pastoral,
    debtRatio: debtRatioOf(nation),
    extraction,
    legalAvg,
    fulfil: (id) => (Object.hasOwn(interests, id) ? interests[id].demandFulfil : 0),
    legal: (id) =>
      Object.hasOwn(interests, id) && interests[id].legal !== undefined
        ? interests[id].legal
        : legalOf(regime, id),
    powerShare: (id) => shares[id] ?? 0,
    nationalQuestionInput: nation.nationalQuestionInput ?? 0,
  };
}

export function contradictionTarget(id, nation) {
  const entry = CONTRADICTIONS.find((item) => item.id === id);
  if (!entry) return 0;
  return round6(100 * clamp(entry.input(contradictionContext(nation)), 0, 1));
}

export function eligibleContradictions(nation) {
  const rosterIds = Object.keys(nation.interests).sort();
  return CONTRADICTIONS.filter(
    (entry) =>
      entry.id !== 'national-question' &&
      contradictionGate(entry.id, nation) &&
      entry.poles.every((pole) => polePresent(pole, rosterIds)),
  ).map((entry) => entry.id);
}

export function deriveTier(intensity) {
  if (intensity < 45) return 'latent';
  if (intensity < 70) return 'trenchant';
  return 'antagonistic';
}

export function contradictionScore(entry) {
  return entry.intensity * (0.5 + entry.organisation / 200);
}

export function rankContradictions(contradictions) {
  const ranked = {};
  let principal = null;
  let best = -Infinity;
  for (const id of CONTRADICTION_IDS) {
    if (!Object.hasOwn(contradictions, id)) continue;
    const score = contradictionScore(contradictions[id]);
    if (score > best) {
      best = score;
      principal = id;
    }
  }
  for (const id of Object.keys(contradictions).sort()) {
    ranked[id] = id === principal ? 'principal' : 'secondary';
  }
  return ranked;
}

export function principalContradiction(contradictions) {
  const ranked = rankContradictions(contradictions);
  return Object.keys(ranked).find((id) => ranked[id] === 'principal') ?? null;
}

export function initialContradictions(nation) {
  const contradictions = {};
  for (const id of eligibleContradictions(nation)) {
    const target = contradictionTarget(id, nation);
    contradictions[id] = {
      intensity: target,
      organisation: round6(clamp(target * 0.5, 0, 100)),
    };
  }
  return sortKeys(contradictions);
}

export function driftContradictions(nation) {
  for (const id of Object.keys(nation.contradictions).sort()) {
    const entry = nation.contradictions[id];
    const target = contradictionTarget(id, nation);
    entry.intensity = round6(clamp(entry.intensity + (target - entry.intensity) / 24, 0, 100));
    entry.organisation = round6(
      clamp(entry.organisation + ((entry.intensity / 100) * (1 - entry.organisation / 100)) / 2, 0, 100),
    );
  }
}

export function applyAbolition(nation) {
  const freed = nation.classes.coerced;
  nation.classes.coerced = 0;
  nation.classes.peasants = round6(nation.classes.peasants + freed);
  delete nation.interests.planters;
  delete nation.interests.coerced;
  delete nation.contradictions['coercion-freedom'];
  refreshPowers(nation);
  nation.rulingBloc = rulingBlocFor(nation.interests, nation.regime);
  nation.captivesAbolished = true; // §7.2 one-off flag
  return nation;
}
