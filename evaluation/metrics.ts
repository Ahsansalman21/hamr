import type { Strategy } from '../src/simulation/agents';
import { STEP, Simulation } from '../src/simulation/engine';
import type { ScenarioId } from '../src/simulation/hazards';
import { ROOM_BY_ID } from '../src/world/building';

export interface RunMetrics {
  scenario: ScenarioId;
  strategy: Strategy;
  seed: number | null;
  evacuated: number;
  assistance: number;
  /** Seconds until the last evacuee is safe. */
  totalTime: number;
  /** Mean seconds to safety over evacuees. */
  meanTime: number;
  /** Mean over occupants of hazard level multiplied by seconds spent in it, indoors, until safe or stranded. */
  meanDose: number;
  /** Highest zone hazard level any moving occupant was in. */
  peakHazard: number;
  /** Total seconds occupants spent slowed down behind someone else. */
  queueSeconds: number;
  /** Most active occupants in one room or corridor section at once. */
  peakCrowd: number;
  recalculations: number;
  routeChanges: number;
  /** Times an occupant had to stop because its active route became blocked. */
  blockages: number;
  /** Occupants with at least one such stop, and how many of them still got out. */
  blockedOccupants: number;
  blockedAndEvacuated: number;
}

const LIMIT_SECONDS = 300;

export function measure(scenario: ScenarioId, strategy: Strategy, seed: number | null): RunMetrics {
  const sim = new Simulation(scenario, { strategy, seed });
  sim.start();
  const blocked = new Set<string>();
  let blockages = 0;
  let dose = 0;
  let peakHazard = 0;
  let peakCrowd = 0;
  const states = new Map(sim.agents.map((a) => [a.id, a.state]));
  while (sim.status === 'running') {
    if (sim.time > LIMIT_SECONDS) throw new Error(`${scenario}/${strategy}/${seed} did not finish`);
    sim.step();
    const crowd = new Map<string, number>();
    for (const a of sim.agents) {
      if (a.state === 'Rerouting' && states.get(a.id) !== 'Rerouting') {
        blockages++;
        blocked.add(a.id);
      }
      states.set(a.id, a.state);
      if (!a.active || ROOM_BY_ID[a.room].kind === 'outdoor') continue;
      const level = sim.hazards.level(a.room);
      dose += level * STEP;
      if (a.state === 'Evacuating' || a.state === 'Rerouting') peakHazard = Math.max(peakHazard, level);
      const n = (crowd.get(a.room) ?? 0) + 1;
      crowd.set(a.room, n);
      peakCrowd = Math.max(peakCrowd, n);
    }
  }
  const out = sim.agents.filter((a) => a.state === 'Evacuated');
  const r = sim.results;
  return {
    scenario, strategy, seed,
    evacuated: r.evacuated, assistance: r.assistance, totalTime: r.evacuationTime,
    meanTime: out.length ? out.reduce((t, a) => t + a.evacuatedAt!, 0) / out.length : 0,
    meanDose: dose / sim.agents.length, peakHazard,
    queueSeconds: sim.agents.reduce((t, a) => t + a.queuedSeconds, 0), peakCrowd,
    recalculations: r.recalculations, routeChanges: r.routeChanges, blockages,
    blockedOccupants: blocked.size,
    blockedAndEvacuated: out.filter((a) => blocked.has(a.id)).length,
  };
}
