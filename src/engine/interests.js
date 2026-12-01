import { clamp, round6 } from './util.js';

export const INTERESTS = [
  'landed',
  'planters',
  'peasantry',
  'artisans',
  'labour',
  'capital',
  'officials',
  'clergy',
  'military',
  'pastoralists',
  'coerced',
];

export const CLASS_ANCHOR = {
  landed: 'landowners',
  peasantry: 'peasants',
  artisans: 'artisans',
  labour: 'workers',
  capital: 'merchants',
  officials: 'bureaucrats',
  pastoralists: 'pastoral',
  coerced: 'coerced',
};

export const PROPERTY = {
  landed: 1.0,
  planters: 0.9,
  peasantry: 0.05,
  artisans: 0.15,
  labour: 0.02,
  capital: 0.7,
  officials: 0.05,
  clergy: 0.35,
  military: 0.1,
  pastoralists: 0.1,
  coerced: 0.0,
};

export const POSITIONAL_COERCION = {
  landed: 0.25,
  planters: 0.4,
  peasantry: 0.0,
  artisans: 0.0,
  labour: 0.0,
  capital: 0.0,
  officials: 0.3,
  clergy: 0.0,
  military: 1.0,
  pastoralists: 0.0,
  coerced: 0.0,
};

export const ACCESS = {
  absolutist: {
    landed: 0.8,
    planters: 0.6,
    peasantry: 0.0,
    artisans: 0.15,
    labour: 0.02,
    capital: 0.4,
    officials: 0.9,
    clergy: 0.6,
    military: 0.7,
    pastoralists: 0.05,
    coerced: 0.0,
  },
  constitutional: {
    landed: 0.9,
    planters: 0.6,
    peasantry: 0.05,
    artisans: 0.25,
    labour: 0.15,
    capital: 0.6,
    officials: 0.5,
    clergy: 0.5,
    military: 0.6,
    pastoralists: 0.05,
    coerced: 0.0,
  },
  colonial: {
    landed: 0.5,
    planters: 0.5,
    peasantry: 0.05,
    artisans: 0.1,
    labour: 0.02,
    capital: 0.5,
    officials: 1.0,
    clergy: 0.5,
    military: 0.8,
    pastoralists: 0.05,
    coerced: 0.0,
  },
  plantation: {
    landed: 0.7,
    planters: 0.8,
    peasantry: 0.05,
    artisans: 0.1,
    labour: 0.02,
    capital: 0.45,
    officials: 0.8,
    clergy: 0.5,
    military: 0.7,
    pastoralists: 0.05,
    coerced: 0.0,
  },
  theocratic: {
    landed: 0.7,
    planters: 0.5,
    peasantry: 0.05,
    artisans: 0.2,
    labour: 0.02,
    capital: 0.3,
    officials: 0.8,
    clergy: 0.9,
    military: 0.6,
    pastoralists: 0.05,
    coerced: 0.0,
  },
  communal: {
    landed: 0.6,
    planters: 0.4,
    peasantry: 0.1,
    artisans: 0.15,
    labour: 0.05,
    capital: 0.3,
    officials: 0.5,
    clergy: 0.5,
    military: 0.5,
    pastoralists: 0.1,
    coerced: 0.0,
  },
};

export const LEGAL = {
  absolutist: {
    landed: 1.0,
    planters: 0.9,
    peasantry: 0.1,
    artisans: 0.5,
    labour: 0.15,
    capital: 0.8,
    officials: 0.7,
    clergy: 0.8,
    military: 0.6,
    pastoralists: 0.3,
    coerced: 0.0,
  },
  constitutional: {
    landed: 1.0,
    planters: 0.9,
    peasantry: 0.2,
    artisans: 0.7,
    labour: 0.35,
    capital: 0.9,
    officials: 0.8,
    clergy: 0.8,
    military: 0.6,
    pastoralists: 0.3,
    coerced: 0.0,
  },
  colonial: {
    landed: 0.8,
    planters: 0.9,
    peasantry: 0.1,
    artisans: 0.4,
    labour: 0.1,
    capital: 0.7,
    officials: 0.9,
    clergy: 0.6,
    military: 0.6,
    pastoralists: 0.2,
    coerced: 0.0,
  },
  plantation: {
    landed: 0.8,
    planters: 0.9,
    peasantry: 0.1,
    artisans: 0.3,
    labour: 0.1,
    capital: 0.7,
    officials: 0.8,
    clergy: 0.6,
    military: 0.6,
    pastoralists: 0.2,
    coerced: 0.0,
  },
  theocratic: {
    landed: 0.9,
    planters: 0.8,
    peasantry: 0.15,
    artisans: 0.5,
    labour: 0.15,
    capital: 0.6,
    officials: 0.8,
    clergy: 1.0,
    military: 0.6,
    pastoralists: 0.3,
    coerced: 0.0,
  },
  communal: {
    landed: 0.8,
    planters: 0.7,
    peasantry: 0.4,
    artisans: 0.5,
    labour: 0.2,
    capital: 0.6,
    officials: 0.6,
    clergy: 0.7,
    military: 0.5,
    pastoralists: 0.4,
    coerced: 0.1,
  },
};

export const ORG_MULT = {
  absolutist: 0.7,
  constitutional: 1.0,
  colonial: 0.5,
  plantation: 0.4,
  theocratic: 0.6,
  communal: 0.55,
  none: 1,
};

export const ORG_MOD = {
  landed: 10,
  planters: 10,
  peasantry: -5,
  artisans: 5,
  labour: 5,
  capital: 10,
  officials: 20,
  clergy: 15,
  military: 15,
  pastoralists: -5,
  coerced: -10,
};

export const DEMAND_TOKENS = [
  'property_security',
  'low_land_tax',
  'labour_retention',
  'land_access',
  'low_rent',
  'tariff_protection',
  'market_access',
  'wages',
  'combination_rights',
  'legal_security',
  'infrastructure',
  'offices',
  'salaries',
  'establishment',
  'moral_regulation',
  'budget_share',
  'command_autonomy',
  'grazing_access',
  'mobility',
  'abolition',
  'compensation',
];

export const DEMAND_PRIMARY = {
  landed: 'property_security',
  planters: 'labour_retention',
  peasantry: 'land_access',
  artisans: 'tariff_protection',
  labour: 'wages',
  capital: 'legal_security',
  officials: 'offices',
  clergy: 'establishment',
  military: 'budget_share',
  pastoralists: 'grazing_access',
  coerced: 'abolition',
};

export const DEMAND_SECONDARY = {
  landed: 'low_land_tax',
  planters: 'market_access',
  peasantry: 'low_rent',
  artisans: 'legal_security',
  labour: 'combination_rights',
  capital: 'infrastructure',
  officials: 'salaries',
  clergy: 'moral_regulation',
  military: 'command_autonomy',
  pastoralists: 'mobility',
  coerced: 'compensation',
};

const NOTIONAL_SHARE = { clergy: 1.5, military: 1.5 };

export function shareOf(id, nation) {
  if (id === 'planters') return Math.min(nation.classes.landowners, 2);
  if (Object.hasOwn(NOTIONAL_SHARE, id)) return NOTIONAL_SHARE[id];
  return nation.classes[CLASS_ANCHOR[id]] ?? 0;
}

export function exists(id, nation) {
  const classes = nation.classes;
  const absolute = (share) => (nation.pop * share) / 100;
  switch (id) {
    case 'landed':
      return classes.landowners >= 1.5 && absolute(classes.landowners) >= 0.005;
    case 'planters':
      return nation.archetype === 'plantation' || classes.coerced >= 8;
    case 'peasantry':
      return absolute(classes.peasants) >= 0.05;
    case 'artisans':
      return absolute(classes.artisans) >= 0.02;
    case 'labour':
      return absolute(classes.workers) >= 0.15 && nation.urban >= 8;
    case 'capital':
      return absolute(classes.merchants) >= 0.01 && nation.urban >= 6;
    case 'officials':
      return nation.capacity >= 20 || absolute(classes.bureaucrats) >= 0.05;
    case 'clergy':
      return nation.legitimacy >= 35;
    case 'military':
      return nation.capacity >= 20;
    case 'pastoralists':
      return classes.pastoral >= 8 || (classes.pastoral >= 6 && absolute(classes.pastoral) >= 0.5);
    case 'coerced':
      return classes.coerced >= 5;
    default:
      return false;
  }
}

export function rosterFor(nation) {
  if (nation.kind === 'unexplored' || !(nation.pop > 0)) return [];
  return INTERESTS.filter((id) => exists(id, nation));
}

export function accessOf(regime, id) {
  return ACCESS[regime]?.[id] ?? 0;
}

export function legalOf(regime, id) {
  return LEGAL[regime]?.[id] ?? 0;
}

// §3.4 position, with the legal component from the stored interest record (§8).
export function positionBase(id, regime) {
  return 0.1 + 0.9 * PROPERTY[id] + 0.9 * accessOf(regime, id) + 0.7 * POSITIONAL_COERCION[id];
}

export function positionOf(id, regime, legal) {
  const value = legal === undefined ? legalOf(regime, id) : legal;
  return positionBase(id, regime) + 0.5 * value;
}

export function organisationFor(id, nation, regime) {
  const mult = ORG_MULT[regime] ?? 1;
  const base = 0.15 * nation.dev + 0.15 * nation.literacy + 0.1 * nation.urban + ORG_MOD[id];
  return round6(clamp(mult * base, 0, 100));
}

export function powerFor(nation, id, organisation, legal) {
  const share = shareOf(id, nation);
  const stored = legal === undefined ? nation.interests?.[id]?.legal : legal;
  const position = positionOf(id, nation.regime, stored);
  return round6(
    Math.pow(nation.pop, 0.4) * Math.pow(share / 100, 0.85) * position * (0.3 + (0.7 * organisation) / 100),
  );
}

export function voteFor(entry, id, regime) {
  const access = entry.access ?? accessOf(regime, id);
  return entry.power * (0.25 + 0.75 * access);
}

export function annualRevenueOf(nation) {
  return Math.max(nation.revenue * 12, nation.output * 0.08 * (nation.capacity / 100), 1e-9);
}

export function debtRatioOf(nation) {
  return nation.debt / annualRevenueOf(nation);
}

export function demandTargetFor(id, nation, delta = 0) {
  const classes = nation.classes;
  let base;
  switch (id) {
    case 'landed':
      base = 1 - clamp(nation.revenue / (0.08 * nation.output), 0, 2) / 2;
      break;
    case 'planters':
      base = clamp(classes.coerced / 20, 0, 1);
      break;
    case 'peasantry':
      base = 1 - nation.unrest / 100;
      break;
    case 'artisans':
      base = 1 - clamp((nation.dev - 50) / 100, 0, 1);
      break;
    case 'labour':
      base = clamp(1 - nation.unrest / 100 + 0.2 * (1 - nation.dev / 100), 0, 1);
      break;
    case 'capital':
      base = clamp((nation.capacity / 100) * (1 - debtRatioOf(nation) / 3), 0, 1);
      break;
    case 'officials':
      base = nation.capacity / 100;
      break;
    case 'clergy':
      base = nation.legitimacy / 100;
      break;
    case 'military':
      base = nation.coercion / 100;
      break;
    case 'pastoralists':
      base = 1 - clamp(nation.urban / 50, 0, 1);
      break;
    case 'coerced':
      base = 1 - clamp(classes.coerced / 20, 0, 1);
      break;
    default:
      base = 0;
  }
  return clamp(base + delta, 0, 1);
}

export function loyaltyTarget(demandFulfil, legitimacy) {
  return clamp(20 + 60 * demandFulfil + 0.2 * (legitimacy - 50), 0, 100);
}

export function stanceOf(loyalty) {
  if (loyalty >= 60) return 'loyal';
  if (loyalty >= 45) return 'acquiescent';
  if (loyalty >= 30) return 'petitioning';
  if (loyalty >= 15) return 'obstructive';
  return 'hostile';
}

export function initialInterests(nation) {
  const roster = rosterFor(nation);
  const interests = {};
  for (const id of roster) {
    const organisation = organisationFor(id, nation, nation.regime);
    const demandFulfil = round6(demandTargetFor(id, nation));
    const access = round6(clamp(accessOf(nation.regime, id), 0, 1));
    const legal = round6(clamp(legalOf(nation.regime, id), 0, 1));
    interests[id] = {
      power: powerFor(nation, id, organisation, legal),
      access,
      legal,
      organisation,
      loyalty: round6(loyaltyTarget(demandFulfil, nation.legitimacy)),
      demandFulfil,
    };
  }
  return sortKeys(interests);
}

export function sortKeys(object) {
  const out = {};
  for (const key of Object.keys(object).sort()) out[key] = object[key];
  return out;
}

export function powerShares(interests) {
  const total = Object.keys(interests).reduce((sum, id) => sum + interests[id].power, 0);
  const shares = {};
  for (const id of Object.keys(interests).sort()) {
    shares[id] = total > 0 ? interests[id].power / total : 0;
  }
  return shares;
}

export function legalAverage(interests, regime) {
  const ids = Object.keys(interests).sort();
  if (ids.length === 0) return 0;
  let sum = 0;
  for (const id of ids) {
    const legal = interests[id].legal;
    sum += legal === undefined ? legalOf(regime, id) : legal;
  }
  return sum / ids.length;
}

export function rulingBlocFor(interests, regime) {
  return INTERESTS.filter((id) => Object.hasOwn(interests, id))
    .map((id) => ({ id, vote: voteFor(interests[id], id, regime) }))
    .sort((a, b) => b.vote - a.vote || INTERESTS.indexOf(a.id) - INTERESTS.indexOf(b.id))
    .slice(0, 3)
    .map((entry) => entry.id);
}

export function driftInterests(nation, deltaFor = null) {
  for (const id of Object.keys(nation.interests).sort()) {
    const entry = nation.interests[id];
    const delta = deltaFor === null ? 0 : deltaFor(id);
    const target = demandTargetFor(id, nation, delta);
    entry.demandFulfil = round6(clamp(entry.demandFulfil + (target - entry.demandFulfil) / 24, 0, 1));
    const targetLoyalty = loyaltyTarget(entry.demandFulfil, nation.legitimacy);
    entry.loyalty = round6(clamp(entry.loyalty + (targetLoyalty - entry.loyalty) / 18, 0, 100));
  }
}

export function refreshPowers(nation) {
  for (const id of Object.keys(nation.interests).sort()) {
    const entry = nation.interests[id];
    entry.power = powerFor(nation, id, entry.organisation, entry.legal);
  }
}
