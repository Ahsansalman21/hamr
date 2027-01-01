import { ADJACENCY, EDGES, NODES } from '../world/building';

/** A place to start searching from, with the distance already needed to reach it. */
export interface Anchor { node: string; cost: number }

export interface PathResult { nodes: string[]; edges: string[]; distance: number; /** Nodes expanded before the goal was reached. */ explored: number }

export interface PathOptions {
  /** Set false for uniform-cost search (Dijkstra), which has no heuristic. Default true. */
  heuristic?: boolean;
  /** Return true when an edge must not be used. */
  avoid?: (edgeId: string) => boolean;
  /** Multiplier on edge length. Must be at least 1 to keep the heuristic admissible. */
  weight?: (edgeId: string) => number;
}

const planar = (a: string, b: string) => Math.hypot(NODES[a].x - NODES[b].x, NODES[a].y - NODES[b].y);

export function edgeBetween(a: string, b: string): string | null {
  return ADJACENCY[a]?.find((n) => n.to === b)?.edge ?? null;
}

/**
 * A* over the navigation graph. The heuristic is straight-line plan distance,
 * which never overestimates because every edge, stairs included, is at least
 * as long as the plan distance between its ends.
 */
export function findPath(start: string | Anchor[], goal: string, options: PathOptions = {}): PathResult | null {
  const anchors = typeof start === 'string' ? [{ node: start, cost: 0 }] : start;
  const cost = new Map<string, number>();
  const cameFrom = new Map<string, { node: string; edge: string } | null>();
  const open = new Set<string>();
  const closed = new Set<string>();
  for (const a of anchors) {
    if (a.cost < (cost.get(a.node) ?? Infinity)) {
      cost.set(a.node, a.cost);
      cameFrom.set(a.node, null);
      open.add(a.node);
    }
  }
  while (open.size) {
    let current = '';
    let best = Infinity;
    for (const id of open) {
      const f = cost.get(id)! + (options.heuristic === false ? 0 : planar(id, goal));
      if (f < best) { best = f; current = id; }
    }
    if (current === goal) {
      const nodes = [goal];
      const edges: string[] = [];
      let step = cameFrom.get(goal);
      while (step) {
        nodes.unshift(step.node);
        edges.unshift(step.edge);
        step = cameFrom.get(step.node);
      }
      const lead = anchors.filter((a) => a.node === nodes[0]).reduce((m, a) => Math.min(m, a.cost), Infinity);
      return { nodes, edges, distance: lead + edges.reduce((sum, e) => sum + EDGES[e].length, 0), explored: closed.size };
    }
    open.delete(current);
    closed.add(current);
    for (const next of ADJACENCY[current]) {
      if (closed.has(next.to) || options.avoid?.(next.edge)) continue;
      const g = cost.get(current)! + EDGES[next.edge].length * (options.weight?.(next.edge) ?? 1);
      if (g < (cost.get(next.to) ?? Infinity)) {
        cost.set(next.to, g);
        cameFrom.set(next.to, { node: current, edge: next.edge });
        open.add(next.to);
      }
    }
  }
  return null;
}
