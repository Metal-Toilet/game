import { round6 } from './util.js';
import { COMMODITY_INDEX, commodityOutput } from './trade.js';
import { scarcityOf, tradeContext } from './prices.js';
import { decodePairIndex, pairOrder } from './relations.js';

// Spec 017 §3: eight technologies with condition gates, capped effects and monthly
// diffusion. Every effect accessor is inert at tick 0 (and when no world is supplied),
// so the 1804 seeds are stored without changing any t=0 anchor (§3.4).

export const TECH_IDS = [
  'rail',
  'steamship',
  'telegraph',
  'mass_press',
  'steel',
  'chemicals',
  'electrification',
  'oil_combustion',
];

const TECH_INDEX = Object.fromEntries(TECH_IDS.map((id, index) => [id, index]));

export const TECH_SEED = 0.2;
export const TECH_RATE = 1 / 120;
export const TECH_CONTACT_SCALE = 0.5;
export const TECH_CONTACT_CAP = 2.0;
export const TECH_DEMAND_SCALE = 0.1;

// §3.3 caps, applied after combining the per-technology multipliers.
export const TECH_CAP = {
  output: 1.1,
  trade: 1.05,
  navy: 1.1,
  war: 1.1,
  devGrowth: 1.25,
  capacityGrowth: 1.25,
  literacyGrowth: 1.25,
  popGrowth: 1.05,
  print: 1.2,
};

// §3.1 gates: a conjunction of existing state fields; no year term anywhere.
function metalsOutputOf(nation) {
  return commodityOutput(nation)[COMMODITY_INDEX.metals];
}

const GATES = [
  (nation) => nation.dev >= 70 && nation.capacity >= 60 && metalsOutputOf(nation) >= 2.0, // rail
  (nation) => nation.dev >= 65 && nation.capacity >= 60 && nation.urban >= 15, // steamship
  (nation) => nation.capacity >= 70 && nation.literacy >= 60, // telegraph
  (nation) => nation.literacy >= 50 && nation.capacity >= 50, // mass_press
  (nation) => nation.dev >= 82 && nation.capacity >= 65 && metalsOutputOf(nation) >= 4.0, // steel
  (nation) => nation.dev >= 74 && nation.literacy >= 48 && nation.capacity >= 60, // chemicals
  (nation) => nation.dev >= 85 && nation.capacity >= 70 && nation.urban >= 20, // electrification
  (nation) => nation.dev >= 88 && nation.capacity >= 72 && nation.urban >= 20, // oil_combustion
];

export function techGate(nation, index) {
  const gate = GATES[index];
  return gate ? gate(nation) : false;
}

function levelOf(nation, index) {
  if (!nation || !Array.isArray(nation.tech)) return 0;
  const level = nation.tech[index];
  return level > 0 ? level : 0;
}

// §3.2: 0.2 where the gate holds at that tick, else 0.
export function seedTech(world) {
  for (const id of Object.keys(world.nations)) {
    const nation = world.nations[id];
    nation.tech = TECH_IDS.map((tech, index) => (techGate(nation, index) ? TECH_SEED : 0));
  }
  return world;
}

// §3.4 t=0 inert rule: every factor is exactly 1 before the first tick.
function inert(world) {
  return !world || !world.clock || world.clock.tick === 0;
}

function cap(value, limit) {
  return value > limit ? limit : value;
}

// §3.3 effect combinations (multiplicative, then capped).
function tradeLevel(nation) {
  return cap(
    (1 + 0.05 * levelOf(nation, TECH_INDEX.steamship)) *
      (1 + 0.03 * levelOf(nation, TECH_INDEX.oil_combustion)),
    TECH_CAP.trade,
  );
}

export function techOutputFactor(world, nation) {
  if (inert(world)) return 1;
  const factor =
    (1 + 0.02 * levelOf(nation, TECH_INDEX.rail)) *
    (1 + 0.03 * levelOf(nation, TECH_INDEX.steel)) *
    (1 + 0.02 * levelOf(nation, TECH_INDEX.chemicals)) *
    (1 + 0.02 * levelOf(nation, TECH_INDEX.oil_combustion));
  return round6(cap(factor, TECH_CAP.output));
}

// §3.4: pair-symmetric trade factor, 1 + 0.5·(tradeTech(a) − 1) + 0.5·(tradeTech(b) − 1).
export function techTradeFactor(world, a, b) {
  if (inert(world)) return 1;
  const ta = tradeLevel(world.nations[a]);
  const tb = tradeLevel(world.nations[b]);
  return round6(cap(1 + 0.5 * (ta - 1) + 0.5 * (tb - 1), TECH_CAP.trade));
}

export function techNavyFactor(world, nation) {
  if (inert(world)) return 1;
  const factor =
    (1 + 0.03 * levelOf(nation, TECH_INDEX.steamship)) *
    (1 + 0.05 * levelOf(nation, TECH_INDEX.oil_combustion));
  return round6(cap(factor, TECH_CAP.navy));
}

export function techWarFactor(world, nation) {
  if (inert(world)) return 1;
  return round6(cap(1 + 0.05 * levelOf(nation, TECH_INDEX.steel), TECH_CAP.war));
}

export function techPrintFactor(world, nation) {
  if (inert(world)) return 1;
  return round6(cap(1 + 0.2 * levelOf(nation, TECH_INDEX.mass_press), TECH_CAP.print));
}

// §2.4 route name for the same multiplier.
export function ideaPrintFactor(world, nation) {
  return techPrintFactor(world, nation);
}

// §3.4: material/step growth multipliers for dev, urban, literacy, capacity, pop and output.
export function techGrowthFactors(world, nation) {
  if (inert(world)) {
    return { output: 1, dev: 1, urban: 1, literacy: 1, capacity: 1, pop: 1 };
  }
  const dev =
    (1 + 0.15 * levelOf(nation, TECH_INDEX.rail)) * (1 + 0.1 * levelOf(nation, TECH_INDEX.electrification));
  const capacity =
    (1 + 0.12 * levelOf(nation, TECH_INDEX.telegraph)) *
    (1 + 0.1 * levelOf(nation, TECH_INDEX.electrification));
  const literacy = 1 + 0.15 * levelOf(nation, TECH_INDEX.mass_press);
  const pop = 1 + 0.02 * levelOf(nation, TECH_INDEX.chemicals);
  return {
    output: techOutputFactor(world, nation),
    dev: round6(cap(dev, TECH_CAP.devGrowth)),
    urban: 1,
    literacy: round6(cap(literacy, TECH_CAP.literacyGrowth)),
    capacity: round6(cap(capacity, TECH_CAP.capacityGrowth)),
    pop: round6(cap(pop, TECH_CAP.popGrowth)),
  };
}

// §3.2 diffusion: one pass over routes builds every partner list; one trade context
// supplies the metals scarcity demand factor.
function partnerIndex(world) {
  const { ids } = pairOrder();
  const sets = new Array(ids.length);
  for (const [pair, , flow] of world.trade.routes) {
    if (!(flow > 0)) continue;
    const [i, j] = decodePairIndex(pair);
    if (sets[i] === undefined) sets[i] = new Set();
    if (sets[j] === undefined) sets[j] = new Set();
    sets[i].add(j);
    sets[j].add(i);
  }
  return { ids, sets };
}

function partnerAverage(nationIds, partners, techIndex) {
  if (!partners || partners.size === 0) return 0;
  let total = 0;
  for (const index of partners) total += levelOf(nationIds[index], techIndex);
  return total / partners.size;
}

// §3.2 monthly growth, only while the gate holds; the level is monotone and clamped 0–1.
export function runTechnology(world, events = []) {
  const { ids, sets } = partnerIndex(world);
  const { index } = pairOrder();
  const context = tradeContext(world);
  const player = world.nations[world.player];

  for (const id of Object.keys(world.nations).sort()) {
    const nation = world.nations[id];
    if (nation.kind === 'unexplored' || !(nation.pop > 0) || !Array.isArray(nation.tech)) continue;
    const at = index.get(id);
    const partners = at === undefined ? undefined : sets[at];
    const demandFactor = 1 + TECH_DEMAND_SCALE * (scarcityOf(context, id, COMMODITY_INDEX.metals) - 1);
    for (let k = 0; k < TECH_IDS.length; k++) {
      if (!techGate(nation, k)) continue;
      const before = levelOf(nation, k);
      const contact = Math.min(1 + TECH_CONTACT_SCALE * partnerAverage(ids, partners, k), TECH_CONTACT_CAP);
      const next = before + TECH_RATE * (1 - before) * contact * demandFactor;
      nation.tech[k] = round6(next > 1 ? 1 : next);
      if (nation === player && before < 0.5 && nation.tech[k] >= 0.5 && Array.isArray(events)) {
        events.push({
          kind: 'tech_adopted',
          nation: id,
          tech: TECH_IDS[k],
          level: nation.tech[k],
          tick: world.clock.tick,
        });
      }
    }
  }
  return world;
}
