import { randomUUID } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { canonicalLevel, compileLevel } from '../src/level.mjs';
import { makeRun, recurrence, replay } from '../src/replay.mjs';
import { solve } from '../src/solver.mjs';
import { cycleInputs } from '../levels/relay.mjs';
import { writeManifest } from './bundle.mjs';
import { backwardAudit } from './reference.mjs';
import { activeSource, describeHost, expected, jobKey, jobs, json, PLAN_BUDGET, PROOF_BUDGET, rollup, sha, workload } from './protocol.mjs';

try {

const destination = resolve(process.argv[2] ?? '.evidence/acceptance');
const stage = destination + '.pending-' + process.pid;
await mkdir(dirname(stage), { recursive: true });
await mkdir(stage);
const source = activeSource();
const start = Date.now();
const rows = [];
for (const job of jobs) {
  const began = performance.now();
  const { level, objective } = job;
  const world = compileLevel(level);
  const levelHash = sha(canonicalLevel(level));
  const scope = expected(job);
  const out = {
    key: jobKey(job), group: job.group, level: level.id, levelHash, objective,
    expected: scope, status: 'failed', evidence: null
  };
  try {
    if (scope === 'recurrence') {
      const record = replay(world, cycleInputs);
      const periodic = recurrence(level, record.state, record.states[0]);
      out.status = periodic ? 'recurrence' : 'failed';
      out.evidence = { run: await makeRun({ level, levelHash, source, inputs: cycleInputs, objective, record }),
        trace: record.trace, timeline: record.timeline, recurrence: { ticks: cycleInputs.length, laps: record.state.laps } };
    } else {
      const planned = solve(world, { objective, budget: scope === 'unresolved' ? 1 : PLAN_BUDGET });
      const proof = job.proof ? backwardAudit(level, objective, PROOF_BUDGET) : null;
      out.solver = { outcome: planned.outcome, reason: planned.reason, stats: planned.stats };
      out.proof = proof;
      if (planned.route) {
        const record = replay(world, planned.route.inputs);
        out.status = proof?.outcome === 'exact' ? planned.outcome : 'witness';
        out.evidence = {
          run: await makeRun({ level, levelHash, source, inputs: planned.route.inputs, objective, record }),
          trace: record.trace, timeline: record.timeline, slack: planned.route.slack, cost: planned.route.cost
        };
      } else out.status = planned.outcome;
    }
  } catch (error) {
    out.error = error.message;
  }
  out.wallMs = Number((performance.now() - began).toFixed(3));
  rows.push(out);
}
const totals = rollup(rows);
const summary = {
  source, runId: randomUUID(), started: new Date(start).toISOString(), finished: new Date().toISOString(),
  wallMs: Date.now() - start, hardware: describeHost(), status: totals.completed === totals.denominator ? 'passed' : 'failed',
  exitCode: totals.completed === totals.denominator ? 0 : 1, totals
};
for (const [name, value] of [['protocol.json', workload()], ['runs.json', rows], ['summary.json', summary]]) {
  await writeFile(join(stage, name), json(value) + '\n');
}
await writeManifest(stage);
await rename(stage, destination);
console.log(json(summary));
process.exitCode = summary.exitCode;
} catch (error) {
  const reason = error && error.code ? error.code : (error && error.message ? error.message : String(error));
  console.error('Could not write acceptance evidence: ' + reason);
  process.exitCode = 1;
}
