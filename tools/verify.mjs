import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { canonicalLevel, compileLevel } from '../src/level.mjs';
import { decodeInputs, recurrence, replay, timingSlack } from '../src/replay.mjs';
import { RULES } from '../src/rules.mjs';
import { cycleInputs } from '../levels/relay.mjs';
import { readBundle } from './bundle.mjs';
import { backwardAudit, independentReplay } from './reference.mjs';
import { activeSource, expected, jobKey, jobs, json, PLAN_BUDGET, PROOF_BUDGET, rollup, sha, workload } from './protocol.mjs';

function check(equal, message) {
  if (!equal) throw new Error(message);
}

function cost(objective, result) {
  const { events, ticks, score } = result;
  if (objective === 'collect') return [-score, events, ticks];
  if (objective === 'time') return [ticks, events, -score];
  if (objective === 'avoid') return [events, ticks];
  return [events, ticks, -score];
}

function isValidTime(summary) {
  const start = Date.parse(summary.started);
  const finish = Date.parse(summary.finished);
  return Number.isFinite(start) && Number.isFinite(finish) && finish >= start &&
    Number.isFinite(summary.wallMs) && Math.abs(summary.wallMs - (finish - start)) <= 100;
}

function checkSolver(row, scope) {
  const solver = row.solver;
  check(['exact', 'feasible', 'unsatisfiable', 'unresolved'].includes(solver?.outcome), 'Solver outcome missing');
  const stats = solver.stats;
  const budget = scope === 'unresolved' ? 1 : PLAN_BUDGET;
  check(stats?.budget === budget, 'Solver budget mismatch');
  for (const key of ['steps', 'expanded', 'edges', 'peak', 'pruned']) {
    check(Number.isSafeInteger(stats[key]) && stats[key] >= 0, 'Solver counter invalid: ' + key);
  }
  check(stats.expanded <= stats.edges + 1 && stats.edges <= stats.steps && stats.steps <= budget, 'Solver counters inconsistent');
}

function checkWitness(job, row, source, levelHash) {
  const evidence = row.evidence;
  const witness = evidence?.run;
  const { level, objective } = job;
  check(witness?.rules === RULES && witness.source === source, 'Witness source or rules mismatch');
  check(witness.level === level.id && witness.levelHash === levelHash && witness.objective === objective, 'Witness input mismatch');
  const inputs = decodeInputs(witness.inputs, level);
  let independent;
  try {
    independent = independentReplay(level, inputs);
  } catch (error) {
    throw new Error('Independent replay failed: ' + error.message);
  }
  const isCircuit = level.kind === 'circuit';
  check(independent.result.phase === (isCircuit ? 'live' : 'complete'), 'Independent replay failed terminal condition');
  check(json(independent.trace) === json(evidence.trace), 'Independent replay trace mismatch');
  check(sha(json(independent.trace)) === witness.traceHash, 'Trace hash mismatch');
  for (const [key, value] of Object.entries(independent.result)) {
    check(witness.result?.[key] === value, 'Replay result mismatch: ' + key);
  }
  const world = compileLevel(level);
  const simulated = replay(world, inputs);
  check(json(simulated.result) === json(witness.result), 'Collision margin or outcome mismatch');
  check(json(simulated.timeline) === json(evidence.timeline), 'Timeline mismatch');
  check(json(independent.timeline) === json(evidence.timeline.filter(event => event.type !== 'input')), 'Independent trigger mismatch');
  if (isCircuit) {
    check(json(inputs) === json(cycleInputs), 'Circuit input mismatch');
    check(recurrence(level, simulated.state, simulated.states[0]) && evidence.recurrence?.ticks === simulated.state.tick &&
      evidence.recurrence.laps === simulated.state.laps, 'Circuit recurrence mismatch');
    return null;
  }
  check(json(timingSlack(world, inputs)) === json(evidence.slack), 'Timing slack mismatch');
  const best = cost(objective, independent.result);
  check(json(best) === json(evidence.cost), 'Objective cost mismatch');
  if (objective === 'avoid') check(independent.result.score === 0, 'Token-free objective collected a token');
  if (objective === 'collect') check(independent.result.score > 0, 'Collection objective failed to collect');
  return best;
}

export async function verifyBundle(directory) {
  const content = await readBundle(directory);
  const protocol = content['protocol.json'];
  const rows = content['runs.json'];
  const summary = content['summary.json'];
  const source = activeSource();
  check(json(protocol) === json(workload()), 'Frozen workload protocol mismatch');
  check(summary.source === source, 'Acceptance source mismatch');
  check(Array.isArray(rows) && rows.length === jobs.length, 'Frozen workload denominator mismatch');
  const totals = rollup(rows);
  check(json(totals) === json(summary.totals), 'Rollup mismatch');
  check(isValidTime(summary) && summary.hardware?.runtime?.startsWith('v') &&
    /^[0-9a-f-]{36}$/.test(summary.runId), 'Run metadata incomplete');
  check(summary.exitCode === 0 && summary.status === 'passed' && totals.completed === totals.denominator,
    'Workload retained an open or unexpected result');
  let witnesses = 0;
  let independentProofs = 0;
  for (const [index, job] of jobs.entries()) {
    const row = rows[index];
    const levelHash = sha(canonicalLevel(job.level));
    const scope = expected(job);
    check(row.key === jobKey(job) && row.group === job.group && row.level === job.level.id &&
      row.levelHash === levelHash && row.objective === job.objective, 'Frozen job input mismatch at ' + index);
    check(row.status === scope && row.expected === scope, 'Frozen job disposition mismatch at ' + row.key);
    check(Number.isFinite(row.wallMs) && row.wallMs >= 0, 'Invalid job wall time');
    if (scope !== 'recurrence') checkSolver(row, scope);
    if (scope === 'unresolved' || scope === 'unsatisfiable') {
      check(row.evidence === null && row.solver.outcome === scope, 'Negative outcome mismatch');
      if (scope === 'unresolved') check(row.solver.reason === 'step-budget', 'Timeout reason mismatch');
    }
    const hasReplay = !['unresolved', 'unsatisfiable'].includes(scope);
    const cost = hasReplay ? checkWitness(job, row, source, levelHash) : null;
    if (hasReplay) witnesses++;
    if (job.proof) {
      const checked = backwardAudit(job.level, job.objective, PROOF_BUDGET);
      check(checked.outcome === scope && json(checked.cost) === json(cost), 'Independent optimality or infeasibility mismatch: ' + row.key);
      check(json(row.proof) === json(checked), 'Backward reachability evidence mismatch');
      independentProofs++;
    } else check(!row.proof, 'Undeclared independent proof');
  }
  return { source, witnesses, independentProofs, expectedUnresolved: 1, denominator: totals.denominator };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  try {
    const result = await verifyBundle(resolve(process.argv[2] ?? '.evidence/acceptance'));
    assert.ok(result.witnesses);
    console.log(json(result));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
