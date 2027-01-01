import { EDGES } from '../world/building';

export const WEIGHTS = { safety: 0.5, distance: 0.3, congestion: 0.2 } as const;

export interface Weights { safety: number; distance: number; congestion: number }

/** A new route must beat the current one by this much before an occupant switches. */
export const SWITCH_MARGIN = 0.05;

/** Average number of other occupants sharing a route at which its congestion score reaches zero. */
export const CONGESTION_CAPACITY = 8;

export interface UtilityScores { safety: number; distance: number; congestion: number; utility: number }

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function combineUtility(safety: number, distance: number, congestion: number, weights: Weights = WEIGHTS): number {
  return weights.safety * clamp01(safety) + weights.distance * clamp01(distance) + weights.congestion * clamp01(congestion);
}

export function edgeHazard(edgeId: string, hazardOf: (zone: string) => number): number {
  return EDGES[edgeId].zones.reduce((worst, z) => Math.max(worst, hazardOf(z)), 0);
}

/**
 * Exposure blends the length-weighted mean hazard with the single worst
 * segment, so a short but dangerous stretch is not averaged away.
 */
export function routeExposure(edges: string[], hazardOf: (zone: string) => number): number {
  let total = 0;
  let sum = 0;
  let worst = 0;
  for (const id of edges) {
    const h = clamp01(edgeHazard(id, hazardOf));
    total += EDGES[id].length;
    sum += h * EDGES[id].length;
    worst = Math.max(worst, h);
  }
  return total === 0 ? 0 : clamp01(0.5 * (sum / total) + 0.5 * worst);
}

export const safetyScore = (edges: string[], hazardOf: (zone: string) => number) => 1 - routeExposure(edges, hazardOf);

/** Shortest feasible candidate scores 1, others in proportion. */
export const distanceScore = (distance: number, shortest: number) =>
  distance <= 0 ? 1 : clamp01(shortest / distance);

/** `load` gives how many other occupants are using or heading for each edge. */
export function congestionScore(edges: string[], load: (edgeId: string) => number): number {
  let total = 0;
  let sum = 0;
  for (const id of edges) {
    total += EDGES[id].length;
    sum += load(id) * EDGES[id].length;
  }
  return total === 0 ? 1 : clamp01(1 - sum / total / CONGESTION_CAPACITY);
}
