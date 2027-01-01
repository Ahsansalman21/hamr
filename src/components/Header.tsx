import type { RefObject } from 'react';
import type { Strategy } from '../simulation/agents';
import type { Simulation } from '../simulation/engine';
import type { FireOrigin, ScenarioId } from '../simulation/hazards';
import { Icon, Logo } from './icons';

const SCENARIOS: { id: ScenarioId; label: string; icon: 'fire' | 'quake' }[] = [
  { id: 'fire', label: 'Fire', icon: 'fire' },
  { id: 'earthquake', label: 'Earthquake', icon: 'quake' },
];

export const STRATEGIES: { id: Strategy; label: string }[] = [
  { id: 'utility', label: 'HAMR utility' },
  { id: 'shortest', label: 'Shortest path, can reroute' },
  { id: 'fixed', label: 'Shortest path, no rerouting' },
];

const FIRE_ORIGINS: { id: FireOrigin; label: string }[] = [
  { id: 'ground', label: 'Floor 1, Apt B' },
  { id: 'upper', label: 'Floor 2, Apt A' },
];

function emergencyStatus(sim: Simulation): { text: string; tone: string } {
  if (sim.status === 'ready') return { text: 'No active emergency', tone: 'idle' };
  if (sim.status === 'finished') return { text: 'Scenario complete', tone: 'good' };
  const latest = sim.events[sim.events.length - 1]?.text ?? '';
  return { text: latest, tone: sim.hazards.shaking ? 'warn' : 'bad' };
}

interface Props {
  sim: Simulation;
  scenarioRef: RefObject<HTMLDivElement | null>;
  onScenario: (s: ScenarioId) => void;
  onStrategy: (s: Strategy) => void;
  onFireOrigin: (o: FireOrigin) => void;
  onToggle: () => void;
  onReset: () => void;
}

export function Header({ sim, scenarioRef, onScenario, onStrategy, onFireOrigin, onToggle, onReset }: Props) {
  const status = emergencyStatus(sim);
  const label = { ready: 'Start simulation', running: 'Pause', paused: 'Resume', finished: 'Replay' }[sim.status];
  return (
    <header className="header">
      <div className="brand">
        <Logo />
        <div>
          <h1>HAMR</h1>
          <p>Hazard-Aware Multi-Agent Routing</p>
        </div>
      </div>
      <div className="segmented" role="radiogroup" aria-label="Scenario" ref={scenarioRef}>
        {SCENARIOS.map((s) => (
          <button key={s.id} role="radio" aria-checked={sim.scenario === s.id}
            onClick={() => sim.scenario !== s.id && onScenario(s.id)}>
            <Icon name={s.icon} size={15} />{s.label}
          </button>
        ))}
      </div>
      {sim.scenario === 'fire' && (
        <label className="field">
          <span>Starts in</span>
          <select value={sim.fireOrigin} onChange={(e) => onFireOrigin(e.target.value as FireOrigin)}>
            {FIRE_ORIGINS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </label>
      )}
      <label className="field">
        <span>Routing</span>
        <select value={sim.strategy} onChange={(e) => onStrategy(e.target.value as Strategy)}>
          {STRATEGIES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </label>
      <div className={`status ${status.tone}`} role="status">
        <span className="dot" />
        <span className="status-text">{status.text}</span>
      </div>
      <div className="header-actions">
        <button className="btn primary" onClick={onToggle}>
          <Icon name={sim.status === 'running' ? 'pause' : 'play'} size={14} />{label}
        </button>
        <button className="btn" onClick={onReset}><Icon name="reset" size={14} />Reset</button>
      </div>
    </header>
  );
}
