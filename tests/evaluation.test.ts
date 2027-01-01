import { describe, expect, it } from 'vitest';
import { measure } from '../evaluation/metrics';
import { Simulation } from '../src/simulation/engine';
import { PACE_RANGE, REACTION_RANGE, SPEED_RANGE, createVariation } from '../src/simulation/variation';
import { OCCUPANTS } from '../src/world/building';
import { BASELINE_ROUTES } from '../src/world/routes';

describe('seeded variation', () => {
  it('leaves the scripted scenario unchanged without a seed', () => {
    expect(createVariation(OCCUPANTS, null)).toEqual({ occupants: OCCUPANTS, pace: 1 });
  });

  it('is repeatable, differs between seeds and stays in range', () => {
    expect(createVariation(OCCUPANTS, 7)).toEqual(createVariation(OCCUPANTS, 7));
    expect(createVariation(OCCUPANTS, 7)).not.toEqual(createVariation(OCCUPANTS, 8));
    const inside = (v: number, [low, high]: readonly [number, number]) => v >= low && v <= high;
    for (let seed = 0; seed < 50; seed++) {
      const v = createVariation(OCCUPANTS, seed);
      expect(inside(v.pace, PACE_RANGE)).toBe(true);
      v.occupants.forEach((o, i) => {
        expect(inside(o.speed / OCCUPANTS[i].speed, SPEED_RANGE)).toBe(true);
        expect(inside(o.reaction / OCCUPANTS[i].reaction, REACTION_RANGE)).toBe(true);
      });
    }
  });

  it('replays a seeded run exactly', () => {
    expect(measure('fire', 'utility', 3)).toEqual(measure('fire', 'utility', 3));
  });
});

describe('routing baselines', () => {
  it('starts every occupant on its shortest planned route', () => {
    const sim = new Simulation('fire', { strategy: 'shortest' });
    sim.start();
    const seen = new Set<string>();
    while (sim.status === 'running' && seen.size < 10) {
      sim.step();
      for (const a of sim.agents) {
        if (seen.has(a.id) || !a.selected) continue;
        seen.add(a.id);
        const best = [...BASELINE_ROUTES[a.start]].sort((x, y) => x.distance - y.distance)[0];
        expect(a.selected, a.id).toBe(best.side);
      }
    }
    expect(seen.size).toBe(10);
  });

  it('switches strategy from a clean start and keeps it after a reset', () => {
    const sim = new Simulation('fire');
    sim.start();
    for (let i = 0; i < 300; i++) sim.step();
    sim.configure({ strategy: 'fixed' });
    expect([sim.status, sim.time]).toEqual(['ready', 0]);
    sim.reset('earthquake');
    expect(sim.agents.every((a) => a.strategy === 'fixed')).toBe(true);
    sim.start();
    while (sim.status === 'running') sim.step();
    expect(sim.results.evacuated).toBe(measure('earthquake', 'fixed', null).evacuated);
  });

  it('changes route only when blocked', () => {
    const m = measure('fire', 'shortest', null);
    expect(m.blockages).toBeGreaterThan(0);
    expect(m.recalculations).toBe(m.blockages);
  });

  it('strands blocked occupants when replanning is off', () => {
    const m = measure('fire', 'fixed', null);
    expect(m.routeChanges).toBe(0);
    expect(m.blockedAndEvacuated).toBe(0);
    expect(m.assistance).toBe(m.blockedOccupants);
    expect(m.evacuated).toBeLessThan(measure('fire', 'utility', null).evacuated);
  });
});
