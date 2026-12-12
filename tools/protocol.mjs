import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpus, platform, release, arch } from 'node:os';
import { authored, circuit, custom, impossible, mixedTracks, relay } from '../levels/index.mjs';
import { cycleInputs } from '../levels/relay.mjs';
import { first } from '../levels/first.mjs';

export const SCHEMA = 'beat-path/acceptance/1';
export const PROFILE = 'catalog-2026.12';
export const PLAN_BUDGET = 700000;
export const PROOF_BUDGET = 250000;
export const MAX_BUNDLE_FILE = 32_000_000;
export const storageLimit = { project: 5_000_000_000, host: 400_000_000_000 };
export const files = ['protocol.json', 'runs.json', 'summary.json'];

export const jobs = [
  ...authored.map(level => ({ level, group: mixedTracks.includes(level) ? 'mixed' : 'authored', objective: 'events',
    proof: level === first })),
  ...custom.map(level => ({ level, group: 'interchange', objective: 'events', proof: false })),
  ...impossible.map(level => ({ level, group: 'negative', objective: 'events', proof: true })),
  ...['collect', 'avoid', 'time'].map(objective => ({ level: relay, group: 'alternatives', objective, proof: true })),
  { level: relay, group: 'budget-control', objective: 'events', proof: false },
  { level: circuit, group: 'recurrence', objective: 'events', proof: false }
];

export function jobKey(job) {
  return [job.group, job.level.id, job.objective].join('/');
}

export function expected(job) {
  if (job.group === 'budget-control') return 'unresolved';
  if (job.group === 'recurrence') return 'recurrence';
  if (job.group === 'negative') return 'unsatisfiable';
  return job.proof ? 'exact' : 'witness';
}

const repositoryRoot = new URL('../', import.meta.url);

export function activeSource() {
  // Resolve the commit from this checkout, not from the caller's working directory,
  // so the CLI records the same source when it is run from somewhere else.
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repositoryRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    throw new Error('Cannot determine the source commit: git is unavailable or this checkout has no git history');
  }
}

export function sha(data) {
  return createHash('sha256').update(data).digest('hex');
}

export function json(value) {
  return JSON.stringify(value);
}

export function describeHost() {
  const cores = cpus();
  return { os: platform(), release: release(), arch: arch(), cpu: cores[0]?.model ?? 'unreported',
    logicalCores: cores.length, runtime: process.version };
}

export function workload() {
  return { schema: SCHEMA, profile: PROFILE, seed: null, horizon: 'per canonical input', budget: PLAN_BUDGET,
    proofBudget: PROOF_BUDGET, controls: { budgetTicks: 1, circuitTicks: cycleInputs.length },
    jobs: jobs.map(job => ({ key: jobKey(job), expected: expected(job) })) };
}

export function rollup(rows) {
  const counts = {};
  for (const row of rows) {
    const group = counts[row.group] ??= { attempted: 0, completed: 0, unexpected: 0 };
    group.attempted++;
    if (row.status === row.expected) group.completed++;
    else group.unexpected++;
  }
  return { denominator: jobs.length, attempted: rows.length,
    completed: rows.filter(row => row.status === row.expected).length, counts };
}
