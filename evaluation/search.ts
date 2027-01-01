import { findPath, type PathResult } from '../src/simulation/navigation';
import { ADJACENCY, EDGES, OCCUPANTS, SAFE_NODE } from '../src/world/building';

/** Breadth-first search: fewest segments, ignoring how long they are. */
export function breadthFirst(start: string, goal: string, avoid: (edge: string) => boolean = () => false): PathResult | null {
  const cameFrom = new Map<string, { node: string; edge: string } | null>([[start, null]]);
  const queue = [start];
  let explored = 0;
  for (let node = queue.shift(); node !== undefined; node = queue.shift()) {
    if (node === goal) {
      const nodes = [goal];
      const edges: string[] = [];
      for (let step = cameFrom.get(goal); step; step = cameFrom.get(step.node)) {
        nodes.unshift(step.node);
        edges.unshift(step.edge);
      }
      return { nodes, edges, distance: edges.reduce((sum, e) => sum + EDGES[e].length, 0), explored };
    }
    explored++;
    for (const next of ADJACENCY[node]) {
      if (cameFrom.has(next.to) || avoid(next.edge)) continue;
      cameFrom.set(next.to, { node, edge: next.edge });
      queue.push(next.to);
    }
  }
  return null;
}

export const SEARCHES = {
  'A* (used by HAMR)': (start: string, goal: string) => findPath(start, goal),
  'Uniform-cost (Dijkstra)': (start: string, goal: string) => findPath(start, goal, { heuristic: false }),
  'Breadth-first': (start: string, goal: string) => breadthFirst(start, goal),
};

/** Mean distance, segments and expanded nodes over every occupant start and both exits. */
export function compareSearches() {
  const pairs = OCCUPANTS.flatMap((o) => Object.values(SAFE_NODE).map((goal) => [o.start, goal] as const));
  return Object.entries(SEARCHES).map(([name, search]) => {
    const found = pairs.map(([start, goal]) => search(start, goal)!);
    const mean = (pick: (p: PathResult) => number) => found.reduce((sum, p) => sum + pick(p), 0) / found.length;
    return { name, searches: found.length, distance: mean((p) => p.distance), segments: mean((p) => p.edges.length), explored: mean((p) => p.explored) };
  });
}
