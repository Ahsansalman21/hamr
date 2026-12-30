import { FLOORS, PLAN, type FloorId, type Point } from '../world/building';

export type CameraMode = 'overview' | 'follow';

const MARGIN = 0.9;
const FOLLOW_ZOOM = 2.1;
const MIN_ZOOM = 0.7;
const MAX_ZOOM = 5;

/** View over the plan. `zoom` is relative to the scale that fits the whole floor. */
export class Camera {
  mode: CameraMode = 'overview';
  floor: FloorId = 1;
  x = PLAN.width / 2;
  y = PLAN.height / 2;
  zoom = 1;
  width = 1;
  height = 1;
  /** Opacity of each floor, used to cross-fade when the floor changes. */
  opacity: Record<FloorId, number> = { 1: 1, 2: 0 };
  private target = { x: PLAN.width / 2, y: PLAN.height / 2, zoom: 1 };

  /** Pixels per metre at zoom 1. */
  get fit(): number {
    return Math.min(this.width / (PLAN.width + MARGIN * 2), this.height / (PLAN.height + MARGIN * 2));
  }
  get scale(): number { return this.fit * this.zoom; }

  resize(width: number, height: number) { this.width = Math.max(1, width); this.height = Math.max(1, height); }

  setMode(mode: CameraMode) {
    this.mode = mode;
    if (mode === 'follow') this.target.zoom = Math.max(this.target.zoom, FOLLOW_ZOOM);
  }

  reset() {
    this.mode = 'overview';
    this.target = { x: PLAN.width / 2, y: PLAN.height / 2, zoom: 1 };
  }

  /** Zoom about a screen point, or the viewport centre. */
  zoomBy(factor: number, at?: Point) {
    const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.target.zoom * factor));
    if (at && this.mode === 'overview') {
      const before = this.fit * this.target.zoom;
      const after = this.fit * zoom;
      const dx = at.x - this.width / 2;
      const dy = at.y - this.height / 2;
      this.target.x += dx / before - dx / after;
      this.target.y += dy / before - dy / after;
      this.clamp();
    }
    this.target.zoom = zoom;
  }

  /** Move by a screen-space delta. Applied at once so dragging feels direct. */
  pan(dx: number, dy: number) {
    this.mode = 'overview';
    this.target.x = this.x - dx / this.scale;
    this.target.y = this.y - dy / this.scale;
    this.target.zoom = this.zoom;
    this.clamp();
    this.x = this.target.x;
    this.y = this.target.y;
  }

  private clamp() {
    this.target.x = Math.max(0, Math.min(PLAN.width, this.target.x));
    this.target.y = Math.max(0, Math.min(PLAN.height, this.target.y));
  }

  update(dt: number, follow: Point | null) {
    if (this.mode === 'follow' && follow) {
      this.target.x = follow.x;
      this.target.y = follow.y;
    }
    // Exponential smoothing keeps the feel the same at any frame rate.
    const k = 1 - Math.exp(-dt * 5);
    this.x += (this.target.x - this.x) * k;
    this.y += (this.target.y - this.y) * k;
    this.zoom += (this.target.zoom - this.zoom) * k;
    for (const f of FLOORS) {
      const goal = f === this.floor ? 1 : 0;
      const step = dt / 0.35;
      this.opacity[f] += Math.max(-step, Math.min(step, goal - this.opacity[f]));
    }
  }

  toScreen(p: Point): Point {
    return { x: (p.x - this.x) * this.scale + this.width / 2, y: (p.y - this.y) * this.scale + this.height / 2 };
  }
  toWorld(p: Point): Point {
    return { x: (p.x - this.width / 2) / this.scale + this.x, y: (p.y - this.height / 2) / this.scale + this.y };
  }
}
