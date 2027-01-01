import {
  EDGES, NODES, REFERENCE_SPEED, ROOM_BY_ID, SAFE_NODE, assemblySlot, pointOnEdge, roomAt, zoneLabel,
  type FloorId, type OccupantSpec, type Point, type Side,
} from '../world/building';
import { BASELINE_ROUTES, plannedPath, travelTime } from '../world/routes';
import type { HazardModel } from './hazards';
import { edgeBetween, findPath, type Anchor, type PathResult } from './navigation';
import {
  SWITCH_MARGIN, WEIGHTS, combineUtility, congestionScore, distanceScore, edgeHazard, routeExposure, type UtilityScores, type Weights,
} from './utility';

export type AgentState =
  | 'Idle' | 'Observing' | 'Evaluating' | 'Evacuating' | 'Rerouting'
  | 'Taking protective action' | 'Assistance required' | 'Evacuated';

/**
 * `utility` weighs safety, distance and congestion. The other two are evaluation
 * baselines. `shortest` takes the shortest unblocked route and replans only when
 * blocked. `fixed` commits to its shortest planned route and never replans.
 */
export type Strategy = 'utility' | 'shortest' | 'fixed';

export interface Candidate {
  /** Stable key: A or B for planned routes, A-alt or B-alt for A* detours. */
  key: string;
  label: string;
  exit: Side;
  staircase: Side | null;
  nodes: string[];
  edges: string[];
  distance: number;
  travelTime: number;
  exposure: number;
  scores: UtilityScores | null;
  rejected: string | null;
}

export interface LogEntry { time: number; text: string; tone: 'info' | 'good' | 'warn' | 'bad' }
export interface Observation { text: string; level: number; source: 'sensor' | 'controller' }

/** What an occupant can perceive beyond its own state. */
export interface World {
  time: number;
  hazards: HazardModel;
  /** Number of other occupants using or heading for an edge. */
  load: (edgeId: string, exceptAgent: string) => number;
  /** Seconds before a blockage reported by the controller reaches occupants who cannot see it. */
  reportDelay: number;
  /** False while a staircase is at its capacity. */
  canEnter: (edgeId: string, agent: string) => boolean;
}

const pct = (v: number) => v.toFixed(2);
const OBSERVE_LEVEL = 0.08;
const EVALUATE_SECONDS = 0.6;
const REROUTE_SECONDS = 0.5;
const PERIOD = 2;
/** Rise in hazard on any remaining segment that triggers an immediate recalculation. */
const HAZARD_TRIGGER = 0.2;

export class Agent {
  readonly id: string;
  readonly start: string;
  readonly speed: number;
  readonly reaction: number;
  pos: Point;
  previous: Point;
  heading = Math.PI / 2;
  floor: FloorId;
  room: string;
  state: AgentState = 'Idle';
  observations: Observation[] = [];
  candidates: Candidate[] = [];
  selected: string | null = null;
  destination: string | null = null;
  log: LogEntry[] = [];
  recalculations = 0;
  routeChanges = 0;
  /** Seconds spent slowed down behind another occupant. */
  queuedSeconds = 0;
  evacuatedAt: number | null = null;
  exitUsed: Side | null = null;

  /** Node the occupant stands on, or is walking away from. */
  private from: string;
  private to: string | null = null;
  private along = 0;
  /** Nodes still to visit after `to`. */
  private queue: string[] = [];
  /** True while backing out of an edge that became blocked underfoot. */
  private escaping = false;
  /** True while held at a full staircase. */
  private waiting = false;
  private stateSince = 0;
  private nextReview = 0;
  /** Blocked edges this occupant knows about, from its own senses or the controller. */
  readonly known = new Map<string, string>();
  private knownBlocked = (edge: string) => this.known.has(edge);
  /** Size of `known` when the route was last checked. Blockages never clear. */
  private checked = 0;
  /** Hazard on each remaining segment when the route was last evaluated. */
  private evaluatedHazard = new Map<string, number>();
  private knownHazards = new Set<string>();
  private slot: Point | null = null;

  constructor(spec: OccupantSpec, readonly strategy: Strategy = 'utility', readonly weights: Weights = WEIGHTS) {
    this.id = spec.id;
    this.start = spec.start;
    this.speed = spec.speed;
    this.reaction = spec.reaction;
    this.from = spec.start;
    const n = NODES[spec.start];
    this.pos = { x: n.x, y: n.y };
    this.previous = { ...this.pos };
    this.floor = n.floor;
    this.room = roomAt(n.floor, n)!.id;
  }

  /** True while between the two ends of an edge, not standing at a node. */
  get onEdge(): boolean { return this.to !== null && this.along > 0; }
  get active(): boolean { return this.state !== 'Evacuated' && this.state !== 'Assistance required'; }
  get selectedCandidate(): Candidate | null { return this.candidates.find((c) => c.key === this.selected) ?? null; }
  get currentEdge(): string | null { return this.to ? edgeBetween(this.from, this.to) : null; }

  /** Nodes still ahead, starting with the end of the current edge that is being walked to. */
  get remaining(): string[] {
    if (!this.selected) return [];
    return this.to ? [this.from, this.to, ...this.queue] : [this.from, ...this.queue];
  }

  get remainingEdges(): string[] {
    const nodes = this.remaining;
    const edges: string[] = [];
    for (let i = 1; i < nodes.length; i++) edges.push(edgeBetween(nodes[i - 1], nodes[i])!);
    return edges;
  }

  /** Metres left before the next node, used for queueing. */
  get gapToNext(): { node: string; distance: number } | null {
    const e = this.currentEdge;
    return e && this.to ? { node: this.to, distance: EDGES[e].length - this.along } : null;
  }

  say(time: number, text: string, tone: LogEntry['tone'] = 'info') {
    this.log.push({ time, text, tone });
    if (this.log.length > 200) this.log.shift();
  }

  private setState(state: AgentState, time: number) {
    this.state = state;
    this.stateSince = time;
  }

  alert(world: World, text: string) {
    this.say(world.time, text, 'warn');
    if (world.hazards.shaking) {
      this.setState('Taking protective action', world.time);
      this.say(world.time, 'Taking protective action until shaking ends', 'warn');
    } else {
      this.setState('Observing', world.time);
    }
  }

  update(world: World, dt: number, speedFactor: number) {
    this.previous = { ...this.pos };
    if (this.state === 'Idle') return;
    if (this.state === 'Evacuated') { this.walkToSlot(dt); return; }
    this.observe(world);
    const inState = world.time - this.stateSince;
    switch (this.state) {
      case 'Taking protective action':
        if (!world.hazards.shaking) {
          this.say(world.time, 'Shaking ended, resuming observation');
          this.setState('Observing', world.time);
        }
        break;
      case 'Observing':
        if (inState >= this.reaction) {
          this.setState('Evaluating', world.time);
          this.say(world.time, `Retrieved ${BASELINE_ROUTES[this.start].length} baseline evacuation routes`);
        }
        break;
      case 'Evaluating':
        if (inState >= EVALUATE_SECONDS) this.evaluate(world, 'initial');
        break;
      case 'Rerouting':
        if (inState >= REROUTE_SECONDS) this.evaluate(world, 'triggered');
        break;
      case 'Evacuating':
        if (this.review(world)) this.walk(world, dt, speedFactor);
        break;
      case 'Assistance required':
        // Availability can only have changed if this occupant has learned of another blocked edge.
        if (this.checked !== this.known.size) this.evaluate(world, 'periodic');
        break;
    }
  }

  /** Refresh observations from the current zone, connected zones and controller broadcasts. */
  private observe(world: World) {
    const seen: Observation[] = [];
    const near = new Set<string>([this.room]);
    for (const e of Object.values(EDGES)) {
      if (e.zones.includes(this.room)) {
        for (const z of e.zones) near.add(z);
        for (const n of [e.a, e.b]) {
          const r = roomAt(NODES[n].floor, NODES[n]);
          if (r) near.add(r.id);
        }
      }
    }
    for (const zone of near) {
      const h = world.hazards.zones[zone];
      const level = world.hazards.level(zone);
      if (level < OBSERVE_LEVEL) continue;
      const kind = h.fire >= OBSERVE_LEVEL ? 'Fire' : h.damage >= OBSERVE_LEVEL ? 'Structural damage' : 'Smoke';
      const name = zoneLabel(zone);
      seen.push({ text: `${kind}: ${name}`, level, source: 'sensor' });
      const key = `${kind}|${zone}`;
      if (!this.knownHazards.has(key)) {
        this.knownHazards.add(key);
        this.say(world.time, `${kind} observed in ${name}, level ${pct(level)}`, 'warn');
      }
    }
    for (const [edge, reason] of world.hazards.blocked) {
      if (this.known.has(edge)) continue;
      const reported = world.time >= world.hazards.blockedAt.get(edge)! + world.reportDelay;
      if (reported || EDGES[edge].zones.some((z) => near.has(z))) this.known.set(edge, reason);
    }
    for (const reason of new Set(this.known.values())) {
      seen.push({ text: `Blocked: ${reason}`, level: 1, source: 'controller' });
    }
    // Direct sensing first, strongest first, then controller broadcasts.
    const rank = (o: Observation) => (o.source === 'sensor' ? 10 : 0) + o.level;
    this.observations = seen.sort((a, b) => rank(b) - rank(a));
  }

  /** Decide whether the active route still holds. Returns false when movement must stop. */
  private review(world: World): boolean {
    const { hazards, time } = world;
    if (this.checked !== this.known.size) {
      this.checked = this.known.size;
      const ahead = this.escaping ? this.remainingEdges.slice(1) : this.remainingEdges;
      const blockedEdge = ahead.find(this.knownBlocked);
      if (blockedEdge) {
        this.say(time, `Active route blocked: ${this.known.get(blockedEdge)}`, 'bad');
        this.recalculations++;
        this.setState('Rerouting', time);
        return false;
      }
    }
    // Baselines ignore hazard levels and never reconsider an open route.
    if (this.strategy !== 'utility') return true;
    let risen: { zone: string; before: number; now: number } | null = null;
    for (const id of this.remainingEdges) {
      const now = edgeHazard(id, hazards.level);
      const before = this.evaluatedHazard.get(id) ?? now;
      if (now - before > HAZARD_TRIGGER && (!risen || now > risen.now)) {
        risen = { zone: EDGES[id].zones.find((z) => hazards.level(z) >= now)!, before, now };
      }
    }
    if (risen) {
      this.say(time, `Hazard on route rose from ${pct(risen.before)} to ${pct(risen.now)} in ${zoneLabel(risen.zone)}`, 'warn');
      this.recalculations++;
      this.evaluate(world, 'triggered');
    } else if (time >= this.nextReview) {
      this.evaluate(world, 'periodic');
    }
    return this.state === 'Evacuating';
  }

  private anchors(): Anchor[] {
    const e = this.currentEdge;
    if (!e || !this.to) return [{ node: this.from, cost: 0 }];
    const back = { node: this.from, cost: this.along };
    const ahead = { node: this.to, cost: EDGES[e].length - this.along };
    // A blocked edge can be left the way the occupant came, never crossed.
    if (this.knownBlocked(e)) return this.escaping ? [ahead] : [back];
    return [ahead, back];
  }

  /** Exits this occupant considers. The fixed baseline only knows its shortest planned route. */
  private get sides(): Side[] {
    if (this.strategy !== 'fixed') return ['A', 'B'];
    return [[...BASELINE_ROUTES[this.start]].sort((a, b) => a.distance - b.distance)[0].side];
  }

  /** Build candidates, reject infeasible ones, score the rest and choose. */
  evaluate(world: World, cause: 'initial' | 'triggered' | 'periodic') {
    const { hazards, time } = world;
    const anchors = this.anchors();
    this.checked = this.known.size;
    this.nextReview = time + PERIOD;

    const lead = (path: PathResult): string[] => {
      const e = this.currentEdge;
      return e ? [e, ...path.edges.filter((x) => x !== e)] : path.edges;
    };
    const build = (key: string, label: string, exit: Side, path: PathResult): Candidate => {
      const edges = lead(path);
      const stairs = path.edges.map((e) => EDGES[e].staircase).find(Boolean) ?? null;
      return {
        key, label, exit, staircase: stairs, nodes: path.nodes, edges: path.edges, distance: path.distance,
        travelTime: travelTime(path.edges, path.distance, this.speed),
        exposure: routeExposure(edges, hazards.level), scores: null, rejected: null,
      };
    };

    const candidates: Candidate[] = [];
    for (const side of this.sides) {
      const baseline = this.from === this.start && !this.to
        ? BASELINE_ROUTES[this.start].find((r) => r.side === side) : undefined;
      const path = baseline
        ? { nodes: [...baseline.nodes], edges: [...baseline.edges], distance: baseline.distance, explored: 0 }
        : plannedPath(anchors, side);
      if (!path) continue;
      const c = build(side, `Route ${side}`, side, path);
      const blockedEdge = path.edges.find(this.knownBlocked);
      if (blockedEdge) c.rejected = this.known.get(blockedEdge)!;
      candidates.push(c);
    }
    for (const planned of this.strategy === 'fixed' ? [] : candidates.filter((c) => c.rejected)) {
      const detour = findPath(anchors, SAFE_NODE[planned.exit], {
        avoid: this.knownBlocked,
        weight: this.strategy !== 'utility' ? undefined : (e) => 1 + 2 * Math.max(...EDGES[e].zones.map(hazards.level)),
      });
      if (detour) candidates.push(build(`${planned.exit}-alt`, `Route ${planned.exit}2`, planned.exit, detour));
    }

    const feasible = candidates.filter((c) => !c.rejected);
    const shortest = Math.min(...feasible.map((c) => c.distance));
    for (const c of feasible) {
      const safety = 1 - c.exposure;
      const distance = distanceScore(c.distance, shortest);
      const congestion = congestionScore(c.edges, (e) => world.load(e, this.id));
      c.scores = { safety, distance, congestion, utility: combineUtility(safety, distance, congestion, this.weights) };
    }
    feasible.sort(this.strategy !== 'utility'
      ? (a, b) => a.distance - b.distance
      : (a, b) => b.scores!.utility - a.scores!.utility);
    this.candidates = candidates;

    const previous = this.selected;
    const best = feasible[0];
    const loud = cause !== 'periodic';
    const report = () => {
      for (const c of candidates) {
        if (c.scores) this.say(time, `${c.label} utility: ${pct(c.scores.utility)}`);
        else this.say(time, `${c.label} rejected: ${c.rejected}`, 'bad');
      }
    };

    if (!best) {
      if (this.state !== 'Assistance required') {
        report();
        this.say(time, 'No feasible route available, assistance required', 'bad');
      }
      this.selected = null;
      this.destination = null;
      this.queue = [];
      this.setState('Assistance required', time);
      return;
    }

    const incumbent = feasible.find((c) => c.key === previous);
    const keep = this.strategy === 'utility' && incumbent && incumbent !== best && best.scores!.utility - incumbent.scores!.utility < SWITCH_MARGIN;
    const choice = keep ? incumbent! : best;
    const changed = choice.key !== previous;
    if (loud || changed) {
      report();
      if (keep) {
        this.say(time, `${choice.label} kept: ${best.label} leads by only ${pct(best.scores!.utility - choice.scores!.utility)}`);
      } else {
        this.say(time, `${choice.label} ${changed ? 'selected' : 'kept'}: ${this.strategy !== 'utility' ? 'shortest open route' : explainChoice(choice, feasible, this.weights)}`, 'good');
      }
      if (changed) {
        this.say(time, `Moving toward ${choice.staircase && this.floor === 2 ? `Staircase ${choice.staircase}` : `Exit ${choice.exit}`}`);
      }
    }
    if (changed && previous) {
      this.routeChanges++;
      if (cause === 'periodic') this.recalculations++;
    }
    this.selected = choice.key;
    this.destination = choice.nodes[choice.nodes.length - 1];
    this.follow(choice);
    this.evaluatedHazard = new Map(this.remainingEdges.map((e) => [e, edgeHazard(e, hazards.level)]));
    if (this.state !== 'Evacuating') this.setState('Evacuating', time);
  }

  private follow(route: Candidate) {
    const [first, ...rest] = route.nodes;
    if (!this.to) {
      this.to = rest.shift() ?? null;
    } else if (first !== this.to) {
      // Turn around on the current edge.
      this.escaping = this.knownBlocked(this.currentEdge!);
      this.along = EDGES[this.currentEdge!].length - this.along;
      const back = this.from;
      this.from = this.to;
      this.to = back;
    }
    this.queue = rest;
  }

  private walk(world: World, dt: number, speedFactor: number) {
    let time = dt;
    while (time > 0 && this.to) {
      const edge = EDGES[this.currentEdge!];
      if (this.along === 0 && edge.staircase && !world.canEnter(edge.id, this.id)) {
        if (!this.waiting) this.say(world.time, `Waiting for space on Staircase ${edge.staircase}`, 'warn');
        this.waiting = true;
        this.queuedSeconds += time;
        break;
      }
      this.waiting = false;
      const base = edge.duration !== null
        ? (edge.length / edge.duration) * (this.speed / REFERENCE_SPEED) : this.speed;
      const smoke = world.hazards.zones[this.room]?.smoke ?? 0;
      const speed = base * speedFactor * (1 - 0.3 * smoke);
      const left = edge.length - this.along;
      if (speed * time < left) {
        this.along += speed * time;
        time = 0;
      } else {
        time -= speed > 0 ? left / speed : time;
        this.from = this.to;
        this.along = 0;
        this.escaping = false;
        this.to = this.queue.shift() ?? null;
        const node = NODES[this.from];
        if (node.floor !== this.floor) {
          this.floor = node.floor;
          this.say(world.time, `Reached Floor 0${this.floor} by Staircase ${edge.staircase}`);
        }
      }
    }
    const e = this.currentEdge;
    if (e) {
      const { p, heading } = pointOnEdge(EDGES[e], this.from, this.along);
      this.pos = p;
      this.heading = heading;
    } else {
      this.pos = { x: NODES[this.from].x, y: NODES[this.from].y };
    }
    const stairs = e ? EDGES[e].staircase : null;
    const room = stairs ? ROOM_BY_ID[`F${this.floor}-stairs-${stairs}`] : roomAt(this.floor, this.pos);
    if (room && room.id !== this.room) {
      this.room = room.id;
      this.say(world.time, `Entered ${zoneLabel(room.id)}`);
    }
    if (this.from === this.destination && !this.to) {
      this.exitUsed = this.from === SAFE_NODE.A ? 'A' : 'B';
      this.evacuatedAt = world.time;
      this.selected = null;
      this.setState('Evacuated', world.time);
      this.say(world.time, `Reached Safe zone ${this.exitUsed}, evacuated`, 'good');
    }
  }

  assignSlot(index: number) { this.slot = assemblySlot(this.exitUsed!, index); }

  private walkToSlot(dt: number) {
    if (!this.slot) return;
    const dx = this.slot.x - this.pos.x;
    const dy = this.slot.y - this.pos.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.01) return;
    const step = Math.min(d, this.speed * dt);
    this.heading = Math.atan2(dy, dx);
    this.pos = { x: this.pos.x + (dx / d) * step, y: this.pos.y + (dy / d) * step };
  }
}

/** State the weighted term that contributed most to the winning margin. */
export function explainChoice(choice: Candidate, feasible: Candidate[], weights: Weights = WEIGHTS): string {
  const rival = feasible.find((c) => c !== choice);
  if (!rival) return 'only feasible route';
  const a = choice.scores!;
  const b = rival.scores!;
  const gains = [
    { reason: 'higher safety', gain: weights.safety * (a.safety - b.safety) },
    { reason: 'shorter distance', gain: weights.distance * (a.distance - b.distance) },
    { reason: 'lower congestion', gain: weights.congestion * (a.congestion - b.congestion) },
  ].sort((x, y) => y.gain - x.gain);
  return gains[0].gain > 0.0005 ? `${gains[0].reason} (+${gains[0].gain.toFixed(3)})` : 'equal utility, first listed';
}
