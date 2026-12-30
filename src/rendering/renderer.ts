import {
  EDGES, FLOORS, NODES, PLAN, ROOMS, ROOM_BY_ID, pointOnEdge,
  type FloorId, type Point, type Rect,
} from '../world/building';
import type { Agent, Candidate } from '../simulation/agents';
import type { Simulation } from '../simulation/engine';
import type { Debris } from '../simulation/hazards';
import type { Indicator, LightState } from '../simulation/lighting';
import { edgeBetween } from '../simulation/navigation';
import { SHAKE_DURATION } from '../simulation/hazards';
import type { Camera } from './camera';
import { BLEED, paintFloor } from './floorplan';

type Ctx = CanvasRenderingContext2D;

const COLOR = { safe: '#22C55E', hazard: '#EF4444', warning: '#F59E0B', occupant: '#38BDF8' };
const LIGHT: Record<LightState, string> = { green: COLOR.safe, amber: COLOR.warning, red: COLOR.hazard, inactive: '#6b7280' };

/** Where fire first appears in each zone that can burn. */
const FIRE_SEAT: Record<string, Point> = {
  'F1-B-living': { x: 20.6, y: 14.6 },
  'F1-stairs-B': { x: 23.2, y: 12.8 },
  'F1-corridor-E': { x: 20.4, y: 10.3 },
  'F1-B-hall': { x: 14.6, y: 12.6 },
  'F1-lobby-B': { x: 23.4, y: 9.6 },
};
const AGENT_RADIUS = 0.27;
const LANE = 0.16;

interface AgentView { x: number; y: number; heading: number; lane: number }

/** Smooth value noise from summed sines. Cheap, and free of random state. */
const wobble = (t: number, k: number) => (Math.sin(t * 1.7 + k * 2.1) + Math.sin(t * 2.9 + k * 5.3) + Math.sin(t * 4.3 + k)) / 3;

function sprite(size: number, stops: [number, string][]): HTMLCanvasElement {
  const s = document.createElement('canvas');
  s.width = s.height = size;
  const c = s.getContext('2d')!;
  const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, color] of stops) g.addColorStop(at, color);
  c.fillStyle = g;
  c.fillRect(0, 0, size, size);
  return s;
}

export class Renderer {
  private floors = new Map<FloorId, HTMLCanvasElement>();
  private views = new Map<string, AgentView>();
  private epoch = -1;
  private smoke = sprite(128, [[0, 'rgba(98,98,102,0.62)'], [0.5, 'rgba(104,104,108,0.34)'], [1, 'rgba(110,110,114,0)']]);
  private flame = sprite(96, [[0, 'rgba(255,214,120,0.95)'], [0.3, 'rgba(249,140,44,0.85)'], [0.65, 'rgba(226,62,38,0.5)'], [1, 'rgba(200,40,30,0)']]);
  private ember = sprite(96, [[0, 'rgba(246,120,40,0.8)'], [0.45, 'rgba(222,66,34,0.6)'], [1, 'rgba(180,36,26,0)']]);
  private char = sprite(128, [[0, 'rgba(36,26,22,0.85)'], [0.6, 'rgba(48,34,28,0.5)'], [1, 'rgba(48,34,28,0)']]);
  private glow: Record<Exclude<LightState, 'inactive'>, HTMLCanvasElement> = {
    green: sprite(64, [[0, 'rgba(34,197,94,0.75)'], [0.45, 'rgba(34,197,94,0.35)'], [1, 'rgba(34,197,94,0)']]),
    amber: sprite(64, [[0, 'rgba(245,158,11,0.75)'], [0.45, 'rgba(245,158,11,0.35)'], [1, 'rgba(245,158,11,0)']]),
    red: sprite(64, [[0, 'rgba(239,68,68,0.75)'], [0.45, 'rgba(239,68,68,0.35)'], [1, 'rgba(239,68,68,0)']]),
  };
  private still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Floors are painted after fonts load, so labels use the bundled typeface. */
  invalidate() { this.floors.clear(); }

  private floorImage(floor: FloorId) {
    let img = this.floors.get(floor);
    if (!img) this.floors.set(floor, (img = paintFloor(floor)));
    return img;
  }

  draw(c: Ctx, dpr: number, cam: Camera, sim: Simulation, selectedId: string, alpha: number, dt: number, clock: number) {
    if (this.epoch !== sim.epoch) { this.epoch = sim.epoch; this.views.clear(); }
    for (const a of sim.agents) this.track(a, alpha, dt);

    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.globalAlpha = 1;
    c.fillStyle = '#111318';
    c.fillRect(0, 0, cam.width, cam.height);

    // Shaking only offsets the drawing. Simulation coordinates are never touched.
    let sx = 0;
    let sy = 0;
    if (sim.hazards.shaking && sim.status === 'running' && !this.still) {
      const strength = 5 * Math.min(1, sim.time / 0.6) * Math.min(1, (SHAKE_DURATION - sim.time) / 1.5);
      sx = Math.sin(sim.time * 47) * strength * 0.8 + Math.sin(sim.time * 31) * strength * 0.4;
      sy = Math.cos(sim.time * 53) * strength * 0.6;
    }
    const s = cam.scale;
    c.save();
    c.translate(cam.width / 2 + sx, cam.height / 2 + sy);
    c.scale(s, s);
    c.translate(-cam.x, -cam.y);
    for (const floor of FLOORS) {
      if (cam.opacity[floor] <= 0.001) continue;
      c.save();
      c.globalAlpha = cam.opacity[floor];
      this.drawFloor(c, floor, sim, selectedId, clock);
      c.restore();
    }
    c.restore();
  }

  /** Interpolate between fixed steps and ease heading, so motion looks continuous. */
  private track(a: Agent, alpha: number, dt: number) {
    const x = a.previous.x + (a.pos.x - a.previous.x) * alpha;
    const y = a.previous.y + (a.pos.y - a.previous.y) * alpha;
    const v = this.views.get(a.id);
    if (!v) { this.views.set(a.id, { x, y, heading: a.heading, lane: 0 }); return; }
    const k = 1 - Math.exp(-dt * 9);
    let turn = a.heading - v.heading;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    v.heading += turn * k;
    v.lane += ((a.state === 'Evacuating' ? LANE : 0) - v.lane) * k;
    v.x = x;
    v.y = y;
  }

  /** Occupants keep slightly right of the route line, so opposing walkers pass side by side. */
  screenPosition(a: Agent): Point {
    const v = this.views.get(a.id);
    if (!v) return a.pos;
    return { x: v.x - Math.sin(v.heading) * v.lane, y: v.y + Math.cos(v.heading) * v.lane };
  }

  private drawFloor(c: Ctx, floor: FloorId, sim: Simulation, selectedId: string, clock: number) {
    const img = this.floorImage(floor);
    c.imageSmoothingQuality = 'high';
    c.drawImage(img, -BLEED, -BLEED, PLAN.width + BLEED * 2, PLAN.height + BLEED * 2);

    const t = sim.time;
    const selected = sim.agents.find((a) => a.id === selectedId) ?? null;
    this.hazardZones(c, floor, sim);
    for (const d of sim.hazards.debris) if (d.floor === floor) this.debris(c, d, t);
    for (const r of ROOMS) if (r.floor === floor && sim.hazards.zones[r.id].fire > 0) this.fire(c, r.id, sim.hazards.zones[r.id].fire, t);
    if (selected && selected.state !== 'Evacuated') this.routes(c, floor, selected, clock);
    if (floor === 1) this.exits(c, sim);
    for (const i of sim.indicators) if (i.floor === floor) this.light(c, i, clock);
    for (const r of ROOMS) if (r.floor === floor) this.smokeIn(c, r.id, r.rect, sim.hazards.zones[r.id].smoke, t);
    const own = sim.agents.filter((a) => a.floor === floor);
    for (const a of own) if (a.id !== selectedId) this.agent(c, a, false, clock);
    if (selected && selected.floor === floor) this.agent(c, selected, true, clock);
  }

  /* ------------------------------------------------------------ hazards */

  private hazardZones(c: Ctx, floor: FloorId, sim: Simulation) {
    for (const r of ROOMS) {
      if (r.floor !== floor) continue;
      const z = sim.hazards.zones[r.id];
      const level = Math.max(z.fire, z.damage * 0.55);
      if (level < 0.05) continue;
      c.fillStyle = `rgba(239,68,68,${0.05 + level * 0.17})`;
      c.fillRect(r.rect.x, r.rect.y, r.rect.w, r.rect.h);
      c.strokeStyle = `rgba(239,68,68,${0.25 + level * 0.5})`;
      c.lineWidth = 0.05;
      c.strokeRect(r.rect.x + 0.2, r.rect.y + 0.2, r.rect.w - 0.4, r.rect.h - 0.4);
    }
  }

  private fire(c: Ctx, zone: string, level: number, t: number) {
    const r = ROOM_BY_ID[zone].rect;
    const seat = FIRE_SEAT[zone] ?? { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    const reachX = Math.min(r.w * 0.62, 0.5 + level * r.w * 0.6);
    const reachY = Math.min(r.h * 0.62, 0.5 + level * r.h * 0.6);
    c.save();
    c.beginPath();
    c.rect(r.x + 0.1, r.y + 0.1, r.w - 0.2, r.h - 0.2);
    c.clip();
    c.drawImage(this.char, seat.x - reachX * 1.2, seat.y - reachY * 1.2, reachX * 2.4, reachY * 2.4);
    const alpha = c.globalAlpha;
    c.globalAlpha = alpha * (0.55 + 0.1 * Math.sin(t * 6));
    c.drawImage(this.ember, seat.x - reachX * 1.25, seat.y - reachY * 1.25, reachX * 2.5, reachY * 2.5);
    c.globalAlpha = alpha * 0.8;
    const n = Math.round(10 + level * Math.min(70, r.w * r.h * 1.6));
    const spacing = Math.sqrt((Math.PI * reachX * reachY) / n);
    for (let i = 0; i < n; i++) {
      // Golden-angle layout spreads flames evenly without random numbers.
      const a = i * 2.39996;
      const d = Math.sqrt((i + 0.4) / n);
      const x = seat.x + Math.cos(a) * d * reachX + wobble(t * 1.3, i) * spacing * 0.5;
      const y = seat.y + Math.sin(a) * d * reachY + wobble(t * 1.5, i + 40) * spacing * 0.5;
      const vary = 0.6 + ((i * 7) % 11) * 0.09;
      const size = spacing * (0.95 + (1 - d) * 0.5) * vary * (1 + wobble(t * 2.4, i + 9) * 0.35);
      const tall = size * (1.15 + wobble(t * 3.1, i + 3) * 0.25);
      c.drawImage(i % 3 ? this.ember : this.flame, x - size, y - tall, size * 2, tall * 2);
    }
    c.restore();
  }

  private smokeIn(c: Ctx, zone: string, r: Rect, level: number, t: number) {
    if (level < 0.04) return;
    c.save();
    c.beginPath();
    c.rect(r.x, r.y, r.w, r.h);
    c.clip();
    const base = c.globalAlpha;
    c.fillStyle = `rgba(92,92,97,${level * 0.24})`;
    c.fillRect(r.x, r.y, r.w, r.h);
    const seed = zone.length * 3 + r.x;
    const n = Math.ceil((r.w * r.h) / 3.2);
    const cols = Math.max(1, Math.round(Math.sqrt((n * r.w) / r.h)));
    c.globalAlpha = base * Math.min(0.8, level * 0.85);
    for (let i = 0; i < n; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = r.x + ((col + 0.5) / cols) * r.w + wobble(t * 0.22, i + seed) * 0.9;
      const y = r.y + ((row + 0.5) / Math.ceil(n / cols)) * r.h + wobble(t * 0.18, i + seed + 17) * 0.9;
      const size = 1.5 + wobble(t * 0.3, i + 5) * 0.3;
      c.drawImage(this.smoke, x - size, y - size, size * 2, size * 2);
    }
    c.restore();
  }

  private debris(c: Ctx, d: Debris, t: number) {
    const drop = Math.min(1, (t - d.at) / 0.45);
    c.save();
    c.translate(d.x, d.y);
    c.globalAlpha *= drop;
    c.drawImage(this.char, -d.radius * 1.35, -d.radius * 1.25, d.radius * 2.7, d.radius * 2.5);
    const tones = ['#a39d92', '#8a857b', '#bab4a8', '#746f66', '#97836b'];
    for (let i = 0; i < 26; i++) {
      const a = i * 2.39996;
      const q = Math.sqrt((i + 0.5) / 26);
      const size = d.radius * (0.3 - q * 0.17) * (1 + ((i * 7) % 5) * 0.12);
      c.save();
      c.translate(Math.cos(a) * q * d.radius * 0.92, Math.sin(a) * q * d.radius * 0.82);
      c.rotate(i * 1.3);
      c.beginPath();
      const sides = 5 + (i % 2);
      for (let k = 0; k < sides; k++) {
        const ang = (k / sides) * Math.PI * 2;
        const rad = size * (0.78 + (((i + 2) * (k + 3)) % 5) * 0.09);
        if (k) c.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad * 0.8);
        else c.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad * 0.8);
      }
      c.closePath();
      c.fillStyle = tones[i % tones.length];
      c.fill();
      c.strokeStyle = 'rgba(38,34,29,0.7)';
      c.lineWidth = 0.025;
      c.stroke();
      c.restore();
    }
    c.strokeStyle = '#5b5e63';
    c.lineWidth = 0.05;
    for (const [x1, y1, x2, y2] of [[-0.8, 0.3, 0.5, -0.5], [-0.2, 0.75, 0.75, 0.1]]) {
      c.beginPath();
      c.moveTo(x1 * d.radius, y1 * d.radius);
      c.lineTo(x2 * d.radius, y2 * d.radius);
      c.stroke();
    }
    c.setLineDash([0.18, 0.12]);
    c.strokeStyle = COLOR.hazard;
    c.lineWidth = 0.05;
    c.beginPath();
    c.arc(0, 0, d.radius * 1.12, 0, Math.PI * 2);
    c.stroke();
    c.restore();
  }

  /* ------------------------------------------------------------ guidance */

  private exits(c: Ctx, sim: Simulation) {
    for (const side of ['A', 'B'] as const) {
      const n = NODES[`F1-exit-${side}`];
      const out = side === 'A' ? 1 : -1;
      const reachable = !sim.hazards.isBlocked(`F1-lobby-${side}~F1-exit-${side}`);
      const color = reachable ? COLOR.safe : COLOR.hazard;
      c.fillStyle = color;
      c.fillRect(n.x - 0.8, n.y - 0.06, 1.6, 0.12);
      this.tag(c, n.x, n.y + out * 0.62, `EXIT ${side}`, color, 0.34);
      const r = ROOM_BY_ID[`F1-outside-${side}`].rect;
      c.save();
      c.setLineDash([0.25, 0.18]);
      c.strokeStyle = 'rgba(34,197,94,0.75)';
      c.lineWidth = 0.05;
      c.strokeRect(r.x + 0.4, r.y + 0.4, r.w - 0.8, r.h - 0.8);
      c.restore();
      c.fillStyle = 'rgba(134,239,172,0.9)';
      c.font = '600 0.28px "Inter Variable", system-ui, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(`SAFE ZONE ${side}`, n.x, n.y + out * 4.25);
    }
  }

  private tag(c: Ctx, x: number, y: number, text: string, color: string, size: number) {
    c.font = `700 ${size}px "Inter Variable", system-ui, sans-serif`;
    const w = c.measureText(text).width + size * 0.9;
    const h = size * 1.55;
    c.beginPath();
    c.roundRect(x - w / 2, y - h / 2, w, h, 0.07);
    c.fillStyle = color;
    c.fill();
    c.fillStyle = '#0b1a11';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, x, y + size * 0.04);
  }

  private light(c: Ctx, sign: Indicator, clock: number) {
    const w = 0.52;
    const n = sign.arrows.length;
    const vertical = n === 1 && Math.abs(Math.sin(sign.arrows[0].angle)) > 0.7;
    const total = n * w + 0.12;
    c.save();
    c.translate(sign.x, sign.y);
    c.beginPath();
    c.roundRect(-total / 2, -0.29, total, 0.58, 0.09);
    c.fillStyle = 'rgba(20,23,28,0.92)';
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.16)';
    c.lineWidth = 0.02;
    c.stroke();
    // Put the leftmost arrow on the left, so a sign never points across itself.
    const ordered = [...sign.arrows].sort((a, b) => Math.cos(a.angle) - Math.cos(b.angle));
    ordered.forEach((arrow, i) => {
      const x = -total / 2 + 0.06 + w * (i + 0.5);
      const color = LIGHT[arrow.state];
      c.save();
      c.translate(x, 0);
      const base = c.globalAlpha;
      if (arrow.state !== 'inactive') {
        c.globalAlpha = base * (arrow.state === 'green' ? 0.7 + 0.25 * Math.sin(clock * 5) : 0.55);
        c.drawImage(this.glow[arrow.state], -0.8, -0.8, 1.6, 1.6);
        c.globalAlpha = base;
      }
      if (arrow.state === 'red') {
        // Shape differs as well as colour, so state does not rely on hue alone.
        c.strokeStyle = color;
        c.lineWidth = 0.075;
        c.beginPath();
        c.moveTo(-0.12, -0.12); c.lineTo(0.12, 0.12);
        c.moveTo(0.12, -0.12); c.lineTo(-0.12, 0.12);
        c.stroke();
      } else {
        c.rotate(vertical ? Math.sign(Math.sin(arrow.angle)) * (Math.PI / 2) : arrow.angle);
        c.fillStyle = color;
        c.beginPath();
        c.moveTo(0.2, 0);
        c.lineTo(0, -0.18);
        c.lineTo(0, -0.065);
        c.lineTo(-0.18, -0.065);
        c.lineTo(-0.18, 0.065);
        c.lineTo(0, 0.065);
        c.lineTo(0, 0.18);
        c.closePath();
        c.fill();
      }
      c.restore();
    });
    c.restore();
  }

  private routes(c: Ctx, floor: FloorId, agent: Agent, clock: number) {
    for (const r of agent.candidates) {
      if (r.rejected) this.path(c, floor, r.nodes, 'rejected', clock);
    }
    const nodes = agent.remaining;
    if (agent.selected && nodes.length > 1) this.path(c, floor, nodes, 'selected', clock, agent.pos);
  }

  /** Points of a node path that lie on one floor. Stairs show on the floor they leave. */
  private trace(floor: FloorId, nodes: string[], from?: Point): Point[] {
    const pts: Point[] = [];
    for (let i = 1; i < nodes.length; i++) {
      const id = edgeBetween(nodes[i - 1], nodes[i]);
      if (!id || NODES[nodes[i - 1]].floor !== floor) continue;
      const e = EDGES[id];
      let part = e.a === nodes[i - 1] ? e.points : [...e.points].reverse();
      if (i === 1 && from) part = this.cut(e.id, nodes[0], from, part);
      for (const p of part) {
        const last = pts[pts.length - 1];
        if (!last || Math.hypot(last.x - p.x, last.y - p.y) > 0.01) pts.push(p);
      }
    }
    return pts;
  }

  /** Drop the part of the first edge that has already been walked. */
  private cut(edgeId: string, start: string, at: Point, part: Point[]): Point[] {
    const edge = EDGES[edgeId];
    let best = 0;
    let gap = Infinity;
    for (let s = 0; s <= edge.length; s += 0.1) {
      const { p } = pointOnEdge(edge, start, s);
      const d = Math.hypot(p.x - at.x, p.y - at.y);
      if (d < gap) { gap = d; best = s; }
    }
    let walked = 0;
    for (let i = 1; i < part.length; i++) {
      walked += Math.hypot(part[i].x - part[i - 1].x, part[i].y - part[i - 1].y);
      if (walked > best) return [at, ...part.slice(i)];
    }
    return [at];
  }

  private path(c: Ctx, floor: FloorId, nodes: string[], style: 'selected' | 'rejected', clock: number, from?: Point) {
    const pts = this.trace(floor, nodes, from);
    if (pts.length < 2) return;
    c.save();
    c.lineJoin = 'round';
    c.lineCap = 'round';
    const stroke = () => {
      c.beginPath();
      pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
      c.stroke();
    };
    if (style === 'rejected') {
      c.setLineDash([0.3, 0.24]);
      c.strokeStyle = 'rgba(239,68,68,0.85)';
      c.lineWidth = 0.09;
      stroke();
      c.restore();
      return;
    }
    c.strokeStyle = 'rgba(12,40,22,0.35)';
    c.lineWidth = 0.3;
    stroke();
    c.strokeStyle = COLOR.safe;
    c.lineWidth = 0.17;
    stroke();
    // Arrows drift along the line to show direction of travel.
    const gap = 1.25;
    let next = (clock * 0.8) % gap;
    c.strokeStyle = '#ffffff';
    c.lineWidth = 0.055;
    for (let i = 1; i < pts.length; i++) {
      const dx = pts[i].x - pts[i - 1].x;
      const dy = pts[i].y - pts[i - 1].y;
      const len = Math.hypot(dx, dy);
      while (next < len) {
        const x = pts[i - 1].x + (dx * next) / len;
        const y = pts[i - 1].y + (dy * next) / len;
        c.save();
        c.translate(x, y);
        c.rotate(Math.atan2(dy, dx));
        c.beginPath();
        c.moveTo(-0.05, -0.07);
        c.lineTo(0.04, 0);
        c.lineTo(-0.05, 0.07);
        c.stroke();
        c.restore();
        next += gap;
      }
      next -= len;
    }
    c.restore();
  }

  /* ------------------------------------------------------------ occupants */

  private agent(c: Ctx, a: Agent, selected: boolean, clock: number) {
    const p = this.screenPosition(a);
    const v = this.views.get(a.id)!;
    const help = a.state === 'Assistance required';
    const crouched = a.state === 'Taking protective action';
    const r = AGENT_RADIUS * (crouched ? 0.85 : 1);
    c.save();
    c.translate(p.x, p.y);
    if (help) {
      const pulse = (clock * 0.8) % 1;
      c.strokeStyle = `rgba(245,158,11,${1 - pulse})`;
      c.lineWidth = 0.06;
      c.beginPath();
      c.arc(0, 0, r + pulse * 0.7, 0, Math.PI * 2);
      c.stroke();
    }
    if (selected) {
      c.strokeStyle = '#ffffff';
      c.lineWidth = 0.075;
      c.beginPath();
      c.arc(0, 0, r + 0.17, 0, Math.PI * 2);
      c.stroke();
      c.strokeStyle = 'rgba(56,189,248,0.55)';
      c.lineWidth = 0.14;
      c.beginPath();
      c.arc(0, 0, r + 0.28, 0, Math.PI * 2);
      c.stroke();
    }
    c.save();
    c.rotate(v.heading);
    if (a.state === 'Evacuating' && !selected) {
      c.fillStyle = 'rgba(34,197,94,0.95)';
      c.strokeStyle = 'rgba(10,40,20,0.5)';
      c.lineWidth = 0.02;
      c.beginPath();
      c.moveTo(r + 0.34, 0);
      c.lineTo(r + 0.1, -0.15);
      c.lineTo(r + 0.1, 0.15);
      c.closePath();
      c.fill();
      c.stroke();
    }
    // Shoulders, then head, as seen from above.
    c.fillStyle = 'rgba(20,24,30,0.3)';
    c.beginPath();
    c.ellipse(0.03, 0.05, r * 0.8, r * 1.1, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#0b84bd';
    c.beginPath();
    c.ellipse(0, 0, r * 0.68, r * 1.08, 0, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#0a3c55';
    c.lineWidth = 0.03;
    c.stroke();
    c.fillStyle = COLOR.occupant;
    c.beginPath();
    c.arc(0.02, 0, r * 0.68, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.restore();

    if (help || crouched) {
      c.fillStyle = COLOR.warning;
      c.beginPath();
      c.arc(r * 0.95, -r * 0.95, 0.15, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#1b1204';
      c.font = '800 0.23px "Inter Variable", system-ui, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('!', r * 0.95, -r * 0.94);
    }
    const label = a.id;
    c.font = '700 0.25px "JetBrains Mono Variable", ui-monospace, monospace';
    const w = c.measureText(label).width + 0.16;
    const y = -(r + (selected ? 0.58 : 0.33));
    c.fillStyle = selected ? '#ffffff' : 'rgba(17,19,24,0.82)';
    c.beginPath();
    c.roundRect(-w / 2, y - 0.17, w, 0.34, 0.06);
    c.fill();
    c.fillStyle = selected ? '#111318' : '#e8f7ff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(label, 0, y + 0.015);
    c.restore();
  }

  /** Occupant under a world point on a floor, or null. */
  hit(sim: Simulation, floor: FloorId, p: Point, reach: number): string | null {
    let found: string | null = null;
    let best = Math.max(reach, AGENT_RADIUS * 1.6);
    for (const a of sim.agents) {
      if (a.floor !== floor) continue;
      const q = this.screenPosition(a);
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < best) { best = d; found = a.id; }
    }
    return found;
  }
}

export const routeVia = (r: Candidate) => (r.staircase ? `Staircase ${r.staircase}, Exit ${r.exit}` : `Exit ${r.exit}`);
