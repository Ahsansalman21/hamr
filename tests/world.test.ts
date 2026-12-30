import { describe, expect, it } from 'vitest';
import {
  EDGES, FURNITURE, NODES, OBSTACLES, OCCUPANTS, ROOMS, SAFE_NODE, STAIRCASES, WALLS, pointOnEdge, roomAt,
  type FloorId, type Rect,
} from '../src/world/building';
import { BASELINE_ROUTES } from '../src/world/routes';
import { findPath } from '../src/simulation/navigation';
import { play } from './helpers';

const gap = (r: Rect, x: number, y: number) =>
  Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h));

describe('building model', () => {
  it('has four apartments, each with every required room', () => {
    for (const floor of [1, 2]) for (const apt of ['A', 'B']) {
      const kinds = ROOMS.filter((r) => r.floor === floor && r.apartment === apt).map((r) => r.kind).sort();
      expect(kinds).toEqual(['bathroom', 'bedroom', 'hall', 'kitchen', 'living']);
    }
  });

  it('keeps furniture inside one room and out of the walls', () => {
    for (const f of FURNITURE) {
      const r = f.rect;
      const corners = [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]];
      expect(new Set(corners.map(([x, y]) => roomAt(f.floor, { x, y })?.id)).size, `${f.kind} F${f.floor}`).toBe(1);
      for (const w of WALLS) {
        if (w.floor !== f.floor) continue;
        const apart = r.x >= w.rect.x + w.rect.w - 0.02 || r.x + r.w <= w.rect.x + 0.02
          || r.y >= w.rect.y + w.rect.h - 0.02 || r.y + r.h <= w.rect.y + 0.02;
        expect(apart, `${f.kind} at ${r.x.toFixed(2)},${r.y.toFixed(2)} on F${f.floor}`).toBe(true);
      }
    }
  });
});

describe('navigation graph', () => {
  it('connects every node to both safe zones', () => {
    for (const id of Object.keys(NODES)) {
      for (const goal of Object.values(SAFE_NODE)) expect(findPath(id, goal), `${id} to ${goal}`).not.toBeNull();
    }
  });

  it('keeps every edge clear of walls and solid furniture', () => {
    for (const e of Object.values(EDGES)) {
      const floors = new Set<FloorId>([NODES[e.a].floor, NODES[e.b].floor]);
      for (let s = 0; s <= e.length; s += 0.05) {
        const { p } = pointOnEdge(e, e.a, s);
        for (const o of OBSTACLES) if (floors.has(o.floor)) expect(gap(o.rect, p.x, p.y), e.id).toBeGreaterThan(0.4);
      }
    }
  });

  it('finds the same distance as an exhaustive search', () => {
    for (const { start } of OCCUPANTS) {
      const dist = new Map([[start, 0]]);
      for (let i = 0; i < Object.keys(NODES).length; i++) {
        for (const e of Object.values(EDGES)) for (const [a, b] of [[e.a, e.b], [e.b, e.a]]) {
          if (dist.has(a) && dist.get(a)! + e.length < (dist.get(b) ?? Infinity)) dist.set(b, dist.get(a)! + e.length);
        }
      }
      for (const goal of Object.values(SAFE_NODE)) expect(findPath(start, goal)!.distance).toBeCloseTo(dist.get(goal)!, 6);
    }
  });

  it('precomputes two routes per occupant with different exits and staircases', () => {
    for (const { start } of OCCUPANTS) {
      const [a, b] = BASELINE_ROUTES[start];
      expect(a.destination).not.toBe(b.destination);
      expect(a.origin).toBe(start);
      expect(a.travelTime).toBeGreaterThan(0);
      if (NODES[start].floor === 2) expect([a.staircase, b.staircase]).toEqual(['A', 'B']);
      else expect([a.staircase, b.staircase]).toEqual([null, null]);
    }
  });
});

describe('movement', () => {
  it.each(['fire', 'earthquake'] as const)('never crosses walls or jumps during the %s scenario', (scenario) => {
    const last = new Map<string, { x: number; y: number }>();
    play(scenario, (sim) => {
      for (const a of sim.agents) {
        const p = last.get(a.id);
        if (p && Math.hypot(a.pos.x - p.x, a.pos.y - p.y) > 0.08) throw new Error(`${a.id} jumped at ${sim.time}`);
        last.set(a.id, { ...a.pos });
        if (a.state === 'Evacuated') continue;
        for (const o of OBSTACLES) {
          if (o.floor === a.floor && gap(o.rect, a.pos.x, a.pos.y) < 0.38) throw new Error(`${a.id} hit an obstacle at ${sim.time}`);
        }
      }
    });
  });

  it('changes floor only at a staircase and only after the traversal time', () => {
    const floor = new Map<string, number>();
    const entered = new Map<string, number>();
    let descents = 0;
    play('fire', (sim) => {
      for (const a of sim.agents) {
        const onStairs = a.currentEdge && EDGES[a.currentEdge].kind === 'stairs';
        if (onStairs && !entered.has(a.id)) entered.set(a.id, sim.time);
        if (floor.get(a.id) === 2 && a.floor === 1) {
          descents++;
          const foot = Object.values(STAIRCASES).map((s) => NODES[s.foot]);
          expect(Math.min(...foot.map((n) => Math.hypot(n.x - a.pos.x, n.y - a.pos.y)))).toBeLessThan(0.1);
          expect(sim.time - entered.get(a.id)!).toBeGreaterThan(7);
        }
        floor.set(a.id, a.floor);
      }
    });
    expect(descents).toBe(5);
  });
});
