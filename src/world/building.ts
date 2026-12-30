/**
 * Unified building model. Units are metres, x to the right, y down.
 *
 * The plan has two-fold rotational symmetry: Apartment A plus Tower A are
 * authored once, and Apartment B plus Tower B are the same geometry rotated by
 * 180 degrees about the plan centre. Rendering, collision checks and the
 * navigation graph all read from this one module.
 */
export type FloorId = 1 | 2;
export type Side = 'A' | 'B';
export interface Point { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number }

export type RoomKind =
  | 'bedroom' | 'living' | 'kitchen' | 'bathroom' | 'hall'
  | 'corridor' | 'stairs' | 'lobby' | 'outdoor';

export interface Room {
  id: string;
  name: string;
  floor: FloorId;
  kind: RoomKind;
  apartment: Side | null;
  rect: Rect;
}

export interface Opening {
  id: string;
  floor: FloorId;
  kind: 'door' | 'cased' | 'exit' | 'window';
  /** Orientation of the wall that holds the opening. */
  axis: 'h' | 'v';
  x: number;
  y: number;
  width: number;
  thickness: number;
  /** Side of the wall a door leaf swings towards, and which jamb it hangs from. */
  swing: 1 | -1;
  hinge: 1 | -1;
}

export interface Wall { floor: FloorId; rect: Rect; exterior: boolean }

export type FurnitureKind =
  | 'bed' | 'sideTable' | 'wardrobe' | 'desk' | 'chair' | 'rug' | 'sofa' | 'armchair'
  | 'coffeeTable' | 'tv' | 'bookshelf' | 'plant' | 'diningTable' | 'roundTable' | 'counter'
  | 'sink' | 'hob' | 'fridge' | 'cabinet' | 'bench' | 'tub' | 'shower' | 'toilet' | 'basin' | 'washer';

export type Tone = 'sage' | 'stone' | 'sand' | 'walnut' | 'oak' | 'white';

export interface Furniture {
  kind: FurnitureKind;
  floor: FloorId;
  rect: Rect;
  /** Degrees clockwise. 0 means the back of the item faces north. */
  facing: 0 | 90 | 180 | 270;
  tone: Tone;
  solid: boolean;
}

export interface NavNode extends Point { id: string; floor: FloorId; label: string }

export interface NavEdge {
  id: string;
  a: string;
  b: string;
  /** Polyline from a to b, including both ends. */
  points: Point[];
  length: number;
  kind: 'walk' | 'stairs';
  staircase: Side | null;
  /** Seconds a 1.3 m/s walker needs to clear a staircase. */
  duration: number | null;
  /** Hazard zones (room ids) that the edge passes through. */
  zones: string[];
  /** Zones at the midpoint. Fire there makes the edge impassable. */
  core: string[];
}

export interface Staircase { side: Side; name: string; rect: Rect; head: string; foot: string; edge: string }

export const PLAN = { width: 26, height: 19.6 };
export const REFERENCE_SPEED = 1.3;
export const STAIR_DURATION = 8;
export const FLOORS: FloorId[] = [1, 2];

const EXTERIOR = 0.3;
const INTERIOR = 0.16;

const other = (side: Side): Side => (side === 'A' ? 'B' : 'A');
const turnPoint = (p: Point): Point => ({ x: PLAN.width - p.x, y: PLAN.height - p.y });
const turnRect = (r: Rect): Rect => ({ x: PLAN.width - r.x - r.w, y: PLAN.height - r.y - r.h, w: r.w, h: r.h });
const place = (side: Side, r: Rect) => (side === 'A' ? r : turnRect(r));
const placePoint = (side: Side, p: Point) => (side === 'A' ? p : turnPoint(p));

/* ------------------------------------------------------------------ rooms */

function buildRooms(): Room[] {
  const rooms: Room[] = [];
  for (const floor of FLOORS) {
    for (const side of ['A', 'B'] as Side[]) {
      const add = (key: string, name: string, kind: RoomKind, rect: Rect, apartment: Side | null) =>
        rooms.push({ id: `F${floor}-${key}`, name, floor, kind, rect: place(side, rect), apartment });
      const apt = `Apt ${side}`;
      add(`${side}-living`, `${apt} living room`, 'living', { x: 4, y: 0, w: 6.5, h: 8.6 }, side);
      add(`${side}-kitchen`, `${apt} kitchen`, 'kitchen', { x: 10.5, y: 0, w: 5.5, h: 5.6 }, side);
      add(`${side}-bedroom`, `${apt} bedroom`, 'bedroom', { x: 16, y: 0, w: 6, h: 5.6 }, side);
      add(`${side}-hall`, `${apt} hallway`, 'hall', { x: 10.5, y: 5.6, w: 7, h: 3 }, side);
      add(`${side}-bathroom`, `${apt} bathroom`, 'bathroom', { x: 17.5, y: 5.6, w: 4.5, h: 3 }, side);
      add(`stairs-${side}`, `Staircase ${side}`, 'stairs', { x: 0, y: 5, w: 4, h: 3.4 }, null);
      add(`lobby-${side}`, floor === 1 ? `Exit lobby ${side}` : `Stair landing ${side}`, 'lobby',
        { x: 0, y: 8.4, w: 4, h: 6.2 }, null);
      add(`corridor-${side === 'A' ? 'W' : 'E'}`, `${side === 'A' ? 'West' : 'East'} corridor`,
        'corridor', { x: 4, y: 8.6, w: 6, h: 2.4 }, null);
      if (floor === 1) {
        add(`outside-${side}`, `Safe zone ${side}`, 'outdoor', { x: 0, y: 14.6, w: 4, h: 5 }, null);
      }
    }
    rooms.push({
      id: `F${floor}-corridor-M`, name: 'Central corridor', floor, kind: 'corridor',
      apartment: null, rect: { x: 10, y: 8.6, w: 6, h: 2.4 },
    });
  }
  return rooms;
}

export const ROOMS: Room[] = buildRooms();
export const ROOM_BY_ID: Record<string, Room> = Object.fromEntries(ROOMS.map((r) => [r.id, r]));

/** Room name with its floor, for logs and status text. */
export const zoneLabel = (id: string) => `${ROOM_BY_ID[id].name}, F${ROOM_BY_ID[id].floor}`;

export function roomAt(floor: FloorId, p: Point): Room | null {
  for (const r of ROOMS) {
    if (r.floor !== floor) continue;
    if (p.x >= r.rect.x && p.x <= r.rect.x + r.rect.w && p.y >= r.rect.y && p.y <= r.rect.y + r.rect.h) return r;
  }
  return null;
}

/* ------------------------------------------------------- walls and openings */

interface WallSpec {
  from: [number, number];
  to: [number, number];
  exterior: boolean;
  openings: { at: number; width: number; kind: Opening['kind']; swing?: 1 | -1; hinge?: 1 | -1; floors?: FloorId[] }[];
}

const HALF_WALLS: WallSpec[] = [
  { from: [4, 0], to: [22, 0], exterior: true, openings: [
    { at: 7.2, width: 3, kind: 'window' }, { at: 13, width: 2.2, kind: 'window' }, { at: 18.8, width: 2.4, kind: 'window' }] },
  { from: [4, 0], to: [4, 8.6], exterior: true, openings: [{ at: 3, width: 2.2, kind: 'window' }] },
  { from: [22, 0], to: [22, 8.6], exterior: true, openings: [] },
  { from: [4, 8.6], to: [22, 8.6], exterior: true, openings: [{ at: 13.5, width: 1.1, kind: 'door', swing: -1, hinge: -1 }] },
  { from: [10.5, 0], to: [10.5, 8.6], exterior: false, openings: [{ at: 7.1, width: 1.4, kind: 'cased' }] },
  { from: [16, 0], to: [16, 5.6], exterior: false, openings: [] },
  { from: [10.5, 5.6], to: [22, 5.6], exterior: false, openings: [
    { at: 13.5, width: 1.4, kind: 'cased' }, { at: 16.75, width: 1, kind: 'door', swing: -1, hinge: 1 }] },
  { from: [17.5, 5.6], to: [17.5, 8.6], exterior: false, openings: [{ at: 7.1, width: 1, kind: 'door', swing: 1, hinge: -1 }] },
  { from: [0, 5], to: [0, 14.6], exterior: true, openings: [{ at: 11.4, width: 2.2, kind: 'window' }] },
  { from: [0, 5], to: [4, 5], exterior: true, openings: [] },
  { from: [0, 14.6], to: [4, 14.6], exterior: true, openings: [
    { at: 2, width: 1.6, kind: 'exit', floors: [1] }, { at: 2, width: 1.8, kind: 'window', floors: [2] }] },
];

function buildWalls(): { walls: Wall[]; openings: Opening[] } {
  const walls: Wall[] = [];
  const openings: Opening[] = [];
  for (const floor of FLOORS) {
    for (const side of ['A', 'B'] as Side[]) {
      HALF_WALLS.forEach((spec, index) => {
        const thickness = spec.exterior ? EXTERIOR : INTERIOR;
        const horizontal = spec.from[1] === spec.to[1];
        const start = horizontal ? spec.from[0] : spec.from[1];
        const end = horizontal ? spec.to[0] : spec.to[1];
        const across = horizontal ? spec.from[1] : spec.from[0];
        const cuts = spec.openings
          .filter((o) => !o.floors || o.floors.includes(floor))
          .sort((a, b) => a.at - b.at);
        const push = (s: number, e: number) => {
          if (e - s < 0.01) return;
          const rect = horizontal
            ? { x: s, y: across - thickness / 2, w: e - s, h: thickness }
            : { x: across - thickness / 2, y: s, w: thickness, h: e - s };
          walls.push({ floor, rect: place(side, rect), exterior: spec.exterior });
        };
        let cursor = start - thickness / 2;
        for (const cut of cuts) {
          const centre = placePoint(side, horizontal ? { x: cut.at, y: across } : { x: across, y: cut.at });
          const flip = side === 'A' ? 1 : -1;
          openings.push({
            id: `F${floor}-${side}-w${index}-${cut.at}`, floor, kind: cut.kind,
            axis: horizontal ? 'h' : 'v', x: centre.x, y: centre.y, width: cut.width, thickness,
            swing: ((cut.swing ?? 1) * flip) as 1 | -1, hinge: ((cut.hinge ?? 1) * flip) as 1 | -1,
          });
          // Windows are glazed wall, so they stay solid for collision purposes.
          if (cut.kind === 'window') continue;
          push(cursor, cut.at - cut.width / 2);
          cursor = cut.at + cut.width / 2;
        }
        push(cursor, end + thickness / 2);
      });
    }
  }
  return { walls, openings };
}

const built = buildWalls();
export const WALLS = built.walls;
export const OPENINGS = built.openings;

/* -------------------------------------------------------------- furniture */

type Item = [FurnitureKind, number, number, number, number, (0 | 90 | 180 | 270)?, Tone?];

/** Items below never block movement: they lie flat or form part of a counter. */
const FLAT: FurnitureKind[] = ['rug', 'sink', 'hob'];

const BASE_ITEMS: Item[] = [
  // Hallway
  ['rug', 11.2, 6.65, 5.9, 0.9, 0, 'sand'],
  ['cabinet', 11, 5.72, 1.4, 0.4, 0, 'oak'],
  ['cabinet', 14.6, 5.72, 1.3, 0.4, 0, 'walnut'],
  // Bathroom
  ['basin', 18.7, 5.7, 1.4, 0.55, 0, 'white'],
  ['toilet', 19.4, 7.62, 0.55, 0.8, 180, 'white'],
  ['washer', 17.95, 7.8, 0.65, 0.62, 180, 'white'],
];

const LAYOUTS: Item[][] = [
  [
    ...BASE_ITEMS,
    ['bench', 15, 8, 1.5, 0.42, 180, 'sage'],
    ['tub', 20.75, 5.85, 0.95, 2.45, 0, 'white'],
    // Living room
    ['rug', 4.9, 1.1, 3.7, 3.7, 0, 'stone'],
    ['sofa', 4.25, 1.5, 1.05, 2.9, 270, 'sage'],
    ['coffeeTable', 6.2, 2.2, 0.8, 1.5, 0, 'oak'],
    ['armchair', 6.1, 0.3, 0.95, 0.9, 0, 'sand'],
    ['tv', 9.95, 1.7, 0.4, 2.2, 90, 'walnut'],
    ['sideTable', 4.35, 0.75, 0.5, 0.5, 0, 'oak'],
    ['roundTable', 5.5, 6, 1.2, 1.2, 0, 'oak'],
    ['chair', 5.85, 5.4, 0.5, 0.5, 0, 'sage'],
    ['chair', 5.85, 7.3, 0.5, 0.5, 180, 'sage'],
    ['bookshelf', 7.3, 8.05, 1.9, 0.36, 180, 'walnut'],
    ['plant', 4.25, 7.6, 0.75, 0.75, 0, 'sage'],
    ['plant', 9.6, 0.3, 0.65, 0.65, 0, 'sage'],
    // Kitchen
    ['counter', 10.62, 0.18, 4.4, 0.65, 0, 'stone'],
    ['counter', 10.62, 0.83, 0.65, 2.3, 270, 'stone'],
    ['sink', 12.6, 0.24, 0.85, 0.5, 0, 'white'],
    ['hob', 10.68, 1.5, 0.52, 0.75, 270, 'stone'],
    ['fridge', 15.1, 0.18, 0.78, 0.75, 0, 'white'],
    ['diningTable', 12.3, 2.1, 1.8, 0.95, 0, 'oak'],
    ['chair', 12.5, 1.6, 0.48, 0.48, 0, 'sand'],
    ['chair', 13.4, 1.6, 0.48, 0.48, 0, 'sand'],
    ['chair', 12.5, 3.07, 0.48, 0.48, 180, 'sand'],
    ['chair', 13.4, 3.07, 0.48, 0.48, 180, 'sand'],
    // Bedroom
    ['rug', 18.7, 0.85, 2.4, 2.6, 0, 'sand'],
    ['bed', 19.55, 1.15, 2.25, 1.95, 90, 'sage'],
    ['sideTable', 21.25, 0.5, 0.52, 0.52, 90, 'oak'],
    ['sideTable', 21.25, 3.25, 0.52, 0.52, 90, 'oak'],
    ['wardrobe', 16.12, 0.5, 0.65, 2.8, 270, 'walnut'],
    ['desk', 19.4, 4.8, 1.7, 0.66, 180, 'oak'],
    ['chair', 20, 4.3, 0.5, 0.5, 0, 'stone'],
  ],
  [
    ...BASE_ITEMS,
    ['plant', 14.85, 7.85, 0.6, 0.6, 0, 'sage'],
    ['shower', 20.35, 5.75, 1.45, 1.45, 90, 'white'],
    // Living room
    ['rug', 4.9, 0.9, 4, 3.4, 0, 'sand'],
    ['sofa', 5.2, 0.3, 2.9, 1.05, 0, 'stone'],
    ['armchair', 4.3, 2.1, 0.9, 0.95, 270, 'sage'],
    ['coffeeTable', 5.95, 2, 1.4, 0.8, 0, 'walnut'],
    ['sideTable', 8.3, 0.4, 0.5, 0.5, 0, 'walnut'],
    ['bookshelf', 4.25, 4.5, 0.38, 2.2, 270, 'oak'],
    ['plant', 4.25, 7.6, 0.75, 0.75, 0, 'sage'],
    ['desk', 5.5, 7.7, 1.9, 0.7, 180, 'oak'],
    ['chair', 6.2, 7.15, 0.5, 0.5, 0, 'stone'],
    ['tv', 10, 1.6, 0.36, 1.8, 90, 'oak'],
    ['plant', 9.65, 0.35, 0.6, 0.6, 0, 'sage'],
    // Kitchen
    ['counter', 10.62, 0.18, 4.4, 0.65, 0, 'sand'],
    ['sink', 11.2, 0.24, 0.85, 0.5, 0, 'white'],
    ['hob', 13.4, 0.24, 0.8, 0.52, 0, 'stone'],
    ['fridge', 15.1, 0.18, 0.78, 0.75, 0, 'white'],
    ['roundTable', 11.7, 2.3, 1.3, 1.3, 0, 'walnut'],
    ['chair', 12.1, 1.75, 0.48, 0.48, 0, 'sage'],
    ['chair', 12.1, 3.67, 0.48, 0.48, 180, 'sage'],
    ['chair', 11.1, 2.7, 0.48, 0.48, 270, 'sage'],
    ['cabinet', 10.62, 4.1, 0.42, 1.2, 270, 'walnut'],
    // Bedroom
    ['rug', 18.3, 1.5, 3, 2, 0, 'stone'],
    ['bed', 18.85, 0.25, 1.95, 2.25, 0, 'stone'],
    ['sideTable', 18.2, 0.3, 0.52, 0.52, 0, 'walnut'],
    ['sideTable', 20.92, 0.3, 0.52, 0.52, 0, 'walnut'],
    ['wardrobe', 16.12, 0.5, 0.65, 2.8, 270, 'oak'],
    ['cabinet', 21.3, 3.2, 0.5, 1.7, 90, 'oak'],
    ['plant', 21.1, 4.95, 0.55, 0.55, 0, 'sage'],
  ],
];

/** Which layout each apartment uses, so neighbouring homes do not look cloned. */
const LAYOUT_OF: Record<string, number> = { '1A': 0, '1B': 1, '2A': 1, '2B': 0 };

export const FURNITURE: Furniture[] = FLOORS.flatMap((floor) =>
  (['A', 'B'] as Side[]).flatMap((side) => {
    const home = LAYOUTS[LAYOUT_OF[`${floor}${side}`]];
    const lobby: Item[] = floor === 1
      ? [['plant', 0.3, 13.6, 0.7, 0.7, 0, 'sage'], ['plant', 3.05, 13.6, 0.7, 0.7, 0, 'sage']]
      : [['bench', 1.2, 13.9, 1.6, 0.45, 180, 'stone'], ['plant', 0.3, 13.65, 0.7, 0.7, 0, 'sage'],
        ['plant', 3.05, 13.65, 0.7, 0.7, 0, 'sage']];
    return [...home, ...lobby].map(([kind, x, y, w, h, facing = 0, tone = 'oak']): Furniture => ({
      kind, floor, tone, solid: !FLAT.includes(kind),
      rect: place(side, { x, y, w, h }),
      facing: (side === 'A' ? facing : (facing + 180) % 360) as Furniture['facing'],
    }));
  }),
);

/** Handrail that separates the two flights of a staircase. */
const RAIL: Rect = { x: 1.94, y: 6.4, w: 0.12, h: 1.9 };
export const RAILS = FLOORS.flatMap((floor) =>
  (['A', 'B'] as Side[]).map((side) => ({ floor, rect: place(side, RAIL) })));

/** Everything a walking occupant has to stay clear of. */
export const OBSTACLES: { floor: FloorId; rect: Rect }[] = [
  ...WALLS, ...RAILS, ...FURNITURE.filter((f) => f.solid),
];

/* ------------------------------------------------------- navigation graph */

export const NODES: Record<string, NavNode> = {};
export const EDGES: Record<string, NavEdge> = {};
export const ADJACENCY: Record<string, { edge: string; to: string }[]> = {};

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function addNode(id: string, floor: FloorId, p: Point, label: string) {
  NODES[id] = { id, floor, x: p.x, y: p.y, label };
  ADJACENCY[id] = [];
}

function addEdge(a: string, b: string, stairs?: { side: Side; via: Point[] }) {
  const points: Point[] = [{ x: NODES[a].x, y: NODES[a].y }, ...(stairs?.via ?? []), { x: NODES[b].x, y: NODES[b].y }];
  let length = 0;
  const zones = new Set<string>();
  const core = new Set<string>();
  for (let i = 1; i < points.length; i++) {
    length += distance(points[i - 1], points[i]);
    for (const t of [0.1, 0.5, 0.9]) {
      const p = { x: points[i - 1].x + (points[i].x - points[i - 1].x) * t, y: points[i - 1].y + (points[i].y - points[i - 1].y) * t };
      for (const floor of new Set([NODES[a].floor, NODES[b].floor])) {
        const room = roomAt(floor, p);
        if (room && (!stairs || room.kind === 'stairs')) {
          zones.add(room.id);
          if (t === 0.5) core.add(room.id);
        }
      }
    }
  }
  const id = `${a}~${b}`;
  EDGES[id] = {
    id, a, b, points, length, zones: [...zones], core: [...core],
    kind: stairs ? 'stairs' : 'walk', staircase: stairs?.side ?? null, duration: stairs ? STAIR_DURATION : null,
  };
  ADJACENCY[a].push({ edge: id, to: b });
  ADJACENCY[b].push({ edge: id, to: a });
}

function buildGraph() {
  for (const floor of FLOORS) {
    const f = `F${floor}`;
    for (const side of ['A', 'B'] as Side[]) {
      const wing = side === 'A' ? 'W' : 'E';
      const node = (key: string, x: number, y: number, label: string) =>
        addNode(`${f}-${key}`, floor, placePoint(side, { x, y }), label);
      const link = (...keys: string[]) => {
        for (let i = 1; i < keys.length; i++) addEdge(`${f}-${keys[i - 1]}`, `${f}-${keys[i]}`);
      };
      node(`${side}-bed`, 18.2, 4.3, `Apt ${side} bedroom`);
      node(`${side}-bed-in`, 16.75, 4.75, `Apt ${side} bedroom`);
      node(`${side}-bed-door`, 16.75, 5.6, `Apt ${side} bedroom door`);
      node(`${side}-hall-far`, 16.75, 7.1, `Apt ${side} hallway`);
      node(`${side}-bath-door`, 17.5, 7.1, `Apt ${side} bathroom door`);
      node(`${side}-bath`, 18.7, 7.1, `Apt ${side} bathroom`);
      node(`${side}-hall`, 13.5, 7.1, `Apt ${side} hallway`);
      node(`${side}-kitchen-door`, 13.5, 5.6, `Apt ${side} kitchen door`);
      node(`${side}-kitchen-in`, 13.5, 4.6, `Apt ${side} kitchen`);
      node(`${side}-kitchen`, 15.1, 3.4, `Apt ${side} kitchen`);
      node(`${side}-living-door`, 10.5, 7.1, `Apt ${side} living room door`);
      node(`${side}-living-in`, 9.4, 7.1, `Apt ${side} living room`);
      node(`${side}-living`, 8.6, 3.4, `Apt ${side} living room`);
      node(`${side}-living-2`, 7.9, 5.7, `Apt ${side} living room`);
      node(`${side}-entrance`, 13.5, 8.6, `Apt ${side} entrance`);
      node(`corridor-${side}`, 13.5, 9.8, 'Corridor junction');
      node(`corridor-${wing}1`, 8, 9.8, `Corridor ${side === 'A' ? 'west' : 'east'}`);
      node(`corridor-${wing}2`, 4.9, 9.8, `Corridor ${side === 'A' ? 'west' : 'east'} end`);
      node(`lobby-${side}`, floor === 2 ? 2.9 : 2, 9.8, floor === 1 ? `Exit lobby ${side}` : `Stair landing ${side}`);
      node(`stair-${side}`, floor === 2 ? 2.9 : 1.1, 8.75, `Staircase ${side} ${floor === 2 ? 'entrance' : 'foot'}`);
      link(`${side}-bed`, `${side}-bed-in`, `${side}-bed-door`, `${side}-hall-far`, `${side}-hall`,
        `${side}-entrance`, `corridor-${side}`);
      link(`${side}-bath`, `${side}-bath-door`, `${side}-hall-far`);
      link(`${side}-kitchen`, `${side}-kitchen-in`, `${side}-kitchen-door`, `${side}-hall`);
      link(`${side}-living`, `${side}-living-in`, `${side}-living-door`, `${side}-hall`);
      link(`${side}-living-2`, `${side}-living-in`);
      link(`corridor-${wing}1`, `corridor-${wing}2`, `lobby-${side}`, `stair-${side}`);
      if (floor === 1) {
        node(`exit-${side}`, 2, 14.6, `Exit ${side}`);
        node(`safe-${side}`, 2, 16.6, `Safe zone ${side}`);
        link(`lobby-${side}`, `exit-${side}`, `safe-${side}`);
      }
    }
    // B's door sits west of A's door, so the corridor runs W1, B, A, E1.
    addEdge(`${f}-corridor-W1`, `${f}-corridor-B`);
    addEdge(`${f}-corridor-B`, `${f}-corridor-A`);
    addEdge(`${f}-corridor-A`, `${f}-corridor-E1`);
  }
  for (const side of ['A', 'B'] as Side[]) {
    addEdge(`F2-stair-${side}`, `F1-stair-${side}`, {
      side, via: [placePoint(side, { x: 2.9, y: 5.75 }), placePoint(side, { x: 1.1, y: 5.75 })],
    });
  }
}
buildGraph();

export const STAIRCASES: Record<Side, Staircase> = Object.fromEntries((['A', 'B'] as Side[]).map((side) => [side, {
  side, name: `Staircase ${side}`, rect: place(side, { x: 0.15, y: 5.15, w: 3.7, h: 3.2 }),
  head: `F2-stair-${side}`, foot: `F1-stair-${side}`, edge: `F2-stair-${side}~F1-stair-${side}`,
}])) as Record<Side, Staircase>;

export const SAFE_NODE: Record<Side, string> = { A: 'F1-safe-A', B: 'F1-safe-B' };

/** Where evacuated occupants wait once they reach the safe zone. */
export function assemblySlot(side: Side, index: number): Point {
  return placePoint(side, { x: 0.75 + (index % 4) * 0.8, y: 17.2 + Math.floor(index / 4) * 0.75 });
}

/** Position at distance s along an edge, travelling from node `from`. */
export function pointOnEdge(edge: NavEdge, from: string, s: number): { p: Point; heading: number } {
  const pts = edge.a === from ? edge.points : [...edge.points].reverse();
  let left = Math.max(0, Math.min(edge.length, s));
  for (let i = 1; i < pts.length; i++) {
    const d = distance(pts[i - 1], pts[i]);
    if (left <= d || i === pts.length - 1) {
      const t = d === 0 ? 1 : Math.min(1, left / d);
      return {
        p: { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t },
        heading: Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x),
      };
    }
    left -= d;
  }
  return { p: pts[0], heading: 0 };
}

export const oppositeSide = other;

/* --------------------------------------------------------------- occupants */

export interface OccupantSpec { id: string; start: string; speed: number; reaction: number }

export const OCCUPANTS: OccupantSpec[] = [
  { id: 'A01', start: 'F1-A-bed', speed: 1.32, reaction: 2.4 },
  { id: 'A02', start: 'F1-A-living', speed: 1.25, reaction: 1.8 },
  { id: 'A03', start: 'F1-A-kitchen', speed: 1.4, reaction: 1.4 },
  { id: 'A04', start: 'F1-B-bed', speed: 1.36, reaction: 1.6 },
  { id: 'A05', start: 'F1-B-kitchen', speed: 1.22, reaction: 1.2 },
  { id: 'A06', start: 'F2-A-bed', speed: 1.28, reaction: 2.8 },
  { id: 'A07', start: 'F2-A-living-2', speed: 1.38, reaction: 2.2 },
  { id: 'A08', start: 'F2-B-bed', speed: 1.18, reaction: 3 },
  { id: 'A09', start: 'F2-B-living', speed: 1.34, reaction: 2 },
  { id: 'A10', start: 'F2-B-kitchen', speed: 1.26, reaction: 2.6 },
];
