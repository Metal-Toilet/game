import { clamp, round6 } from './util.js';

export const REGIMES = [
  'absolutist',
  'constitutional',
  'colonial',
  'plantation',
  'theocratic',
  'communal',
  'none',
];

export const THEOCRATIC_NAMES = [
  'Qajar Persia',
  'Sokoto Caliphate (nascent)',
  'Tibet',
  'Kingdom of Sikkim',
  'Bhutan',
  'Nepal',
];

export const IDEOLOGY_BY_REGIME = {
  absolutist: 'absolutism',
  constitutional: 'constitutionalism',
  colonial: 'mercantilism',
  plantation: 'mercantilism',
  theocratic: 'theocratic',
  communal: 'customary',
  none: 'customary',
};

export const REGIME_BONUS = {
  absolutist: 10,
  constitutional: -5,
  colonial: 5,
  plantation: 8,
  theocratic: 5,
  communal: -10,
  none: 0,
};

export const INSTRUMENT_FAMILIES = ['fiscal', 'coercive', 'legislative', 'patronage', 'infrastructure'];

export const IDEOLOGY_BIAS = {
  absolutism: { fiscal: 1.0, coercive: 1.15, legislative: 0.9, patronage: 1.05, infrastructure: 1.0 },
  constitutionalism: {
    fiscal: 1.05,
    coercive: 0.9,
    legislative: 1.15,
    patronage: 1.0,
    infrastructure: 1.05,
  },
  mercantilism: { fiscal: 1.1, coercive: 1.0, legislative: 0.95, patronage: 1.0, infrastructure: 1.05 },
  theocratic: { fiscal: 1.0, coercive: 1.0, legislative: 0.9, patronage: 1.15, infrastructure: 0.95 },
  customary: { fiscal: 0.95, coercive: 1.05, legislative: 1.0, patronage: 1.0, infrastructure: 0.9 },
};

export const NEUTRAL_BIAS = {
  fiscal: 1.0,
  coercive: 1.0,
  legislative: 1.0,
  patronage: 1.0,
  infrastructure: 1.0,
};

const COLONIAL_KINDS = ['colony', 'company', 'client', 'vassal', 'tributary', 'partitioned'];

export function regimeFor(nation) {
  const kind = nation.kind;
  const name = nation.name ?? nation.id;
  if (kind === 'unexplored') return 'none';
  if (THEOCRATIC_NAMES.includes(name)) return 'theocratic';
  if (COLONIAL_KINDS.includes(kind)) return 'colonial';
  if (kind === 'contested') return 'communal';
  if (kind === 'de-facto' || kind === 'customary') return 'communal';
  if (nation.archetype === 'plantation') return 'plantation';
  if (nation.dev >= 55 && (nation.archetype === 'industrial' || nation.archetype === 'mercantile')) {
    return 'constitutional';
  }
  return 'absolutist';
}

export function ideologyFor(regime) {
  return IDEOLOGY_BY_REGIME[regime] ?? 'customary';
}

export function coercionFor(nation) {
  const regime = nation.regime ?? regimeFor(nation);
  return round6(
    clamp(0.55 * nation.capacity + 0.15 * nation.legitimacy + (REGIME_BONUS[regime] ?? 0), 0, 100),
  );
}

export function ideologyBiasFor(regime) {
  const ideology = ideologyFor(regime);
  return IDEOLOGY_BIAS[ideology] ?? NEUTRAL_BIAS;
}
