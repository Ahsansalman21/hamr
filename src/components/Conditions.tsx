import { useEffect, useRef } from 'react';
import type { Simulation, SimulationOptions } from '../simulation/engine';
import type { FireOrigin } from '../simulation/hazards';

const FIRE_ORIGINS: { id: FireOrigin; label: string }[] = [
  { id: 'ground', label: 'Floor 1, Apt B' },
  { id: 'upper', label: 'Floor 2, Apt A' },
];
/** Same range as the evaluation, so any run seen there can be replayed here. */
const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);
const CAPACITIES = [1, 2, 3];
const DELAYS = [0, 5, 10, 20];

/** Short description of every condition that differs from the scripted scenario. */
export function conditionsText(sim: Simulation): string {
  const parts = [
    sim.scenario === 'fire' && sim.fireOrigin === 'upper' && 'fire on floor 2',
    sim.seed !== null && `variation ${sim.seed}`,
    sim.stairCapacity !== null && `${sim.stairCapacity} per staircase`,
    sim.reportDelay > 0 && `reports ${sim.reportDelay} s late`,
  ].filter(Boolean);
  const text = parts.join(', ');
  return text ? text[0].toUpperCase() + text.slice(1) : 'Standard';
}

interface Props { sim: Simulation; onChange: (options: SimulationOptions) => void }

/** Changing any condition resets the run, because results are only comparable from the start. */
export function Conditions({ sim, onChange }: Props) {
  const ref = useRef<HTMLDetailsElement>(null);
  const changed = conditionsText(sim) !== 'Standard';

  useEffect(() => {
    const close = (e: Event) => {
      const panel = ref.current;
      if (!panel?.open) return;
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !panel.contains(e.target as Node)) panel.open = false;
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, []);

  return (
    <details className="conditions" ref={ref}>
      <summary className="btn" title={conditionsText(sim)}>
        Conditions{changed && <span className="changed" aria-label="changed from standard" />}
      </summary>
      <div className="conditions-panel">
        <label className="field">
          <span>Fire starts in</span>
          <select value={sim.fireOrigin} disabled={sim.scenario !== 'fire'}
            onChange={(e) => onChange({ fireOrigin: e.target.value as FireOrigin })}>
            {FIRE_ORIGINS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Speed and timing</span>
          <select value={sim.seed ?? ''} onChange={(e) => onChange({ seed: e.target.value ? Number(e.target.value) : null })}>
            <option value="">As scripted</option>
            {SEEDS.map((s) => <option key={s} value={s}>Variation {s}</option>)}
          </select>
        </label>
        <label className="field">
          <span>People per staircase</span>
          <select value={sim.stairCapacity ?? ''}
            onChange={(e) => onChange({ stairCapacity: e.target.value ? Number(e.target.value) : null })}>
            <option value="">No limit</option>
            {CAPACITIES.map((c) => <option key={c} value={c}>{c} at a time</option>)}
          </select>
        </label>
        <label className="field">
          <span>Blocked-route reports</span>
          <select value={sim.reportDelay} onChange={(e) => onChange({ reportDelay: Number(e.target.value) })}>
            {DELAYS.map((d) => <option key={d} value={d}>{d ? `${d} s late` : 'Immediate'}</option>)}
          </select>
        </label>
        <button className="btn" disabled={!changed}
          onClick={() => onChange({ fireOrigin: 'ground', seed: null, stairCapacity: null, reportDelay: 0 })}>
          Restore standard
        </button>
      </div>
    </details>
  );
}
