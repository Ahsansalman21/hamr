// Runs one scenario without the browser and prints the outcome as JSON.
// Usage: npm run simulate -- samples/fire.input.json
//        npm run simulate -- --scenario earthquake --strategy shortest --seed 7
import { readFile } from 'node:fs/promises';
import { withModules } from './load.mjs';

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const file = args[0] && !args[0].startsWith('--') ? JSON.parse(await readFile(args[0], 'utf8')) : {};
/** A whole number of at least `min`, or null when not given. */
const whole = (name, min = 1) => {
  const value = flag(name) ?? file[name] ?? null;
  if (value === null) return null;
  if (Number.isInteger(Number(value)) && Number(value) >= min) return Number(value);
  console.error(`${name} must be a whole number of at least ${min}`);
  process.exit(1);
};
const input = {
  scenario: flag('scenario') ?? file.scenario ?? 'fire',
  strategy: flag('strategy') ?? file.strategy ?? 'utility',
  seed: whole('seed', 0),
  fireOrigin: flag('fireOrigin') ?? file.fireOrigin ?? 'ground',
  stairCapacity: whole('stairCapacity'),
  reportDelay: whole('reportDelay', 0) ?? 0,
};
const allowed = { scenario: ['fire', 'earthquake'], strategy: ['utility', 'shortest', 'fixed'], fireOrigin: ['ground', 'upper'] };
for (const [key, values] of Object.entries(allowed)) {
  if (!values.includes(input[key])) { console.error(`${key} must be one of: ${values.join(', ')}`); process.exit(1); }
}

const round = (v) => (v === null ? null : Math.round(v * 100) / 100);
const output = await withModules(['/src/simulation/engine.ts'], ({ Simulation }) => {
  const sim = new Simulation(input.scenario, input);
  sim.start();
  while (sim.status === 'running' && sim.time < 300) sim.step();
  return {
    input,
    results: { ...sim.results, evacuationTime: round(sim.results.evacuationTime), meanTime: round(sim.results.meanTime), queuedSeconds: round(sim.results.queuedSeconds) },
    events: sim.events.map((e) => ({ time: round(e.time), text: e.text })),
    occupants: sim.agents.map((a) => ({
      id: a.id, start: a.start, speed: round(a.speed), state: a.state, exit: a.exitUsed, evacuatedAt: round(a.evacuatedAt),
      routeChanges: a.routeChanges, log: a.log.map((l) => `${l.time.toFixed(1)}s ${l.text}`),
    })),
  };
});
console.log(JSON.stringify(output, null, 1));
