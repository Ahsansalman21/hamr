import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BottomBar } from './components/BottomBar';
import { Header } from './components/Header';
import { ResultsModal } from './components/ResultsModal';
import { Sidebar } from './components/Sidebar';
import { Viewport } from './components/Viewport';
import { Camera } from './rendering/camera';
import { Simulation, type SimulationOptions } from './simulation/engine';
import type { ScenarioId } from './simulation/hazards';
import type { FloorId } from './world/building';

export type Speed = 0.5 | 1 | 2;

export default function App() {
  const sim = useMemo(() => new Simulation('fire'), []);
  const camera = useMemo(() => new Camera(), []);
  // The simulation is a plain mutable object. Bumping this counter re-reads it.
  const [, setTick] = useState(0);
  const refresh = useCallback(() => setTick((n) => n + 1), []);
  const [selected, setSelected] = useState('A01');
  const [speed, setSpeed] = useState<Speed>(1);
  const [showResults, setShowResults] = useState(false);
  const scenarioRef = useRef<HTMLDivElement>(null);
  const lastStatus = useRef(sim.status);

  const agent = sim.agents.find((a) => a.id === selected)!;

  const onFrame = useCallback(() => {
    if (sim.status === 'finished' && lastStatus.current !== 'finished') setShowResults(true);
    lastStatus.current = sim.status;
    refresh();
  }, [sim, refresh]);

  const select = (id: string) => {
    setSelected(id);
    const a = sim.agents.find((x) => x.id === id)!;
    camera.floor = a.floor;
  };
  const reset = (scenario?: ScenarioId, options?: SimulationOptions) => {
    if (options) sim.configure(options); else sim.reset(scenario);
    lastStatus.current = sim.status;
    setShowResults(false);
    if (camera.mode === 'follow') camera.floor = sim.agents.find((a) => a.id === selected)!.floor;
    refresh();
  };
  const toggle = () => {
    if (sim.status === 'ready') sim.start();
    else if (sim.status === 'running') sim.pause();
    else if (sim.status === 'paused') sim.resume();
    else { reset(); sim.start(); }
    lastStatus.current = sim.status;
    refresh();
  };
  const setFloor = (floor: FloorId) => {
    // Looking at another floor by hand ends following, otherwise the camera would jump back.
    if (camera.mode === 'follow' && agent.floor !== floor) camera.reset();
    camera.floor = floor;
    refresh();
  };
  const setFollow = (on: boolean) => {
    if (on) { camera.setMode('follow'); camera.floor = agent.floor; } else camera.reset();
    refresh();
  };

  useEffect(() => { document.title = 'HAMR | Hazard-Aware Multi-Agent Routing'; }, []);

  return (
    <div className="app">
      <Header sim={sim} scenarioRef={scenarioRef} onScenario={(s) => reset(s)}
        onStrategy={(strategy) => reset(undefined, { strategy })}
        onFireOrigin={(fireOrigin) => reset(undefined, { fireOrigin })} onToggle={toggle} onReset={() => reset()} />
      <main className="main">
        <Viewport sim={sim} camera={camera} selected={selected} speed={speed} onSelect={select}
          onFloor={setFloor} onFrame={onFrame} onCamera={refresh} />
        <Sidebar sim={sim} agent={agent} onSelect={select} />
      </main>
      <BottomBar sim={sim} speed={speed} follow={camera.mode === 'follow'} onToggle={toggle}
        onReset={() => reset()} onSpeed={setSpeed} onFollow={setFollow} />
      {showResults && (
        <ResultsModal sim={sim}
          onReplay={() => { reset(); sim.start(); lastStatus.current = sim.status; refresh(); }}
          onScenario={() => {
            reset();
            scenarioRef.current?.querySelector<HTMLButtonElement>('[aria-checked="false"]')?.focus();
          }}
          onClose={() => setShowResults(false)} />
      )}
    </div>
  );
}
