import { describe, expect, it } from 'vitest';
import { breadthFirst } from '../evaluation/search';
import { findPath } from '../src/simulation/navigation';
import { OCCUPANTS, SAFE_NODE } from '../src/world/building';

const pairs = OCCUPANTS.flatMap((o) => Object.values(SAFE_NODE).map((goal) => [o.start, goal] as const));

describe('search comparison', () => {
  it('gives the same distance with and without the heuristic, and A* never expands more nodes', () => {
    for (const [start, goal] of pairs) {
      const informed = findPath(start, goal)!;
      const uniform = findPath(start, goal, { heuristic: false })!;
      expect(informed.distance).toBeCloseTo(uniform.distance, 6);
      expect(informed.explored).toBeLessThanOrEqual(uniform.explored);
    }
  });

  it('never finds a shorter path with breadth-first search', () => {
    for (const [start, goal] of pairs) {
      const bfs = breadthFirst(start, goal)!;
      const astar = findPath(start, goal)!;
      expect(bfs.distance).toBeGreaterThanOrEqual(astar.distance - 1e-9);
      expect(bfs.edges.length).toBeLessThanOrEqual(astar.edges.length);
    }
  });
});

describe('search around blockages', () => {
  it('avoids a blocked edge, and never gets shorter by doing so', () => {
    for (const [start, goal] of pairs) {
      const open = findPath(start, goal)!;
      for (const blocked of open.edges) {
        const detour = findPath(start, goal, { avoid: (e) => e === blocked });
        if (!detour) continue;
        expect(detour.edges).not.toContain(blocked);
        expect(detour.distance).toBeGreaterThanOrEqual(open.distance - 1e-9);
      }
    }
  });

  it('returns null when every edge is blocked', () => {
    for (const [start, goal] of pairs) {
      expect(findPath(start, goal, { avoid: () => true })).toBeNull();
      expect(breadthFirst(start, goal, () => true)).toBeNull();
    }
  });
});
