import { OCCUPANTS, type Side } from '../world/building';
import { Agent, type Strategy, type World } from './agents';
import { HazardModel, type FireOrigin, type HazardEvent, type ScenarioId } from './hazards';
import { createIndicators, updateIndicators, type Indicator } from './lighting';
import { WEIGHTS, type Weights } from './utility';
import { createVariation } from './variation';

export type Status = 'ready' | 'running' | 'paused' | 'finished';

/** Fixed simulation timestep in seconds. Rendering runs on its own clock. */
export const STEP = 1 / 30;
const LIGHTING_PERIOD = 0.25;
const SETTLE_SECONDS = 2.5;
const PERSONAL_SPACE = 0.62;

export interface SimulationOptions {
  /** How occupants choose routes. `shortest` and `fixed` are evaluation baselines. */
  strategy?: Strategy;
  /** Seed for varied walking speed, reaction time and hazard pace. Null runs the scripted scenario. */
  seed?: number | null;
  /** Where the fire scenario starts. Ignored in the earthquake. */
  fireOrigin?: FireOrigin;
  /** Most occupants allowed on one staircase at once. Null means no limit. */
  stairCapacity?: number | null;
  /** Seconds before the controller's blockage reports arrive. Occupants nearby still see them at once. */
  reportDelay?: number;
  /** Utility weights, for the sensitivity study. The app always uses the specified ones. */
  weights?: Weights;
}

export interface Results {
  total: number;
  evacuated: number;
  assistance: number;
  evacuationTime: number;
  /** Mean seconds to safety over evacuees, 0 if nobody got out. */
  meanTime: number;
  /** Total seconds occupants spent slowed down behind someone else. */
  queuedSeconds: number;
  recalculations: number;
  routeChanges: number;
  exits: Record<Side, number>;
}

export class Simulation {
  scenario: ScenarioId;
  strategy: Strategy;
  seed: number | null;
  fireOrigin: FireOrigin;
  stairCapacity: number | null;
  reportDelay: number;
  private weights: Weights;
  status: Status = 'ready';
  time = 0;
  agents: Agent[] = [];
  hazards!: HazardModel;
  indicators: Indicator[] = [];
  events: HazardEvent[] = [];
  /** Increases on every reset so views can drop cached state. */
  epoch = 0;
  private lightsAt = 0;
  private lightsVersion = 0;
  private settledAt: number | null = null;
  private leftover = 0;

  constructor(scenario: ScenarioId = 'fire', options: SimulationOptions = {}) {
    this.scenario = scenario;
    this.strategy = options.strategy ?? 'utility';
    this.seed = options.seed ?? null;
    this.fireOrigin = options.fireOrigin ?? 'ground';
    this.stairCapacity = options.stairCapacity ?? null;
    this.reportDelay = options.reportDelay ?? 0;
    this.weights = options.weights ?? WEIGHTS;
    this.reset();
  }

  reset(scenario: ScenarioId = this.scenario) {
    this.scenario = scenario;
    this.status = 'ready';
    this.time = 0;
    const variation = createVariation(OCCUPANTS, this.seed);
    this.agents = variation.occupants.map((o) => new Agent(o, this.strategy, this.weights));
    this.hazards = new HazardModel(scenario, variation.pace, this.fireOrigin);
    this.indicators = createIndicators();
    this.events = [];
    this.lightsAt = 0;
    this.lightsVersion = 0;
    this.settledAt = null;
    this.leftover = 0;
    this.epoch++;
  }

  /** Change run settings and return to the start. Settings not given keep their value. */
  configure(options: SimulationOptions) {
    if (options.strategy !== undefined) this.strategy = options.strategy;
    if (options.seed !== undefined) this.seed = options.seed;
    if (options.fireOrigin !== undefined) this.fireOrigin = options.fireOrigin;
    if (options.stairCapacity !== undefined) this.stairCapacity = options.stairCapacity;
    if (options.reportDelay !== undefined) this.reportDelay = options.reportDelay;
    if (options.weights !== undefined) this.weights = options.weights;
    this.reset();
  }

  start() {
    if (this.status !== 'ready') return;
    this.status = 'running';
    const opening = this.hazards.start();
    this.events.push(...opening);
    for (const a of this.agents) a.alert(this.world(), opening[0].text);
    updateIndicators(this.indicators, this.hazards, this.agents, true);
  }

  pause() { if (this.status === 'running') this.status = 'paused'; }
  resume() { if (this.status === 'paused') this.status = 'running'; }

  /** Feed real elapsed seconds. Returns how far between steps the clock is, for interpolation. */
  advance(realSeconds: number, rate: number): number {
    if (this.status !== 'running') return 1;
    this.leftover += Math.min(realSeconds, 0.25) * rate;
    while (this.leftover >= STEP && this.status === 'running') {
      this.leftover -= STEP;
      this.step();
    }
    return this.status === 'running' ? this.leftover / STEP : 1;
  }

  step() {
    if (this.status !== 'running') return;
    this.time += STEP;
    this.events.push(...this.hazards.update(this.time, STEP));
    const world = this.world();
    for (const agent of this.agents) {
      const before = agent.state;
      const queue = this.queueFactor(agent);
      if (queue < 1 && before === 'Evacuating') agent.queuedSeconds += STEP;
      agent.update(world, STEP, queue);
      if (before !== 'Evacuated' && agent.state === 'Evacuated') {
        agent.assignSlot(this.agents.filter((a) => a !== agent && a.exitUsed === agent.exitUsed).length);
      }
    }
    if (this.time >= this.lightsAt || this.lightsVersion !== this.hazards.version) {
      this.lightsAt = this.time + LIGHTING_PERIOD;
      this.lightsVersion = this.hazards.version;
      updateIndicators(this.indicators, this.hazards, this.agents, true);
    }
    if (this.agents.every((a) => !a.active)) {
      this.settledAt ??= this.time;
      if (this.time - this.settledAt >= SETTLE_SECONDS) this.status = 'finished';
    } else {
      this.settledAt = null;
    }
  }

  private world(): World {
    const users = new Map<string, Set<string>>();
    for (const a of this.agents) {
      for (const e of a.remainingEdges) {
        if (!users.has(e)) users.set(e, new Set());
        users.get(e)!.add(a.id);
      }
    }
    return {
      time: this.time,
      hazards: this.hazards,
      reportDelay: this.reportDelay,
      load: (edge, except) => {
        const set = users.get(edge);
        return set ? set.size - (set.has(except) ? 1 : 0) : 0;
      },
      // Read live, because occupants earlier in this step may already have stepped on.
      canEnter: (edge, agent) => this.stairCapacity === null
        || this.agents.filter((a) => a.id !== agent && a.onEdge && a.currentEdge === edge).length < this.stairCapacity,
    };
  }

  /** Slow down behind someone closer to the same waypoint. Strict ordering means no deadlock. */
  private queueFactor(agent: Agent): number {
    const mine = agent.gapToNext;
    if (!mine) return 1;
    let factor = 1;
    for (const o of this.agents) {
      if (o === agent || o.floor !== agent.floor || o.state !== 'Evacuating') continue;
      const theirs = o.gapToNext;
      if (!theirs || theirs.node !== mine.node) continue;
      const ahead = theirs.distance < mine.distance || (theirs.distance === mine.distance && o.id < agent.id);
      if (!ahead) continue;
      const d = Math.hypot(o.pos.x - agent.pos.x, o.pos.y - agent.pos.y);
      if (d < PERSONAL_SPACE) factor = Math.min(factor, Math.max(0.15, d / PERSONAL_SPACE - 0.2));
    }
    return factor;
  }

  get results(): Results {
    const evacuated = this.agents.filter((a) => a.state === 'Evacuated');
    return {
      total: this.agents.length,
      evacuated: evacuated.length,
      assistance: this.agents.filter((a) => a.state === 'Assistance required').length,
      evacuationTime: evacuated.reduce((t, a) => Math.max(t, a.evacuatedAt!), 0),
      meanTime: evacuated.length ? evacuated.reduce((t, a) => t + a.evacuatedAt!, 0) / evacuated.length : 0,
      queuedSeconds: this.agents.reduce((t, a) => t + a.queuedSeconds, 0),
      recalculations: this.agents.reduce((n, a) => n + a.recalculations, 0),
      routeChanges: this.agents.reduce((n, a) => n + a.routeChanges, 0),
      exits: {
        A: evacuated.filter((a) => a.exitUsed === 'A').length,
        B: evacuated.filter((a) => a.exitUsed === 'B').length,
      },
    };
  }

  get evacuating(): number {
    return this.agents.filter((a) => a.state === 'Evacuating' || a.state === 'Rerouting').length;
  }
}
