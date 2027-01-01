import { describe, expect, it } from 'vitest';
import {
  CONGESTION_CAPACITY, WEIGHTS, combineUtility, congestionScore, distanceScore, routeExposure, safetyScore,
} from '../src/simulation/utility';
import { EDGES } from '../src/world/building';
import { BASELINE_ROUTES } from '../src/world/routes';
import { play } from './helpers';

const route = BASELINE_ROUTES['F1-A-bed'][0];

describe('utility scoring', () => {
  it('uses weights of 50, 30 and 20 percent', () => {
    expect(WEIGHTS).toEqual({ safety: 0.5, distance: 0.3, congestion: 0.2 });
    expect(combineUtility(1, 1, 1)).toBeCloseTo(1);
    expect(combineUtility(0.8, 0.5, 0.25)).toBeCloseTo(0.6);
    expect(combineUtility(0, 0, 0)).toBe(0);
    expect(combineUtility(0.8, 0.5, 0.25, { safety: 1, distance: 0, congestion: 0 })).toBeCloseTo(0.8);
  });

  it('scores a clear route as fully safe and lowers safety as hazard grows', () => {
    expect(safetyScore(route.edges, () => 0)).toBe(1);
    expect(safetyScore(route.edges, () => 1)).toBe(0);
    const zone = EDGES[route.edges[route.edges.length - 2]].zones[0];
    const at = (level: number) => routeExposure(route.edges, (z) => (z === zone ? level : 0));
    expect(at(0.8)).toBeGreaterThan(at(0.4));
    expect(at(0.4)).toBeGreaterThan(0);
  });

  it('normalises distance against the shortest candidate', () => {
    expect(distanceScore(20, 20)).toBe(1);
    expect(distanceScore(40, 20)).toBe(0.5);
  });

  it('lowers the congestion score as more occupants share the route', () => {
    expect(congestionScore(route.edges, () => 0)).toBe(1);
    expect(congestionScore(route.edges, () => 2)).toBeCloseTo(1 - 2 / CONGESTION_CAPACITY);
    expect(congestionScore(route.edges, () => 99)).toBe(0);
  });

  it('keeps every score shown in a live run consistent with the formula', () => {
    let checked = 0;
    play('fire', (sim) => {
      for (const a of sim.agents) for (const c of a.candidates) {
        if (!c.scores) continue;
        const { safety, distance, congestion, utility } = c.scores;
        for (const v of [safety, distance, congestion]) { if (v < 0 || v > 1) throw new Error('score out of range'); }
        if (Math.abs(utility - (0.5 * safety + 0.3 * distance + 0.2 * congestion)) > 1e-9) throw new Error('formula mismatch');
        checked++;
      }
    });
    expect(checked).toBeGreaterThan(100);
  });
});
