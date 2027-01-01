import { EDGES, ROOMS, zoneLabel, type FloorId } from '../world/building';

export type ScenarioId = 'fire' | 'earthquake';

export interface ZoneHazard { fire: number; smoke: number; damage: number }

export interface Debris { id: string; floor: FloorId; x: number; y: number; radius: number; at: number; edges: string[]; label: string }

export interface HazardEvent { time: number; text: string; blocked: string[] }

/** Fire at or above this level makes a zone impassable. */
export const FIRE_BLOCK_LEVEL = 0.5;

export const SHAKE_DURATION = 7;

export type FireOrigin = 'ground' | 'upper';

interface FirePlan {
  zone: string;
  level: number;
  rate: number;
  /** Fire spreads from one zone to a connected one once the first burns hard enough. */
  spread: { from: string; to: string; threshold: number; rate: number }[];
}

/** `ground` starts in Apartment B on floor 1. `upper` starts in Apartment A on floor 2. */
const FIRES: Record<FireOrigin, FirePlan> = {
  ground: {
    zone: 'F1-B-living', level: 0.12, rate: 0.055,
    spread: [
      { from: 'F1-B-living', to: 'F1-stairs-B', threshold: 0.75, rate: 0.12 },
      { from: 'F1-B-living', to: 'F1-B-hall', threshold: 0.95, rate: 0.06 },
      { from: 'F1-B-living', to: 'F1-corridor-E', threshold: 0.8, rate: 0.11 },
      { from: 'F1-corridor-E', to: 'F1-lobby-B', threshold: 0.7, rate: 0.07 },
    ],
  },
  upper: {
    zone: 'F2-A-living', level: 0.12, rate: 0.055,
    spread: [
      { from: 'F2-A-living', to: 'F2-stairs-A', threshold: 0.75, rate: 0.12 },
      { from: 'F2-A-living', to: 'F2-A-hall', threshold: 0.95, rate: 0.06 },
      { from: 'F2-A-living', to: 'F2-corridor-W', threshold: 0.8, rate: 0.11 },
      { from: 'F2-corridor-W', to: 'F2-lobby-A', threshold: 0.7, rate: 0.07 },
    ],
  },
};

const SMOKE_RATE = 0.075;
const SMOKE_CEILING = 0.8;

const DEBRIS: Debris[] = [
  {
    id: 'stairs-A', floor: 2, x: 2.4, y: 6.4, radius: 1.25, at: 3.2,
    edges: ['F2-stair-A~F1-stair-A'], label: 'collapsed ceiling on Staircase A',
  },
  {
    id: 'living-B', floor: 2, x: 15.4, y: 12.5, radius: 0.85, at: 4.6,
    edges: ['F2-B-living-in~F2-B-living-door', 'F2-B-living-door~F2-B-hall'], label: 'debris in the Apt B living room doorway',
  },
  {
    id: 'corridor-E', floor: 1, x: 19.6, y: 9.8, radius: 1.05, at: 13.5,
    edges: ['F1-corridor-E1~F1-corridor-E2'], label: 'ceiling fall in the east corridor',
  },
];

/** Structural damage left in zones once the matching debris has fallen. */
const DAMAGE: Record<string, Record<string, number>> = {
  'stairs-A': { 'F2-stairs-A': 0.9, 'F1-stairs-A': 0.6, 'F2-lobby-A': 0.4, 'F1-lobby-A': 0.12 },
  'living-B': { 'F2-B-living': 0.45, 'F2-B-hall': 0.25 },
  'corridor-E': { 'F1-corridor-E': 0.85, 'F1-corridor-M': 0.15 },
};

/** Pairs of zones joined by a door, an opening or a staircase. */
const LINKS: [string, string][] = (() => {
  const pairs = new Map<string, [string, string]>();
  const add = (a: string, b: string) => {
    if (a !== b) pairs.set([a, b].sort().join('|'), [a, b]);
  };
  const byNode = new Map<string, Set<string>>();
  for (const e of Object.values(EDGES)) {
    for (const z of e.zones) for (const y of e.zones) add(z, y);
    for (const n of [e.a, e.b]) {
      if (!byNode.has(n)) byNode.set(n, new Set());
      e.zones.forEach((z) => byNode.get(n)!.add(z));
    }
  }
  for (const zones of byNode.values()) for (const a of zones) for (const b of zones) if (a[1] === b[1]) add(a, b);
  return [...pairs.values()];
})();

const OUTDOOR = new Set(ROOMS.filter((r) => r.kind === 'outdoor').map((r) => r.id));

export class HazardModel {
  readonly zones: Record<string, ZoneHazard> = {};
  readonly debris: Debris[] = [];
  /** Blocked edge id to the reason it is blocked. */
  readonly blocked = new Map<string, string>();
  /** Blocked edge id to the time it became blocked. */
  readonly blockedAt = new Map<string, number>();
  /** Increases whenever the set of blocked edges changes. */
  version = 0;
  shaking = false;
  private ignited = new Map<string, number>();

  /** `pace` speeds up or slows down hazard development. Shaking always lasts the same time. */
  constructor(readonly scenario: ScenarioId, readonly pace = 1, readonly fireOrigin: FireOrigin = 'ground') {
    for (const r of ROOMS) this.zones[r.id] = { fire: 0, smoke: 0, damage: 0 };
  }

  /** Combined hazard of a zone, from 0 (clear) to 1. */
  level = (zone: string): number => {
    const z = this.zones[zone];
    return z ? Math.min(1, Math.max(z.fire, z.smoke * 0.75, z.damage)) : 0;
  };

  isBlocked = (edge: string): boolean => this.blocked.has(edge);

  start(): HazardEvent[] {
    if (this.scenario === 'fire') {
      const { zone, level, rate } = FIRES[this.fireOrigin];
      this.zones[zone].fire = level;
      this.ignited.set(zone, rate);
      return [{ time: 0, text: `Fire detected in ${zoneLabel(zone)}`, blocked: [] }];
    }
    this.shaking = true;
    return [{ time: 0, text: 'Earthquake shaking detected', blocked: [] }];
  }

  update(time: number, dt: number): HazardEvent[] {
    return this.scenario === 'fire' ? this.updateFire(time, dt) : this.updateEarthquake(time);
  }

  private block(edges: string[], reason: string, time: number): string[] {
    const fresh = edges.filter((e) => !this.blocked.has(e));
    fresh.forEach((e) => { this.blocked.set(e, reason); this.blockedAt.set(e, time); });
    if (fresh.length) this.version++;
    return fresh;
  }

  private updateFire(time: number, dt: number): HazardEvent[] {
    const events: HazardEvent[] = [];
    for (const s of FIRES[this.fireOrigin].spread) {
      if (!this.ignited.has(s.to) && this.zones[s.from].fire >= s.threshold) {
        this.ignited.set(s.to, s.rate);
        events.push({ time, text: `Fire spread to ${zoneLabel(s.to)}`, blocked: [] });
      }
    }
    for (const [zone, rate] of this.ignited) {
      const z = this.zones[zone];
      const before = z.fire;
      z.fire = Math.min(1, z.fire + rate * this.pace * dt);
      z.smoke = Math.max(z.smoke, Math.min(1, z.fire * 1.15));
      if (before < FIRE_BLOCK_LEVEL && z.fire >= FIRE_BLOCK_LEVEL) {
        const edges = Object.values(EDGES).filter((e) => e.core.includes(zone)).map((e) => e.id);
        const blocked = this.block(edges, `fire in ${zoneLabel(zone)}`, time);
        events.push({ time, text: `${zoneLabel(zone)} impassable due to fire`, blocked });
      }
    }
    const inflow: Record<string, number> = {};
    for (const [a, b] of LINKS) {
      const diff = this.zones[a].smoke - this.zones[b].smoke;
      const to = diff > 0 ? b : a;
      if (!OUTDOOR.has(to)) inflow[to] = (inflow[to] ?? 0) + Math.abs(diff) * SMOKE_RATE * this.pace * dt;
    }
    for (const [zone, amount] of Object.entries(inflow)) {
      const z = this.zones[zone];
      if (z.smoke < SMOKE_CEILING) z.smoke = Math.min(SMOKE_CEILING, z.smoke + amount);
    }
    return events;
  }

  private updateEarthquake(time: number): HazardEvent[] {
    const events: HazardEvent[] = [];
    if (this.shaking && time >= SHAKE_DURATION) {
      this.shaking = false;
      events.push({ time, text: 'Shaking has stopped', blocked: [] });
    }
    for (const d of DEBRIS) {
      if (time < d.at / this.pace || this.debris.includes(d)) continue;
      this.debris.push(d);
      for (const [zone, damage] of Object.entries(DAMAGE[d.id])) {
        this.zones[zone].damage = Math.max(this.zones[zone].damage, damage);
      }
      const blocked = this.block(d.edges, d.label, time);
      events.push({ time, text: `Blocked: ${d.label}`, blocked });
    }
    return events;
  }
}
