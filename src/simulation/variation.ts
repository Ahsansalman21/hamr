import type { OccupantSpec } from '../world/building';

/** Repeatable changes applied to one run, to represent uncertain travel times and hazard timing. */
export interface Variation {
  occupants: OccupantSpec[];
  /** Multiplier on how fast hazards develop. 1 is the scripted scenario. */
  pace: number;
}

export const SPEED_RANGE = [0.8, 1.2] as const;
export const REACTION_RANGE = [0.7, 1.5] as const;
export const PACE_RANGE = [0.8, 1.25] as const;

/** Mulberry32, a small seeded generator. The same seed always gives the same sequence in [0, 1). */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Without a seed the scenario is returned unchanged. */
export function createVariation(base: OccupantSpec[], seed: number | null): Variation {
  if (seed === null) return { occupants: base, pace: 1 };
  const random = seededRandom(seed);
  const between = ([low, high]: readonly [number, number]) => low + (high - low) * random();
  const pace = between(PACE_RANGE);
  return {
    pace,
    occupants: base.map((o) => ({
      ...o, speed: o.speed * between(SPEED_RANGE), reaction: o.reaction * between(REACTION_RANGE),
    })),
  };
}
