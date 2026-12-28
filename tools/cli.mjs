import assert from 'node:assert/strict';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { authored, custom, impossible, library, mixedTracks, relay } from '../levels/index.mjs';
import { canonicalLevel, compileLevel, parseLevel } from '../src/level.mjs';
import { decodeInputs, makeRun, replay } from '../src/replay.mjs';
import { BYTE_LIMIT, RULES } from '../src/rules.mjs';
import { OBJECTIVES, refine, solve } from '../src/solver.mjs';
import { optimalPolicy } from '../src/optimal-policy.mjs';
import { activeSource, describeHost, json, sha } from './protocol.mjs';
import { backwardAudit, independentReplay } from './reference.mjs';

const [command, reference, parameter, path, rank] = process.argv.slice(2);

async function readBounded(location, cap) {
  const info = await stat(location);
  if (!info.isFile() || info.size > cap) throw new Error('Input is not a bounded regular file');
  return readFile(location, 'utf8');
}

// A reference is a catalog id or a level file. Anything else is named as an
// unknown level instead of surfacing the filesystem lookup of a relative path.
async function readLevelFile(id) {
  const location = resolve(id);
  let info;
  try {
    info = await stat(location);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
      throw new Error('Unknown level id or missing level file: ' + id);
    }
    throw error;
  }
  if (!info.isFile() || info.size > BYTE_LIMIT) throw new Error('Input is not a bounded regular file');
  return readFile(location, 'utf8');
}

async function getLevel(id) {
  const built = library.find(level => level.id === id);
  if (built) return { level: built, provenance: 'catalog-original' };
  return { level: parseLevel(await readLevelFile(id)), provenance: 'unreviewed' };
}

async function writeAtomic(filename, data) {
  const file = resolve(filename);
  const scratch = file + '.pending-' + process.pid;
  await mkdir(dirname(file), { recursive: true });
  await writeFile(scratch, json(data) + '\n', { flag: 'wx' });
  await rename(scratch, file);
}

async function buildRun(level, objective) {
  const world = compileLevel(level);
  const start = performance.now();
  const exact = solve(world, { objective, budget: 700000 });
  const selected = exact.outcome === 'unresolved' ? refine(world, { objective }) : exact;
  const { route, ...solver } = selected;
  const wallMs = Number((performance.now() - start).toFixed(3));
  const manifest = { level: level.id, source: activeSource(), wallMs, solver, objective };
  if (!route) return manifest;
  const levelHash = sha(canonicalLevel(level));
  const record = replay(world, route.inputs);
  const run = await makeRun({ level, levelHash, source: manifest.source, inputs: route.inputs, objective, record });
  return { ...manifest, run, trace: record.trace, timeline: record.timeline, slack: route.slack, cost: route.cost };
}

async function verifyRun(file, levelReference) {
  let evidence;
  try {
    evidence = JSON.parse(await readBounded(file, 16_000_000));
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') throw new Error('Replay evidence not found: ' + file);
    if (error instanceof SyntaxError) throw new Error('Replay evidence is not valid JSON: ' + file);
    throw error;
  }
  if (evidence === null || typeof evidence !== 'object') throw new Error('Replay evidence must be a JSON object: ' + file);
  const { run, custom } = evidence;
  if (run?.rules !== RULES || run.source !== activeSource() || ![...OBJECTIVES, 'player'].includes(run.objective)) {
    throw new Error('Run source or rules mismatch');
  }
  const portable = Object.hasOwn(evidence, 'custom');
  const id = portable ? run.level : levelReference ?? run.level;
  const level = portable && custom !== null ? parseLevel(custom) : (await getLevel(id)).level;
  if (run.level !== level.id || run.levelHash !== sha(canonicalLevel(level))) throw new Error('Run level mismatch');
  const input = decodeInputs(run.inputs, level);
  const independent = independentReplay(level, input);
  assert.equal(independent.result.phase, level.kind === 'finite' ? 'complete' : 'live');
  if (!portable || evidence.trace !== undefined) assert.deepEqual(evidence.trace, independent.trace);
  assert.equal(run.traceHash, sha(json(independent.trace)));
  for (const [field, value] of Object.entries(independent.result)) assert.equal(run.result[field], value, field);
  assert.deepEqual(run.result, replay(compileLevel(level), input).result);
  return { source: run.source, level: level.id, traceHash: run.traceHash, result: run.result };
}

function policyEvidence(level, provenance, objective, selectedRank = '0') {
  return { format: 1, kind: 'optimal-policy', source: activeSource(), rules: RULES,
    level: level.id, provenance, levelHash: sha(canonicalLevel(level)),
    policy: optimalPolicy(compileLevel(level), { objective, rank: selectedRank }) };
}

async function verifyPolicy(filename, levelReference) {
  let evidence;
  try {
    evidence = JSON.parse(await readBounded(filename, 1_000_000));
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') throw new Error('Policy evidence not found: ' + filename);
    if (error instanceof SyntaxError) throw new Error('Policy evidence is not valid JSON');
    throw error;
  }
  if (!evidence || evidence.format !== 1 || evidence.kind !== 'optimal-policy' ||
      evidence.source !== activeSource() || evidence.rules !== RULES || !evidence.policy ||
      !['exact', 'unsatisfiable'].includes(evidence.policy.outcome)) {
    throw new Error('Policy source, rules, or completed outcome mismatch');
  }
  const { level, provenance } = await getLevel(levelReference ?? evidence.level);
  if (evidence.level !== level.id || evidence.levelHash !== sha(canonicalLevel(level))) {
    throw new Error('Policy level identity mismatch');
  }
  const policy = evidence.policy;
  const audit = backwardAudit(level, policy.objective, 300000, true, policy.rank);
  assert.equal(audit.outcome, policy.outcome, 'Independent policy outcome');
  assert.deepEqual(audit.cost, policy.cost, 'Independent policy cost');
  assert.equal(audit.optimalRoutes, policy.optimalRoutes, 'Independent policy count');
  assert.deepEqual(audit.firstMoves, policy.firstMoves.map(({ mask, count }) => ({ mask, count })),
    'Independent first-move support');
  if (policy.outcome === 'exact') {
    assert.deepEqual(audit.rankedInputs, policy.route.inputs, 'Independent policy rank');
    const independent = independentReplay(level, audit.rankedInputs).result;
    for (const [key, value] of Object.entries(independent)) assert.equal(policy.route.result[key], value, key);
  }
  // Separately confirm the deterministic full native claim, including counters,
  // first-decision spans and route metadata not present in the reference engine.
  assert.deepEqual(evidence, policyEvidence(level, provenance, policy.objective, policy.rank ?? '0'));
  return { verified: true, level: evidence.level, levelHash: evidence.levelHash,
    source: evidence.source, outcome: policy.outcome, optimalRoutes: policy.optimalRoutes,
    rank: policy.rank, independentTransitions: audit.transitions };
}

function quantile(values, fraction) {
  return values.slice().sort((a, b) => a - b)[Math.floor((values.length - 1) * fraction)];
}

function benchmark() {
  const start = performance.now();
  const entries = [];
  for (const level of authored) {
    const begin = performance.now();
    const result = solve(compileLevel(level), { budget: 700000 });
    entries.push({ level: level.id, outcome: result.outcome, wallMs: performance.now() - begin,
      graph: result.stats, events: result.route?.result.events ?? null, ticks: result.route?.result.ticks ?? null,
      clearanceLowerBound: result.route?.result.clearanceLowerBound ?? null, timingSlack: result.route?.slack ?? null });
  }
  const small = library.find(level => level.id === 'broken-meter');
  const scripted = [...Array(8).fill(0), ...Array(4).fill(1), ...Array(20).fill(0), ...Array(4).fill(1), ...Array(16).fill(0)];
  const compared = independentReplay(small, scripted).result;
  assert.equal(compared.phase, 'complete');
  const baseline = backwardAudit(small, 'events');
  return { source: activeSource(), hardware: describeHost(), wallMs: performance.now() - start,
    traversed: entries.length, medianMs: quantile(entries.map(row => row.wallMs), .5),
    p95Ms: quantile(entries.map(row => row.wallMs), .95), baseline: { level: small.id, handAuthored: compared, independent: baseline }, entries };
}

const usage = 'Expected level-check, solve, demo, verify-replay, custom-audit or bench; policy, verify-policy';

try {
  if (command === '--help' || command === '-h' || command === 'help') {
    console.log(usage);
  } else if (command === 'level-check') {
    const levels = reference ? [await getLevel(reference)] : library.map(level => ({ level, provenance: 'catalog-original' }));
    const ids = new Set();
    for (const { level } of levels) {
      if (ids.has(level.id)) throw new Error('Duplicate level: ' + level.id);
      ids.add(level.id);
      assert.equal(canonicalLevel(parseLevel(canonicalLevel(level))), canonicalLevel(level));
    }
    console.log(json({ levels: levels.length, authored: authored.length, mixed: mixedTracks.length,
      interchange: custom.length, impossible: impossible.length, validated: levels.map(({ level, provenance }) =>
        ({ id: level.id, provenance, sha256: sha(canonicalLevel(level)) })) }));
  } else if (command === 'solve' || command === 'demo') {
    const { level, provenance } = await getLevel(reference ?? relay.id);
    const evidence = await buildRun(level, parameter ?? 'events');
    if (command === 'demo' && !evidence.run) throw new Error('Integrated demo lacks a route');
    if (path) await writeAtomic(path, evidence);
    console.log(json({ provenance, ...evidence, trace: path ? undefined : evidence.trace }));
  } else if (command === 'policy') {
    const { level, provenance } = await getLevel(reference ?? relay.id);
    const evidence = policyEvidence(level, provenance, parameter ?? 'events', rank ?? '0');
    if (path) await writeAtomic(path, evidence);
    console.log(json(evidence));
  } else if (command === 'verify-policy') {
    console.log(json(await verifyPolicy(reference ?? '.evidence/policy.json', parameter)));
  } else if (command === 'verify-replay') {
    console.log(json(await verifyRun(reference ?? '.evidence/demo.json', parameter)));
  } else if (command === 'custom-audit') {
    const intake = reference ? [await getLevel(reference)] : custom.map(level => ({ level, provenance: 'independently-authored' }));
    const rows = [];
    for (const { level, provenance } of intake) {
      const result = await buildRun(level, 'events');
      if (result.run) {
        const actual = independentReplay(level, decodeInputs(result.run.inputs, level));
        assert.deepEqual(actual.trace, result.trace);
      }
      rows.push({ id: level.id, source: result.source, identity: sha(canonicalLevel(level)), provenance,
        outcome: result.solver.outcome, result: result.run?.result ?? null });
    }
    console.log(json({ attempted: rows.length, completed: rows.filter(row => row.result?.phase === 'complete').length, rows }));
  } else if (command === 'bench') console.log(json(benchmark()));
  else throw new Error(usage);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
