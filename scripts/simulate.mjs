// Runs one scenario without the browser and prints the outcome as JSON.
// Usage: npm run simulate -- samples/fire.input.json
//        npm run simulate -- --scenario earthquake --strategy shortest --seed 7
import { readFile } from 'node:fs/promises';
import { withModules } from './load.mjs';

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const file = args[0] && !args[0].startsWith('--') ? JSON.parse(await readFile(args[0], 'utf8')) : {};
const seed = flag('seed') ?? file.seed ?? null;
const input = {
  scenario: flag('scenario') ?? file.scenario ?? 'fire',
  strategy: flag('strategy') ?? file.strategy ?? 'utility',
  seed: seed === null ? null : Number(seed),
  fireOrigin: flag('fireOrigin') ?? file.fireOrigin ?? 'ground',
};
const allowed = { scenario: ['fire', 'earthquake'], strategy: ['utility', 'shortest', 'fixed'], fireOrigin: ['ground', 'upper'] };
for (const [key, values] of Object.entries(allowed)) {
  if (!values.includes(input[key])) { console.error(`${key} must be one of: ${values.join(', ')}`); process.exit(1); }
}
if (input.seed !== null && !Number.isInteger(input.seed)) { console.error('seed must be a whole number'); process.exit(1); }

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
