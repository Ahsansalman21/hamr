import type { Speed } from '../App';
import type { Simulation } from '../simulation/engine';
import { clock } from './format';
import { Icon } from './icons';

interface Props {
  sim: Simulation;
  speed: Speed;
  follow: boolean;
  onToggle: () => void;
  onReset: () => void;
  onSpeed: (s: Speed) => void;
  onFollow: (on: boolean) => void;
}

export function BottomBar({ sim, speed, follow, onToggle, onReset, onSpeed, onFollow }: Props) {
  const r = sim.results;
  const running = sim.status === 'running';
  return (
    <footer className="bottom">
      <dl className="metrics">
        <div className={r.evacuated ? 'good' : ''}><dt>Evacuated</dt><dd>{r.evacuated}<small>/{r.total}</small></dd></div>
        <div><dt>Evacuating</dt><dd>{sim.evacuating}</dd></div>
        <div className={r.assistance ? 'bad' : ''}><dt>Need assistance</dt><dd>{r.assistance}</dd></div>
        <div><dt>Recalculations</dt><dd>{r.recalculations}</dd></div>
        <div><dt>Elapsed</dt><dd>{clock(sim.time)}</dd></div>
      </dl>
      <div className="transport">
        <button className="btn icon" onClick={onToggle} aria-label={running ? 'Pause' : 'Play'} title={running ? 'Pause' : 'Play'}>
          <Icon name={running ? 'pause' : 'play'} />
        </button>
        <button className="btn icon" onClick={onReset} aria-label="Reset" title="Reset"><Icon name="reset" /></button>
        <div className="segmented" role="radiogroup" aria-label="Simulation speed">
          {([0.5, 1, 2] as Speed[]).map((s) => (
            <button key={s} role="radio" aria-checked={speed === s} onClick={() => onSpeed(s)}>{s}x</button>
          ))}
        </div>
        <button className="btn toggle" role="switch" aria-checked={follow} onClick={() => onFollow(!follow)}>
          <Icon name="target" size={15} />Follow occupant
        </button>
      </div>
    </footer>
  );
}
