import { useEffect, useRef } from 'react';
import type { Simulation } from '../simulation/engine';
import { conditionsText } from './Conditions';
import { STRATEGIES } from './Header';
import { clock } from './format';

interface Props { sim: Simulation; onReplay: () => void; onScenario: () => void; onClose: () => void }

export function ResultsModal({ sim, onReplay, onScenario, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const r = sim.results;
  const name = sim.scenario === 'fire' ? 'Fire' : 'Earthquake';
  return (
    <dialog className="results" ref={ref} onCancel={onClose} aria-labelledby="results-title">
      <h2 id="results-title">{name} scenario results</h2>
      <p className="headline">
        <b>{r.evacuated}</b> of {r.total} occupants evacuated
        {r.assistance > 0 && <span>, {r.assistance} requiring assistance</span>}
      </p>
      <dl>
        <div><dt>Routing method</dt><dd className="words">{STRATEGIES.find((s) => s.id === sim.strategy)!.label}</dd></div>
        <div><dt>Conditions</dt><dd className="words">{conditionsText(sim)}</dd></div>
        <div><dt>Total occupants</dt><dd>{r.total}</dd></div>
        <div><dt>Successfully evacuated</dt><dd>{r.evacuated}</dd></div>
        <div><dt>Requiring assistance</dt><dd>{r.assistance}</dd></div>
        <div><dt>Total evacuation time</dt><dd>{clock(r.evacuationTime)}</dd></div>
        <div><dt>Average time to safety</dt><dd>{r.evacuated ? `${r.meanTime.toFixed(1)} s` : 'n/a'}</dd></div>
        <div><dt>Time lost queueing, all occupants</dt><dd>{r.queuedSeconds.toFixed(1)} s</dd></div>
        <div><dt>Route recalculations</dt><dd>{r.recalculations}</dd></div>
        <div><dt>Changes of route</dt><dd>{r.routeChanges}</dd></div>
      </dl>
      <h3>Exit distribution</h3>
      <ul className="exits">
        {(['A', 'B'] as const).map((s) => (
          <li key={s}>
            <span>Exit {s}</span>
            <span className="bar"><i style={{ width: `${(r.exits[s] / r.total) * 100}%` }} /></span>
            <b>{r.exits[s]}</b>
          </li>
        ))}
      </ul>
      <div className="dialog-actions">
        <button className="btn primary" onClick={onReplay} autoFocus>Replay</button>
        <button className="btn" onClick={onScenario}>Choose scenario</button>
        <button className="btn quiet" onClick={onClose}>Close</button>
      </div>
    </dialog>
  );
}
