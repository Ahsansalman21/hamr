import { execFile } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { withModules } from './load.mjs';

const self = fileURLToPath(import.meta.url);

/**
 * Measure each job over seeds 1 to `seeds` in separate processes, keeping job order.
 * A job is { scenario, strategy, conditions }.
 */
export async function measureAll(jobs, seeds) {
  const run = promisify(execFile);
  const results = new Array(jobs.length);
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const i = next++;
      const { stdout } = await run(process.execPath, [self, JSON.stringify(jobs[i]), String(seeds)], { maxBuffer: 1e8 });
      results[i] = JSON.parse(stdout);
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs.length, Math.max(1, availableParallelism() - 1)) }, worker));
  return results;
}

/** Mean of the paired differences a - b, with an approximate 95% interval. */
export function paired(a, b, metric) {
  const d = a.map((r, i) => r[metric] - b[i][metric]);
  const mean = average(d);
  const sd = Math.sqrt(d.reduce((t, v) => t + (v - mean) ** 2, 0) / (d.length - 1));
  const half = 1.96 * sd / Math.sqrt(d.length);
  return `${fixed(mean)} (${fixed(mean - half)} to ${fixed(mean + half)})`;
}

export const average = (values) => values.reduce((t, v) => t + v, 0) / values.length;
export const fixed = (v) => v.toFixed(2).replace(/^-0\.00$/, '0.00');
export const table = (rows) => [rows[0], rows[0].map(() => '---'), ...rows.slice(1)].map((r) => `| ${r.join(' | ')} |`).join('\n');

if (process.argv[1] === self) {
  const { scenario, strategy, conditions } = JSON.parse(process.argv[2]);
  const runs = await withModules(['/evaluation/metrics.ts'], ({ measure }) =>
    Array.from({ length: Number(process.argv[3]) }, (_, i) => measure(scenario, strategy, i + 1, conditions)));
  process.stdout.write(JSON.stringify(runs));
}
