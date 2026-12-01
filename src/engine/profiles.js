import { clamp, hashString } from './util.js';

const BASE_PROFILES = {
  'United Kingdom': {
    pop: 16.3,
    dev: 76,
    urban: 26,
    literacy: 55,
    gdp: 2.8,
    capacity: 72,
    legitimacy: 64,
    archetype: 'industrial',
  },
  France: {
    pop: 29.1,
    dev: 65,
    urban: 19,
    literacy: 48,
    gdp: 3.0,
    capacity: 67,
    legitimacy: 58,
    archetype: 'industrial',
  },
  Spain: {
    pop: 11.5,
    dev: 43,
    urban: 15,
    literacy: 34,
    gdp: 1.1,
    capacity: 49,
    legitimacy: 46,
    archetype: 'agrarian',
  },
  Portugal: {
    pop: 3.2,
    dev: 38,
    urban: 13,
    literacy: 28,
    gdp: 0.35,
    capacity: 44,
    legitimacy: 43,
    archetype: 'agrarian',
  },
  'Russian Empire': {
    pop: 42.0,
    dev: 33,
    urban: 8,
    literacy: 18,
    gdp: 1.4,
    capacity: 47,
    legitimacy: 45,
    archetype: 'agrarian',
  },
  'Qing Empire': {
    pop: 300,
    dev: 32,
    urban: 9,
    literacy: 22,
    gdp: 8.5,
    capacity: 55,
    legitimacy: 51,
    archetype: 'agrarian',
  },
  'Ottoman Empire': {
    pop: 25.0,
    dev: 34,
    urban: 18,
    literacy: 16,
    gdp: 1.3,
    capacity: 49,
    legitimacy: 42,
    archetype: 'agrarian',
  },
  'Habsburg Monarchy': {
    pop: 12.0,
    dev: 54,
    urban: 13,
    literacy: 41,
    gdp: 1.2,
    capacity: 61,
    legitimacy: 52,
    archetype: 'industrial',
  },
  Prussia: {
    pop: 8.7,
    dev: 52,
    urban: 14,
    literacy: 42,
    gdp: 0.9,
    capacity: 57,
    legitimacy: 50,
    archetype: 'industrial',
  },
  'United States': {
    pop: 5.3,
    dev: 52,
    urban: 7,
    literacy: 62,
    gdp: 0.9,
    capacity: 55,
    legitimacy: 67,
    archetype: 'plantation',
  },
  Haiti: {
    pop: 0.5,
    dev: 24,
    urban: 12,
    literacy: 8,
    gdp: 0.09,
    capacity: 26,
    legitimacy: 41,
    archetype: 'plantation',
  },
  Brazil: {
    pop: 4.5,
    dev: 31,
    urban: 12,
    literacy: 15,
    gdp: 0.4,
    capacity: 34,
    legitimacy: 46,
    archetype: 'plantation',
  },
  'Maratha Empire': {
    pop: 60,
    dev: 25,
    urban: 10,
    literacy: 12,
    gdp: 0.9,
    capacity: 33,
    legitimacy: 35,
    archetype: 'agrarian',
  },
  'Mughal Empire': {
    pop: 20,
    dev: 22,
    urban: 12,
    literacy: 10,
    gdp: 0.35,
    capacity: 26,
    legitimacy: 30,
    archetype: 'agrarian',
  },
  'Sikh Empire': {
    pop: 12,
    dev: 28,
    urban: 10,
    literacy: 14,
    gdp: 0.3,
    capacity: 31,
    legitimacy: 40,
    archetype: 'agrarian',
  },
  'Bengal Presidency (East India Company)': {
    pop: 90,
    dev: 22,
    urban: 11,
    literacy: 13,
    gdp: 4.4,
    capacity: 40,
    legitimacy: 38,
    archetype: 'agrarian',
  },
  'Tokugawa Japan': {
    pop: 30.0,
    dev: 41,
    urban: 16,
    literacy: 31,
    gdp: 2.0,
    capacity: 52,
    legitimacy: 61,
    archetype: 'agrarian',
  },
  Siam: {
    pop: 4.0,
    dev: 30,
    urban: 9,
    literacy: 12,
    gdp: 0.3,
    capacity: 36,
    legitimacy: 44,
    archetype: 'agrarian',
  },
  'Konbaung Burma': {
    pop: 3.5,
    dev: 26,
    urban: 8,
    literacy: 10,
    gdp: 0.22,
    capacity: 31,
    legitimacy: 40,
    archetype: 'agrarian',
  },
  'Qajar Persia': {
    pop: 6.0,
    dev: 30,
    urban: 14,
    literacy: 12,
    gdp: 0.45,
    capacity: 32,
    legitimacy: 38,
    archetype: 'pastoral',
  },
  'Durrani Afghanistan': {
    pop: 4.5,
    dev: 22,
    urban: 8,
    literacy: 8,
    gdp: 0.18,
    capacity: 25,
    legitimacy: 33,
    archetype: 'pastoral',
  },
  'Ottoman Egypt': {
    pop: 4.0,
    dev: 31,
    urban: 16,
    literacy: 10,
    gdp: 0.35,
    capacity: 42,
    legitimacy: 40,
    archetype: 'agrarian',
  },
  'Ethiopian Empire': {
    pop: 3.0,
    dev: 24,
    urban: 7,
    literacy: 8,
    gdp: 0.15,
    capacity: 29,
    legitimacy: 42,
    archetype: 'agrarian',
  },
  'Omani Empire': {
    pop: 1.2,
    dev: 34,
    urban: 15,
    literacy: 10,
    gdp: 0.18,
    capacity: 38,
    legitimacy: 45,
    archetype: 'mercantile',
  },
};

const DEPENDENT_KINDS = ['colony', 'company', 'client', 'vassal', 'tributary', 'partitioned', 'contested'];
const COLONY_KINDS = ['colony', 'company'];
const DEV_BANDS = {
  europe: { sovereign: [46, 62], dependent: [45, 60], default: [46, 62] },
  mena: { default: [25, 38] },
  africa: { sovereign: [12, 28], default: [12, 28] },
  'south-asia': { default: [18, 32] },
  'east-asia': { default: [28, 45] },
  'southeast-asia': { default: [15, 28] },
  'central-asia': { default: [10, 22] },
  'north-america': {
    sovereign: [8, 30],
    colony: [8, 30],
    company: [8, 30],
    default: [8, 30],
  },
  'latin-america': { colony: [20, 32], default: [20, 32] },
  oceania: { colony: [8, 18], default: [8, 18] },
  arctic: { company: [8, 15], default: [8, 15] },
  antarctica: { default: [0, 8] },
};
const NATION_DEV_BANDS = { africa: [10, 25], 'north-america': [8, 18], default: [5, 15] };
const LITERACY_BANDS = {
  europe: [25, 55],
  mena: [8, 20],
  africa: [4, 15],
  'south-asia': [5, 25],
  'east-asia': [5, 25],
  'southeast-asia': [5, 25],
  'central-asia': [5, 25],
  default: [5, 20],
};
const CAPACITY_BANDS = {
  europe: [45, 65],
  mena: [28, 40],
  africa: [20, 38],
  'south-asia': [25, 48],
  'east-asia': [25, 48],
  'southeast-asia': [25, 48],
  'central-asia': [25, 48],
  default: [15, 30],
};
const LEGITIMACY_BANDS = {
  europe: [40, 60],
  mena: [30, 45],
  africa: [30, 55],
  'south-asia': [35, 55],
  'east-asia': [35, 55],
  'southeast-asia': [35, 55],
  'central-asia': [35, 55],
  default: [25, 45],
};
const CARIBBEAN_NAMES = [
  'Jamaica',
  'Bahama',
  'Trinidad',
  'Martinique',
  'Guadeloupe',
  'Santo Domingo',
  'Haiti',
  'Cuba',
  'Puerto Rico',
  'Barbados',
  'Grenada',
  'Antigua',
  'Dominica',
  'Saint Lucia',
  'St Lucia',
  'Saint Vincent',
  'Bermuda',
];
const PLAINS_NATIONS = [
  'Comanchería',
  'Kiowa',
  'Lakota',
  'Cheyenne',
  'Arapaho',
  'Blackfoot',
  'Plains Cree',
  'Assiniboine',
  'Crow',
  'Pawnee',
  'Mandan',
  'Osage',
];
const SAHEL_NATIONS = [
  'Tuareg',
  'Toubou',
  'Sahrawi',
  'Taqali',
  'Nubian Arab',
  'Fulani',
  'Hausa',
  'Kanuri',
  'Songhai',
  'Zarma',
  'Mossi',
  'Bambara',
];

const POPULATION_CORRECTIONS = {
  'Kingdom of Hawaiʻi': 0.15,
  Jamaica: 0.35,
  'Bahama Islands': 0.03,
  'Trinidad and Tobago': 0.03,
  Martinique: 0.2,
  Guadeloupe: 0.2,
  'Santo Domingo': 0.15,
  Suriname: 0.05,
  'French Guiana': 0.02,
};

const COERCED_OVERRIDES = {
  'United States': 16,
  Haiti: 5,
  Brazil: 28,
  Jamaica: 60,
  'Bahama Islands': 55,
  Martinique: 55,
  Suriname: 60,
  Guadeloupe: 50,
  'Trinidad and Tobago': 45,
  'French Guiana': 40,
  'Santo Domingo': 30,
  'New Granada': 3,
  Peru: 4,
  'New Spain': 2,
  'Río de la Plata': 2,
};

const PLANTATION_COERCED_DEFAULT = 20;

function inBand(range, name, field) {
  const mid = (range[0] + range[1]) / 2;
  const jitter = (hashString(`${name}:${field}`) % 7) - 3;
  return clamp(mid + jitter, range[0], range[1]);
}
function devBand(region, kind) {
  const table = DEV_BANDS[region] || {};
  if (table[kind]) return table[kind];
  if (kind === 'sovereign') return table.sovereign || table.default || [18, 32];
  if (DEPENDENT_KINDS.includes(kind)) return table.dependent || table.default || [18, 32];
  return table.default || [18, 32];
}
function priorArchetype(name, entry, dev) {
  const region = entry ? entry.region : 'europe';
  const kind = entry ? entry.kind : 'customary';
  if (entry && entry.group === 'nations') {
    if (region === 'central-asia') return 'pastoral';
    if (region === 'north-america' && PLAINS_NATIONS.some((n) => name.includes(n))) return 'pastoral';
    if (region === 'africa' && SAHEL_NATIONS.some((n) => name.includes(n))) return 'pastoral';
    return 'agrarian';
  }
  if (region === 'europe') return dev > 52 ? 'industrial' : 'mercantile';
  if (CARIBBEAN_NAMES.some((n) => name.includes(n))) return 'plantation';
  if (region === 'latin-america' && COLONY_KINDS.includes(kind)) return 'plantation';
  if (region === 'north-america' && COLONY_KINDS.includes(kind)) return 'agrarian';
  if (region === 'central-asia') return 'pastoral';
  return 'agrarian';
}
function priorProfile(name, entry) {
  const seed = hashString(name);
  const region = entry ? entry.region : 'europe';
  const kind = entry ? entry.kind : 'customary';
  const nation = Boolean(entry && entry.group === 'nations');
  const devRange = nation ? NATION_DEV_BANDS[region] || NATION_DEV_BANDS.default : devBand(region, kind);
  const literacyRange = nation
    ? [2, 12]
    : COLONY_KINDS.includes(kind)
      ? [5, 20]
      : LITERACY_BANDS[region] || LITERACY_BANDS.default;
  const capacityRange = nation
    ? [12, 30]
    : COLONY_KINDS.includes(kind)
      ? [15, 30]
      : CAPACITY_BANDS[region] || CAPACITY_BANDS.default;
  const legitimacyRange = nation
    ? [40, 60]
    : COLONY_KINDS.includes(kind)
      ? [25, 45]
      : LEGITIMACY_BANDS[region] || LEGITIMACY_BANDS.default;
  const dev = inBand(devRange, name, 'dev');
  return {
    pop: 0.5 + (seed % 8500) / 1000,
    dev,
    urban: 5 + (seed % 18),
    literacy: inBand(literacyRange, name, 'literacy'),
    gdp: 0.08 + (seed % 900) / 1000,
    capacity: inBand(capacityRange, name, 'capacity'),
    legitimacy: inBand(legitimacyRange, name, 'legitimacy'),
    archetype: priorArchetype(name, entry, dev),
  };
}

function makeClasses(archetype, shift, coercedOverride) {
  const presets = {
    industrial: {
      landowners: 3,
      peasants: 29,
      artisans: 14,
      workers: 35,
      merchants: 8,
      bureaucrats: 7,
      coerced: 0,
      pastoral: 4,
    },
    agrarian: {
      landowners: 6,
      peasants: 67,
      artisans: 9,
      workers: 7,
      merchants: 4,
      bureaucrats: 3,
      coerced: 0,
      pastoral: 4,
    },
    plantation: {
      landowners: 5,
      peasants: 31,
      artisans: 7,
      workers: 23,
      merchants: 7,
      bureaucrats: 3,
      coerced: 20,
      pastoral: 4,
    },
    mercantile: {
      landowners: 3,
      peasants: 25,
      artisans: 16,
      workers: 28,
      merchants: 15,
      bureaucrats: 8,
      coerced: 1,
      pastoral: 4,
    },
    pastoral: {
      landowners: 8,
      peasants: 34,
      artisans: 7,
      workers: 7,
      merchants: 5,
      bureaucrats: 3,
      coerced: 0,
      pastoral: 36,
    },
  };
  const classes = { ...presets[archetype] };
  classes.peasants -= shift;
  classes.workers += shift * 0.75;
  classes.bureaucrats += shift * 0.15;
  classes.artisans += shift * 0.1;
  if (coercedOverride !== undefined) {
    const delta = coercedOverride - classes.coerced;
    classes.coerced = coercedOverride;
    classes.peasants = Math.max(8, classes.peasants - delta);
  }
  const total = Object.values(classes).reduce((a, b) => a + b, 0);
  for (const key of Object.keys(classes)) classes[key] = Math.max(0, (classes[key] / total) * 100);
  return classes;
}

export function profileAt(name, entry, year) {
  const base = BASE_PROFILES[name] || priorProfile(name, entry);

  const years = year - 1804;
  const progress = years / 200;
  const industrialShift = base.archetype === 'industrial' ? progress * 12 : progress * 5;
  const coercedOverride = Object.hasOwn(COERCED_OVERRIDES, name)
    ? COERCED_OVERRIDES[name]
    : base.archetype === 'plantation'
      ? PLANTATION_COERCED_DEFAULT
      : 0;
  const classes = makeClasses(base.archetype, industrialShift, coercedOverride);
  const pop = Object.hasOwn(POPULATION_CORRECTIONS, name)
    ? POPULATION_CORRECTIONS[name]
    : base.pop * Math.pow(1.0037, years);
  return {
    pop,
    dev: clamp(base.dev + progress * (base.archetype === 'industrial' ? 23 : 14)),
    urban: clamp(base.urban + progress * 33),
    literacy: clamp(base.literacy + progress * 46),
    gdp: base.gdp * Math.pow(1.012, years),
    capacity: clamp(base.capacity + progress * 12),
    legitimacy: clamp(base.legitimacy + Math.sin(years / 9) * 4),
    archetype: base.archetype,
    classes,
  };
}

export {
  BASE_PROFILES,
  DEV_BANDS,
  NATION_DEV_BANDS,
  LITERACY_BANDS,
  CAPACITY_BANDS,
  LEGITIMACY_BANDS,
  DEPENDENT_KINDS,
  COLONY_KINDS,
  CARIBBEAN_NAMES,
  PLAINS_NATIONS,
  SAHEL_NATIONS,
  POPULATION_CORRECTIONS,
  COERCED_OVERRIDES,
  PLANTATION_COERCED_DEFAULT,
  inBand,
  devBand,
  priorArchetype,
  priorProfile,
  makeClasses,
};
