import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WORLD } from '../../src/world-data.js';

const fixturePath = new URL('./fixtures/anchor-profiles.json', import.meta.url);

export const ANCHORS = [
  'United Kingdom',
  'France',
  'Russian Empire',
  'Ottoman Empire',
  'Qajar Persia',
  'Bengal Presidency (East India Company)',
  'Qing Empire',
  'Tokugawa Japan',
  'United States',
  'Haiti',
  'Brazil',
  'Sokoto Caliphate (nascent)',
  'Ashanti Empire',
  'Ethiopian Empire',
  'Kingdom of Hawaiʻi',
];

export const PRIOR_ONLY_ANCHORS = ['Sokoto Caliphate (nascent)', 'Ashanti Empire', 'Kingdom of Hawaiʻi'];
export const CURATED_ANCHORS = ANCHORS.filter((name) => !PRIOR_ONLY_ANCHORS.includes(name));

export const entries = new Map([...WORLD.countries, ...WORLD.nations].map((entry) => [entry.name, entry]));

export function entryOf(name) {
  return entries.get(name);
}

export function fixture() {
  return JSON.parse(readFileSync(fileURLToPath(fixturePath), 'utf8'));
}

export function fiscalIds(world) {
  return Object.keys(world.nations).filter((id) => world.nations[id].fiscal);
}

export function revenuePerHead(nation) {
  return nation.revenue / nation.pop;
}

const V3_FIELDS = [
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

export function toV3(world) {
  const out = {
    version: 3,
    engine: 1,
    clock: { ...world.clock },
    nations: {},
    meta: {
      profileHash: world.meta.profileHash,
      provenanceCounts: { ...world.meta.provenanceCounts },
    },
  };
  if (world.meta.legacyUi) out.meta.legacyUi = structuredClone(world.meta.legacyUi);
  for (const id of Object.keys(world.nations).sort()) {
    const nation = world.nations[id];
    const copy = {
      id,
      kind: nation.kind,
      region: nation.region,
      archetype: nation.archetype,
      fiscal: nation.fiscal,
      provenance: nation.provenance,
      confidence: nation.confidence,
      alive: nation.alive,
      classes: { ...nation.classes },
    };
    for (const field of V3_FIELDS) copy[field] = nation[field];
    out.nations[id] = copy;
  }
  return out;
}
