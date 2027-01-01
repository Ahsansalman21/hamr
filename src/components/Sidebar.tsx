import { useEffect, useRef } from 'react';
import { routeVia } from '../rendering/renderer';
import type { Agent, Candidate } from '../simulation/agents';
import type { Simulation } from '../simulation/engine';
import { WEIGHTS } from '../simulation/utility';
import { NODES, ROOM_BY_ID } from '../world/building';
import { BASELINE_ROUTES } from '../world/routes';
import { clock, stateTone } from './format';

const TERMS = [
  { key: 'safety', label: 'Safety', weight: WEIGHTS.safety },
  { key: 'distance', label: 'Distance', weight: WEIGHTS.distance },
  { key: 'congestion', label: 'Congestion', weight: WEIGHTS.congestion },
] as const;

function RouteCard({ route, selected }: { route: Candidate; selected: boolean }) {
  const tone = route.rejected ? 'rejected' : selected ? 'selected' : '';
  return (
    <li className={`route ${tone}`}>
      <div className="route-head">
        <div>
          <strong>{route.label}</strong>
          <span>{routeVia(route)}</span>
        </div>
        <div className="utility">
          <b>{route.scores ? route.scores.utility.toFixed(2) : 'n/a'}</b>
          <span>{route.rejected ? 'Rejected' : selected ? 'Selected' : 'Utility'}</span>
        </div>
      </div>
      {route.rejected && <p className="reason">Rejected: {route.rejected}</p>}
      {route.scores && (
        <dl className="terms">
          {TERMS.map((t) => (
            <div key={t.key}>
              <dt>{t.label} <em>{Math.round(t.weight * 100)}%</em></dt>
              <dd className="bar"><i style={{ width: `${route.scores![t.key] * 100}%` }} /></dd>
              <dd className="num">{route.scores![t.key].toFixed(2)}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="route-meta">{route.distance.toFixed(1)} m, about {Math.round(route.travelTime)} s</p>
    </li>
  );
}

export function Sidebar({ sim, agent, onSelect }: { sim: Simulation; agent: Agent; onSelect: (id: string) => void }) {
  const log = useRef<HTMLOListElement>(null);
  const count = agent.log.length;
  const pinned = useRef(true);
  // Follow new entries unless the reader has scrolled up. A new occupant always starts at the latest entry.
  useEffect(() => { pinned.current = true; }, [agent.id]);
  useEffect(() => {
    if (log.current && pinned.current) log.current.scrollTop = log.current.scrollHeight;
  }, [count, agent.id]);

  const room = ROOM_BY_ID[agent.room];
  const target = agent.state === 'Evacuated'
    ? `Safe zone ${agent.exitUsed}` : agent.destination ? NODES[agent.destination].label : 'None';
  const done = agent.state === 'Evacuated';

  return (
    <aside className="sidebar" aria-label="Occupant intelligence">
      <div className="side-scroll">
      <div className="roster" role="radiogroup" aria-label="Select occupant">
        {sim.agents.map((a) => (
          <button key={a.id} role="radio" aria-checked={a.id === agent.id} title={`${a.id}: ${a.state}`}
            aria-label={`${a.id}, ${a.state}`} onClick={() => onSelect(a.id)}>
            <i className={`pip ${stateTone(a.state)}`} />{a.id}
          </button>
        ))}
      </div>

      <section className="identity">
        <h2>{agent.id}</h2>
        <span className={`state ${stateTone(agent.state)}`}>{agent.state}</span>
      </section>
      <dl className="facts">
        <div><dt>Floor</dt><dd>0{agent.floor}</dd></div>
        <div><dt>Speed</dt><dd>{agent.speed.toFixed(2)} m/s</dd></div>
        <div className="wide"><dt>Room</dt><dd>{room.name}</dd></div>
        <div className="wide"><dt>Target</dt><dd>{target}</dd></div>
      </dl>

      <section>
        <h3>Observed hazards</h3>
        {agent.observations.length === 0 ? <p className="empty">Nothing detected</p> : (
          <ul className="hazards">
            {agent.observations.map((o) => (
              <li key={o.source + o.text}>
                <span>{o.text}</span>
                <span className="num">{o.source === 'controller' ? 'controller' : o.level.toFixed(2)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h3>Candidate routes</h3>
        {agent.candidates.length === 0 ? (
          <ul className="routes">
            {BASELINE_ROUTES[agent.start].map((r) => (
              <li className="route" key={r.side}>
                <div className="route-head">
                  <div>
                    <strong>Route {r.side}</strong>
                    <span>{r.staircase ? `Staircase ${r.staircase}, ` : ''}Exit {r.side}</span>
                  </div>
                  <div className="utility"><b>{r.distance.toFixed(1)} m</b><span>Baseline</span></div>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="routes">
            {agent.candidates.map((r) => (
              <RouteCard key={r.key} route={r}
                selected={!r.rejected && (r.key === agent.selected || (done && r.exit === agent.exitUsed))} />
            ))}
          </ul>
        )}
        <p className="formula">{sim.strategy === 'utility'
          ? 'U = 0.50 S + 0.30 D + 0.20 C' : 'Baseline: picks the shortest route and ignores these scores'}</p>
      </section>

      </div>

      <section className="log-section">
        <h3>AI decision log <span>{agent.recalculations} recalculations</span></h3>
        {count === 0 ? <p className="empty">Start the simulation to see this occupant's decisions</p> : (
          <ol className="log" ref={log} tabIndex={0} aria-label="Decision log"
            onScroll={(e) => {
              const el = e.currentTarget;
              pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
            }}>
            {agent.log.map((l, i) => (
              <li key={i} className={l.tone}><time>{clock(l.time)}</time><span>{l.text}</span></li>
            ))}
          </ol>
        )}
      </section>
    </aside>
  );
}
