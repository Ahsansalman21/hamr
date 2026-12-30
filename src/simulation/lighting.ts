import { EDGES, FLOORS, NODES, SAFE_NODE, type FloorId, type Side } from '../world/building';
import type { Agent } from './agents';
import type { HazardModel } from './hazards';
import { edgeBetween, findPath } from './navigation';

export type LightState = 'inactive' | 'green' | 'amber' | 'red';

export interface LightArrow {
  from: string;
  to: string;
  edge: string;
  angle: number;
  state: LightState;
}

export interface Indicator { id: string; floor: FloorId; x: number; y: number; label: string; arrows: LightArrow[] }

const AMBER_LEVEL = 0.35;

function indicator(id: string, floor: FloorId, x: number, y: number, label: string, links: [string, string][]): Indicator {
  return {
    id, floor, x, y, label,
    arrows: links.map(([from, to]) => {
      const edge = edgeBetween(from, to);
      if (!edge) throw new Error(`No edge between ${from} and ${to}`);
      const a = NODES[from];
      const pts = EDGES[edge].points;
      const next = EDGES[edge].kind === 'stairs' ? pts[1] : NODES[to];
      return { from, to, edge, angle: Math.atan2(next.y - a.y, next.x - a.x), state: 'inactive' as LightState };
    }),
  };
}

export function createIndicators(): Indicator[] {
  const list: Indicator[] = [];
  for (const floor of FLOORS) {
    const f = `F${floor}-`;
    // Corridor junctions. Signs sit clear of the walking line so occupants never cover them.
    list.push(indicator(`${f}junction`, floor, 12.1, 9.05, 'Corridor junction', [
      [`${f}corridor-B`, `${f}corridor-W1`], [`${f}corridor-A`, `${f}corridor-E1`]]));
    list.push(indicator(`${f}west`, floor, 7, 9.05, 'West corridor', [
      [`${f}corridor-W1`, `${f}corridor-W2`], [`${f}corridor-W1`, `${f}corridor-B`]]));
    list.push(indicator(`${f}east`, floor, 19, 10.55, 'East corridor', [
      [`${f}corridor-E1`, `${f}corridor-A`], [`${f}corridor-E1`, `${f}corridor-E2`]]));
    for (const side of ['A', 'B'] as Side[]) {
      const n = (key: string) => `${f}${key}-${side}`;
      const s = side === 'A' ? 1 : -1;
      const door = NODES[`${f}${side}-entrance`];
      list.push(indicator(`${f}apartment-${side}`, floor, door.x + s * 0.95, door.y + s * 0.42, `Apt ${side} exit`, [
        [`${f}${side}-entrance`, n('corridor')]]));
      const lobby = NODES[n('lobby')];
      if (floor === 2) {
        list.push(indicator(n('stairs'), floor, lobby.x - s * 0.9, lobby.y - s * 0.75, `Staircase ${side}`, [
          [n('stair'), `F1-stair-${side}`]]));
      } else {
        list.push(indicator(n('stairs'), floor, lobby.x - s * 0.9, lobby.y - s * 0.4, `Staircase ${side} foot`, [
          [n('stair'), n('lobby')]]));
        const exit = NODES[n('exit')];
        list.push(indicator(n('exit'), floor, exit.x + s * 1.35, exit.y - s * 1.6, `Exit ${side}`, [
          [n('lobby'), n('exit')]]));
      }
    }
  }
  return list;
}

/**
 * Controller step. Every indicator shows at most one green arrow. The arrow
 * follows the majority of occupants routed through the junction, and falls back
 * to the lowest hazard-weighted path when nobody is.
 */
export function updateIndicators(indicators: Indicator[], hazards: HazardModel, agents: Agent[], active: boolean) {
  if (!active) {
    for (const i of indicators) for (const a of i.arrows) a.state = 'inactive';
    return;
  }
  const votes = new Map<string, number>();
  for (const agent of agents) {
    if (!agent.selected) continue;
    const nodes = agent.remaining;
    for (let k = 1; k < nodes.length; k++) {
      const key = `${nodes[k - 1]}>${nodes[k]}`;
      votes.set(key, (votes.get(key) ?? 0) + 1);
    }
  }
  const cost = (edge: string) => 1 + 3 * Math.max(...EDGES[edge].zones.map(hazards.level));

  for (const sign of indicators) {
    const options = sign.arrows.map((arrow) => {
      const own = new Set(sign.arrows.map((a) => a.edge));
      let best = Infinity;
      let worst = 1;
      if (!hazards.isBlocked(arrow.edge)) {
        for (const goal of Object.values(SAFE_NODE)) {
          const path = findPath(arrow.to, goal, { avoid: (e) => hazards.isBlocked(e) || own.has(e), weight: cost });
          if (!path) continue;
          const edges = [arrow.edge, ...path.edges];
          const total = edges.reduce((sum, e) => sum + EDGES[e].length * cost(e), 0);
          if (total < best) {
            best = total;
            worst = Math.max(...edges.flatMap((e) => EDGES[e].zones.map(hazards.level)));
          }
        }
      }
      return { arrow, best, worst, votes: votes.get(`${arrow.from}>${arrow.to}`) ?? 0 };
    });
    const open = options.filter((o) => o.best < Infinity);
    open.sort((a, b) => b.votes - a.votes || a.best - b.best);
    for (const o of options) {
      if (o.best === Infinity) o.arrow.state = 'red';
      // Nobody should move during shaking, so open directions stay on hold.
      else if (hazards.shaking) o.arrow.state = 'amber';
      else if (o === open[0]) o.arrow.state = 'green';
      else o.arrow.state = o.worst >= AMBER_LEVEL ? 'amber' : 'inactive';
    }
  }
}
