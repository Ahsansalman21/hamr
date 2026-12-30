import { Simulation } from '../src/simulation/engine';
import type { ScenarioId } from '../src/simulation/hazards';

/** Run a scenario to its end, calling `each` after every fixed step. */
export function play(scenario: ScenarioId, each?: (sim: Simulation) => void, limit = 300): Simulation {
  const sim = new Simulation(scenario);
  sim.start();
  while (sim.status === 'running' && sim.time < limit) {
    sim.step();
    each?.(sim);
  }
  return sim;
}
