import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { Camera } from '../rendering/camera';
import { Renderer } from '../rendering/renderer';
import type { Simulation } from '../simulation/engine';
import { FLOORS, type FloorId } from '../world/building';
import { Icon } from './icons';

interface Props {
  sim: Simulation;
  camera: Camera;
  selected: string;
  speed: number;
  onSelect: (id: string) => void;
  onFloor: (f: FloorId) => void;
  /** Called about ten times a second so the panels can re-read the simulation. */
  onFrame: () => void;
  onCamera: () => void;
}

const UI_PERIOD = 0.1;

export function Viewport({ sim, camera, selected, speed, onSelect, onFloor, onFrame, onCamera }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [renderer] = useState(() => new Renderer());
  const live = useRef({ selected, speed, onFrame });
  live.current = { selected, speed, onFrame };
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  useEffect(() => {
    const el = canvas.current!;
    const c = el.getContext('2d')!;
    let dpr = 1;
    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const { width, height } = box.current!.getBoundingClientRect();
      el.width = Math.round(width * dpr);
      el.height = Math.round(height * dpr);
      camera.resize(width, height);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(box.current!);
    resize();
    document.fonts?.load('600 16px "Inter Variable"').then(() => renderer.invalidate()).catch(() => undefined);

    let last = performance.now();
    let clock = 0;
    let sinceUi = 0;
    let floor = sim.agents.find((a) => a.id === live.current.selected)!.floor;
    let followed = live.current.selected;
    let raf = requestAnimationFrame(function frame(now) {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { selected: id, speed: rate, onFrame: notify } = live.current;
      const wasRunning = sim.status === 'running';
      const alpha = sim.advance(dt, rate);
      // Drifting arrows and light pulses hold still while paused.
      if (sim.status !== 'paused') clock += dt;

      const agent = sim.agents.find((a) => a.id === id)!;
      if (agent.floor !== floor || followed !== id) {
        if (camera.mode === 'follow') camera.floor = agent.floor;
        floor = agent.floor;
        followed = id;
      }
      camera.update(dt, camera.mode === 'follow' ? renderer.screenPosition(agent) : null);
      renderer.draw(c, dpr, camera, sim, id, alpha, dt, clock);

      sinceUi += dt;
      if (wasRunning && (sinceUi >= UI_PERIOD || sim.status !== 'running')) { sinceUi = 0; notify(); }
      raf = requestAnimationFrame(frame);
    });

    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      camera.zoomBy(Math.exp(-e.deltaY * 0.0015), { x: e.clientX - r.left, y: e.clientY - r.top });
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      el.removeEventListener('wheel', wheel);
    };
  }, [sim, camera, renderer]);

  const local = (e: PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const pick = (e: PointerEvent) =>
    renderer.hit(sim, camera.floor, camera.toWorld(local(e)), 16 / camera.scale);

  return (
    <section className="viewport" ref={box} aria-label="Building simulation">
      <canvas ref={canvas} aria-label={`Floor plan of floor ${camera.floor}`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, moved: false };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) { e.currentTarget.style.cursor = pick(e) ? 'pointer' : 'grab'; return; }
          const dx = e.clientX - d.x;
          const dy = e.clientY - d.y;
          if (!d.moved && Math.hypot(dx, dy) < 4) return;
          const wasFollowing = camera.mode === 'follow';
          d.moved = true;
          d.x = e.clientX;
          d.y = e.clientY;
          e.currentTarget.style.cursor = 'grabbing';
          camera.pan(dx, dy);
          if (wasFollowing) onCamera();
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          e.currentTarget.style.cursor = 'grab';
          if (d && !d.moved) {
            const id = pick(e);
            if (id) onSelect(id);
          }
        }}
        onPointerCancel={() => { drag.current = null; }} />

      <div className="overlay top-left segmented" role="radiogroup" aria-label="Floor">
        {FLOORS.map((f) => (
          <button key={f} role="radio" aria-checked={camera.floor === f} onClick={() => onFloor(f)}>
            Floor 0{f}<span className="count">{sim.agents.filter((a) => a.floor === f && a.state !== 'Evacuated').length}</span>
          </button>
        ))}
      </div>
      <div className="overlay bottom-right tools">
        <button aria-label="Zoom in" title="Zoom in" onClick={() => camera.zoomBy(1.3)}><Icon name="plus" /></button>
        <button aria-label="Zoom out" title="Zoom out" onClick={() => camera.zoomBy(1 / 1.3)}><Icon name="minus" /></button>
        <button aria-label="Reset camera" title="Reset camera" onClick={() => { camera.reset(); onCamera(); }}><Icon name="frame" /></button>
      </div>
      <ul className="overlay legend" aria-label="Legend">
        <li><i className="k occupant" />Occupant</li>
        <li><i className="k chosen" />Selected route</li>
        <li><i className="k rejected" />Blocked route</li>
        <li><i className="k restricted" />Restricted direction</li>
      </ul>
    </section>
  );
}
