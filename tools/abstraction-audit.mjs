import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { library } from '../levels/index.mjs';
import { solveWithRefinement } from '../src/abstraction.mjs';
import { canonicalLevel, compileLevel } from '../src/level.mjs';
import { decodeInputs, encodeInputs } from '../src/replay.mjs';
import { activeSource, describeHost, json, sha } from './protocol.mjs';
import { backwardAudit, independentReplay } from './reference.mjs';

const schema = 'beat-path/abstraction/1';
const auditCases = [
  { id: 'phase-relay', objective: 'events' },
  { id: 'phase-relay', objective: 'time' },
  { id: 'phase-relay', objective: 'collect' },
  { id: 'phase-relay', objective: 'avoid' },
  { id: 'lacquer-spring', objective: 'events' },
  { id: 'cloud-circuit', objective: 'events' },
  { id: 'polar-line', objective: 'events' },
  { id: 'cold-transmission', objective: 'events' },
  { id: 'mirror-signal', objective: 'time' },
  { id: 'unread-key', objective: 'events', expected: 'unsatisfiable' },
  { id: 'return-key', objective: 'events', expected: 'unresolved', reason: 'quotient-budget' },
  { id: 'phase-relay', objective: 'events', expected: 'unresolved', reason: 'refinement-budget', limits: { refinements: 0 } }
];

function levelFor(id) {
  const level = library.find(level => level.id === id);
  assert.ok(level, 'Unknown catalog level: ' + id);
  return level;
}

function observation(level, options) {
  const begin = performance.now();
  const { route, ...proof } = solveWithRefinement(compileLevel(level), options);
  const wallMs = performance.now() - begin;
  return {
    sha256: sha(canonicalLevel(level)), proof, wallMs,
    witness: route ? { inputs: encodeInputs(route.inputs), cost: route.cost, result: route.result, slack: route.slack } : null
  };
}

function judged(caseFile, row) {
  return row.proof.outcome === (caseFile.expected ?? 'exact') && (!caseFile.reason || row.proof.reason === caseFile.reason);
}

async function runSelected(file, cases, protocol) {
  const started = new Date().toISOString();
  const rows = cases.map(test => observation(levelFor(test.id), test));
  const result = { schema, source: activeSource(), protocol, started, finished: new Date().toISOString(),
    environment: describeHost(), cases, rows };
  const scratch = file + '.pending-' + process.pid;
  await mkdir(dirname(file), { recursive: true });
  await writeFile(scratch, json(result) + '\n', { flag: 'wx' });
  await rename(scratch, file);
  return rows;
}

function referenceTrace(level, counterexample, arm) {
  const { prefix: encoded, steps } = arm;
  assert.ok(Number.isInteger(steps) && steps >= 1 && steps <= level.grid, 'Invalid counterexample step span');
  const prefix = decodeInputs(encoded, level);
  assert.equal(prefix.length, counterexample.tick, 'Counterexample prefix tick mismatch');
  const input = prefix.concat(Array(steps).fill(counterexample.mask));
  const { trace } = independentReplay(level, input);
  assert.deepEqual(trace.at(-1), arm.next, 'Counterexample transition mismatch');
  return trace.at(-1);
}

async function verify(file) {
  const info = await stat(file);
  assert.ok(info.isFile() && info.size <= 16_000_000, 'Unbounded abstraction certificate');
  const record = JSON.parse(await readFile(file, 'utf8'));
  assert.equal(record.schema, schema);
  assert.equal(record.source, activeSource(), 'Abstraction certificate source mismatch');
  assert.equal(record.protocol, 'frozen');
  assert.deepEqual(record.cases, auditCases);
  assert.equal(record.rows.length, auditCases.length, 'Abstraction job count mismatch');
  assert.ok(Date.parse(record.finished) >= Date.parse(record.started));
  let spurious = 0;
  let exact = 0;
  let infeasible = 0;
  for (const [index, spec] of auditCases.entries()) {
    const level = levelFor(spec.id);
    const row = record.rows[index];
    assert.ok(Number.isFinite(row.wallMs) && row.wallMs >= 0);
    assert.equal(row.sha256, sha(canonicalLevel(level)));
    assert.ok(judged(spec, row), 'Unexpected disposition for ' + spec.id + '/' + spec.objective);
    const ref = backwardAudit(level, spec.objective);
    if (row.proof.outcome === 'exact') {
      const inputs = decodeInputs(row.witness.inputs, level);
      const { result } = independentReplay(level, inputs);
      assert.equal(result.phase, 'complete');
      for (const [name, value] of Object.entries(result)) assert.equal(row.witness.result[name], value);
      assert.equal(ref.outcome, 'exact');
      assert.deepEqual(row.witness.cost, ref.cost, 'Witness misses independent optimal cost');
      if (spec.objective === 'avoid') assert.equal(result.score, 0);
      exact++;
    } else if (row.proof.outcome === 'unsatisfiable') {
      assert.equal(ref.outcome, 'unsatisfiable');
      assert.equal(row.witness, null);
      infeasible++;
    } else {
      assert.equal(ref.outcome, 'exact', 'Budget control should retain a separately solvable case');
      assert.equal(row.witness, null);
    }
    for (const ce of row.proof.counterexamples) {
      const actual = referenceTrace(level, ce, ce.actual);
      const proposed = referenceTrace(level, ce, ce.representative);
      assert.notDeepEqual(actual, proposed, 'Counterexample transitions must differ');
      assert.ok(Number.isInteger(ce.enables) && ce.enables > 0 && Number.isInteger(ce.excludes) && ce.excludes > 0);
      spurious++;
    }
    const fresh = observation(level, spec);
    assert.deepEqual(row.proof, fresh.proof, 'Partition transcript mismatch');
    assert.deepEqual(row.witness, fresh.witness, 'Reconstructed abstraction witness mismatch');
  }
  assert.ok(spurious > 0, 'No abstract candidate was refuted');
  return { source: record.source, cases: auditCases.length, spurious, exact, infeasible, unresolved: auditCases.length - exact - infeasible };
}

async function rejectTampering(file) {
  const original = await readFile(file);
  const certificate = JSON.parse(original);
  const counterexample = certificate.rows[0].proof.counterexamples[0];
  counterexample.actual.next[9][0][1]++;
  const scratch = file + '.counterexample-control-' + process.pid;
  await writeFile(scratch, json(certificate) + '\n', { flag: 'wx' });
  try {
    const result = spawnSync(process.execPath, [import.meta.filename, 'verify', scratch], { encoding: 'utf8', timeout: 15_000 });
    assert.equal(result.status, 1, 'The verifier accepted a forged transition');
    assert.match(result.stderr, /Counterexample transition mismatch/);
    return { control: 'forged-concrete-counterexample', exitCode: result.status, stderr: result.stderr.trim(),
      originalDigest: sha(original), alteredDigest: sha(await readFile(scratch)) };
  } finally {
    await unlink(scratch);
  }
}

const [action, target, id, objective] = process.argv.slice(2);
const file = resolve(target ?? '.evidence/abstraction.json');
try {
  if (action === 'verify') {
    console.log(json(await verify(file)));
  } else if (action === 'negative') {
    console.log(json(await rejectTampering(file)));
  } else if (action === 'audit') {
    const rows = await runSelected(file, auditCases, 'frozen');
    console.log(json({ cases: rows.map((row, index) => ({ ...auditCases[index], outcome: row.proof.outcome,
      counterexamples: row.proof.counterexamples.length, reason: row.proof.reason, wallMs: row.wallMs })) }));
    assert.ok(rows.every((row, index) => judged(auditCases[index], row)), 'Frozen abstraction workload had an unexpected result');
  } else if (action === 'solve') {
    const [row] = await runSelected(file, [{ id, objective }], 'single');
    console.log(json({ level: id, outcome: row.proof.outcome, reason: row.proof.reason,
      steps: row.proof.stats.steps, splits: row.proof.counterexamples.length, cost: row.witness?.cost ?? null, file }));
  } else {
    throw new Error('Expected audit, verify, solve or negative');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
