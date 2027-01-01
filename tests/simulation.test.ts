import { describe, expect, it } from 'vitest';
import { NODES, OCCUPANTS, SAFE_NODE } from '../src/world/building';
import { Simulation } from '../src/simulation/engine';
import { play } from './helpers';

/** Everything that matters about a run, for equality checks. */
const snapshot = (sim: Simulation) => JSON.stringify({
  time: sim.time, status: sim.status, results: sim.results, events: sim.events,
  zones: sim.hazards.zones, blocked: [...sim.hazards.blocked], debris: sim.hazards.debris.length,
  lights: sim.indicators.map((i) => i.arrows.map((a) => a.state)),
  agents: sim.agents.map((a) => [a.id, a.pos, a.floor, a.room, a.state, a.selected, a.candidates, a.log, a.observations]),
});

describe('occupants', () => {
  it('spawns ten, five per floor, idle at their starting nodes', () => {
    const sim = new Simulation('fire');
    expect(sim.agents).toHaveLength(10);
    expect(new Set(sim.agents.map((a) => a.id)).size).toBe(10);
    for (const f of [1, 2]) expect(sim.agents.filter((a) => a.floor === f)).toHaveLength(5);
    sim.agents.forEach((a, i) => {
      expect(a.state).toBe('Idle');
      expect(a.pos).toEqual({ x: NODES[OCCUPANTS[i].start].x, y: NODES[OCCUPANTS[i].start].y });
    });
  });

  it('stays put while no emergency is active', () => {
    const sim = new Simulation('fire');
    const before = snapshot(sim);
    for (let i = 0; i < 100; i++) sim.step();
    expect(snapshot(sim)).toBe(before);
  });
});

describe('fire scenario', () => {
  it('blocks a route mid-run and makes occupants reroute', () => {
    const sim = play('fire');
    expect(sim.status).toBe('finished');
    expect(sim.hazards.blocked.size).toBeGreaterThan(0);
    const rerouted = sim.agents.filter((a) => a.routeChanges > 0);
    expect(rerouted.length).toBeGreaterThan(0);
    for (const a of rerouted) {
      expect(a.log.some((l) => l.text.startsWith('Active route blocked'))).toBe(true);
      expect(a.state).toBe('Evacuated');
    }
  });
});

describe('stair capacity', () => {
  const crowding = (stairCapacity: number | null) => {
    const sim = new Simulation('earthquake', { stairCapacity });
    sim.start();
    let peak = 0;
    while (sim.status === 'running' && sim.time < 300) {
      sim.step();
      const on = sim.agents.filter((a) => a.onEdge && a.currentEdge === 'F2-stair-B~F1-stair-B').length;
      peak = Math.max(peak, on);
    }
    return { sim, peak };
  };

  it('never lets more than the limit onto a staircase, and everyone still gets out', () => {
    const free = crowding(null);
    expect(free.peak).toBeGreaterThan(1);
    const limited = crowding(1);
    expect(limited.peak).toBe(1);
    expect(limited.sim.status).toBe('finished');
    expect(limited.sim.results.evacuated).toBe(free.sim.results.evacuated);
    expect(limited.sim.results.evacuationTime).toBeGreaterThan(free.sim.results.evacuationTime);
    expect(limited.sim.agents.some((a) => a.log.some((l) => l.text.startsWith('Waiting for space')))).toBe(true);
  });
});

describe('delayed reports', () => {
  it.each(['fire', 'earthquake'] as const)('never lets an occupant enter a blocked edge in the %s', (scenario) => {
    for (const reportDelay of [0, 5, 1000]) {
      const sim = new Simulation(scenario, { reportDelay });
      sim.start();
      const edge = new Map<string, string | null>();
      while (sim.status === 'running' && sim.time < 300) {
        const before = new Set(sim.hazards.blocked.keys());
        sim.step();
        for (const a of sim.agents) {
          const now = a.onEdge ? a.currentEdge : null;
          if (now && now !== edge.get(a.id) && before.has(now)) throw new Error(`${a.id} entered ${now} at ${sim.time}`);
          edge.set(a.id, now);
        }
      }
      expect(sim.status).toBe('finished');
    }
  });

  it('makes distant occupants learn of a blockage later', () => {
    const learned = (reportDelay: number) => {
      const sim = new Simulation('fire', { reportDelay });
      sim.start();
      while (sim.status === 'running') {
        sim.step();
        const a = sim.agents.find((x) => x.id === 'A06')!;
        if (a.known.has('F2-stair-B~F1-stair-B')) return sim.time;
      }
      return Infinity;
    };
    expect(learned(10)).toBeGreaterThan(learned(0));
  });
});

describe('upper floor fire', () => {
  it('blocks Staircase A, sends nobody down it afterwards and accounts for everyone', () => {
    const sim = new Simulation('fire', { fireOrigin: 'upper' });
    sim.start();
    while (sim.status === 'running' && sim.time < 300) {
      sim.step();
      for (const a of sim.agents) {
        if (a.state === 'Evacuating' && a.remainingEdges.slice(1).some(sim.hazards.isBlocked)) {
          throw new Error(`${a.id} is walking a blocked route at ${sim.time}`);
        }
      }
    }
    expect(sim.status).toBe('finished');
    expect(sim.hazards.isBlocked('F2-stair-A~F1-stair-A')).toBe(true);
    expect(sim.results.evacuated + sim.results.assistance).toBe(10);
    expect(sim.results.exits.B).toBeGreaterThan(0);
  });
});

describe('earthquake scenario', () => {
  it('holds every occupant in protective action until shaking ends', () => {
    play('earthquake', (sim) => {
      if (!sim.hazards.shaking) return;
      for (const a of sim.agents) {
        expect(a.state).toBe('Taking protective action');
        expect(a.pos).toEqual({ x: NODES[a.start].x, y: NODES[a.start].y });
      }
    });
  });

  it('sends nobody down the blocked staircase and flags the trapped occupant', () => {
    const sim = play('earthquake');
    for (const a of sim.agents) expect(a.log.some((l) => l.text.endsWith('by Staircase A'))).toBe(false);
    const trapped = sim.agents.filter((a) => a.state === 'Assistance required');
    expect(trapped.map((a) => a.id)).toEqual(['A09']);
    expect(trapped[0].selected).toBeNull();
    expect(trapped[0].candidates.every((c) => c.rejected)).toBe(true);
  });
});

describe.each(['fire', 'earthquake'] as const)('%s rules', (scenario) => {
  it('never selects a blocked route', () => {
    play(scenario, (sim) => {
      for (const a of sim.agents) {
        const c = a.selectedCandidate;
        if (!c) continue;
        if (c.rejected) throw new Error(`${a.id} selected a rejected route`);
        // Occupants learn of a new blockage on the step it happens and stop to reroute.
        if (a.state === 'Evacuating' && a.remainingEdges.slice(1).some(sim.hazards.isBlocked)) {
          throw new Error(`${a.id} is walking a blocked route at ${sim.time}`);
        }
      }
    });
  });

  it('shows at most one green arrow per sign, and never on a blocked edge', () => {
    const seen = new Set<string>();
    play(scenario, (sim) => {
      for (const i of sim.indicators) {
        const green = i.arrows.filter((a) => a.state === 'green');
        if (green.length > 1) throw new Error(`${i.id} gives conflicting guidance`);
        if (green.some((a) => sim.hazards.isBlocked(a.edge))) throw new Error(`${i.id} points into a blocked edge`);
        for (const a of i.arrows) {
          if (sim.hazards.isBlocked(a.edge) && a.state !== 'red') throw new Error(`${i.id} hides a blockage`);
          seen.add(a.state);
        }
      }
    });
    for (const s of ['green', 'red', 'amber']) expect(seen).toContain(s);
  });

  it('reports results that match the occupants', () => {
    const sim = play(scenario);
    const r = sim.results;
    const out = sim.agents.filter((a) => a.state === 'Evacuated');
    expect(r.evacuated).toBe(out.length);
    expect(r.evacuated + r.assistance).toBe(10);
    expect(r.exits.A + r.exits.B).toBe(r.evacuated);
    expect(r.evacuationTime).toBe(Math.max(...out.map((a) => a.evacuatedAt!)));
    for (const a of out) {
      expect(a.exitUsed).not.toBeNull();
      expect(Math.hypot(a.pos.x - NODES[SAFE_NODE[a.exitUsed!]].x, a.pos.y - NODES[SAFE_NODE[a.exitUsed!]].y)).toBeLessThan(3);
    }
  });

  it('replays identically after a reset', () => {
    const sim = new Simulation(scenario);
    const fresh = snapshot(sim);
    const run = () => { sim.start(); while (sim.status === 'running') sim.step(); return snapshot(sim); };
    const first = run();
    sim.reset();
    expect(snapshot(sim)).toBe(fresh);
    expect(run()).toBe(first);
  });
});

describe('clock', () => {
  it('freezes completely while paused, then resumes', () => {
    const sim = new Simulation('fire');
    sim.start();
    for (let i = 0; i < 200; i++) sim.advance(1 / 60, 1);
    sim.pause();
    const held = snapshot(sim);
    for (let i = 0; i < 200; i++) sim.advance(1 / 60, 2);
    expect(snapshot(sim)).toBe(held);
    sim.resume();
    sim.advance(0.1, 1);
    expect(sim.time).toBeGreaterThan(200 / 60 - 0.1);
    expect(snapshot(sim)).not.toBe(held);
  });

  it('gives the same outcome at any speed, because steps are fixed', () => {
    const at = (rate: number) => {
      const sim = new Simulation('fire');
      sim.start();
      while (sim.status === 'running') sim.advance(1 / 60, rate);
      return sim.results;
    };
    expect(at(0.5)).toEqual(at(2));
  });

  it('switches scenario cleanly', () => {
    const sim = play('fire');
    sim.reset('earthquake');
    expect(snapshot(sim)).toBe(snapshot(new Simulation('earthquake')));
  });
});
