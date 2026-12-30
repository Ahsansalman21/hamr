import { EDGES, NODES, OCCUPANTS, REFERENCE_SPEED, SAFE_NODE, STAIRCASES, oppositeSide, type Side } from './building';
import { findPath, type Anchor, type PathResult } from '../simulation/navigation';

export interface BaselineRoute {
  /** The exit this route leads to. On floor 2 it also names the staircase. */
  side: Side;
  origin: string;
  destination: string;
  nodes: string[];
  edges: string[];
  /** Metres. */
  distance: number;
  staircase: Side | null;
  /** Seconds at the reference walking speed, staircase duration included. */
  travelTime: number;
}

export function travelTime(edges: string[], distance: number, speed = REFERENCE_SPEED): number {
  let seconds = 0;
  let onEdges = 0;
  for (const id of edges) {
    const e = EDGES[id];
    onEdges += e.length;
    seconds += e.duration !== null ? e.duration * (REFERENCE_SPEED / speed) : e.length / speed;
  }
  return seconds + Math.max(0, distance - onEdges) / speed;
}

/**
 * Shortest route to one exit using only that exit's own staircase, ignoring
 * hazards. This is the "planned" evacuation route an occupant knows.
 */
export function plannedPath(start: string | Anchor[], side: Side): PathResult | null {
  const otherStairs = STAIRCASES[oppositeSide(side)].edge;
  return findPath(start, SAFE_NODE[side], { avoid: (e) => e === otherStairs });
}

function precompute(origin: string): BaselineRoute[] {
  return (['A', 'B'] as Side[]).flatMap((side) => {
    const path = plannedPath(origin, side);
    if (!path) return [];
    return [{
      side, origin, destination: SAFE_NODE[side], nodes: path.nodes, edges: path.edges, distance: path.distance,
      staircase: NODES[origin].floor === 2 ? side : null,
      travelTime: travelTime(path.edges, path.distance),
    }];
  });
}

/** Local route knowledge: up to two evacuation routes per starting location, computed once at load. */
export const BASELINE_ROUTES: Readonly<Record<string, readonly BaselineRoute[]>> = Object.freeze(
  Object.fromEntries(OCCUPANTS.map((o) => [o.start, Object.freeze(precompute(o.start))])),
);
