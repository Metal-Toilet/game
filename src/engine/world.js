import { driftRelations } from './relations.js';
import { runDiplomacy } from './diplomacy.js';
import { advanceWar } from './war.js';
import { computeBlockadeStrengths, recordBlockadeStarts } from './blockade.js';
import { refreshPrices } from './prices.js';
import { computeFlows } from './trade.js';
import { runIdeas } from './ideas.js';
import { runTechnology } from './technology.js';
import { round6 } from './util.js';

// Spec 015 §1 / 016 §1: world step order — relation drift → diplomacy (call-up inside
// declarations) → trade (prices/scarcity/records) → war resolution → peace terms → records.
export function worldStep(world, rng, events = [], ctx = {}) {
  const blockades = ctx.blockades ?? computeBlockadeStrengths(world);
  const flows = ctx.flows ?? computeFlows(world, { blockades });

  driftRelations(world);
  runDiplomacy(world, rng, events);

  // Trade step (§4.1/§10): the price index is measured against the top-of-tick
  // unpruned flows (same object the material step used) and the matching `ref`
  // basis, so activity is exactly 1 at t=0 and reacts within the year.
  refreshPrices(world, flows);
  events.push(...recordBlockadeStarts(world, blockades));

  // §2.4/§2.6 (017): idea spread and national-question creation, after trade and before war.
  const ideaEvents = [];
  runIdeas(world, ideaEvents);
  events.push(...ideaEvents);

  for (const war of [...world.wars]) {
    if (!world.wars.includes(war)) continue;
    const before = war.theatres.reduce((total, entry) => total + Math.abs(entry.control), 0);
    const result = advanceWar(world, war, rng, { blockades });
    const after = war.theatres.reduce((total, entry) => total + Math.abs(entry.control), 0);
    events.push({
      kind: 'battle',
      actor: war.sides.A[0],
      target: war.sides.B[0],
      warId: war.id,
      severity: round6(2 + Math.abs(after - before) / 100),
    });
    if (result.concluded) {
      events.push({
        kind: 'peace',
        actor: result.concluded.winner ?? war.sides.A[0],
        target: result.concluded.loser ?? war.sides.B[0],
        warId: war.id,
        severity: 3,
      });
    }
  }

  // §3.2 (017): technology diffuses after war; material/trade/war read the previous tick.
  const techEvents = [];
  runTechnology(world, techEvents);
  events.push(...techEvents);

  return events;
}
