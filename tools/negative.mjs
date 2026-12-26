import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve, join, dirname } from 'node:path';
import { writeManifest } from './bundle.mjs';
import { json, rollup, sha } from './protocol.mjs';

try {

const original = resolve(process.argv[2] ?? '.evidence/acceptance');
const output = resolve(process.argv[3] ?? '.evidence/negative.json');
await mkdir(dirname(output), { recursive: true });
const scratch = await mkdtemp(join(dirname(output), 'semantic-'));
const outcomes = [];
const checks = [
  ['claimed-score', 'Replay result mismatch: score', rows => { rows[0].evidence.run.result.score++; }],
  ['wrong-cost', 'Objective cost mismatch', rows => { rows[0].evidence.cost[0]++; }],
  ['forged-trace', 'Independent replay trace mismatch', rows => {
    rows[0].evidence.trace[5][9][0][1]++;
    rows[0].evidence.run.traceHash = sha(json(rows[0].evidence.trace));
  }],
  ['changed-level-identity', 'Witness input mismatch', rows => { rows[0].evidence.run.levelHash = 'd'.repeat(64); }],
  ['failed-input-replay', 'Independent replay failed', rows => { rows[0].evidence.run.inputs = [[116, 0]]; }],
  ['omitted-negative-row', 'Frozen workload denominator mismatch', rows => { rows.splice(rows.findIndex(row => row.group === 'negative'), 1); }],
  ['forged-summary', 'Rollup mismatch', (_rows, summary) => { summary.totals.completed++; }],
  ['file-corruption', 'Manifest hash mismatch', null],
  ['missing-entry', 'Evidence manifest file list mismatch', null]
];

try {
  for (const [name, reason, mutate] of checks) {
    const folder = join(scratch, name);
    await cp(original, folder, { recursive: true });
    const file = join(folder, 'runs.json');
    if (mutate) {
      const rows = JSON.parse(await readFile(file));
      const summaryPath = join(folder, 'summary.json');
      const summary = JSON.parse(await readFile(summaryPath));
      mutate(rows, summary);
      if (name === 'omitted-negative-row') summary.totals = rollup(rows);
      await writeFile(file, json(rows) + '\n');
      await writeFile(summaryPath, json(summary) + '\n');
      await writeManifest(folder);
    } else if (name === 'missing-entry') await rm(file);
    else await writeFile(file, 'corrupted\n');
    const result = spawnSync(process.execPath, ['tools/verify.mjs', folder], { encoding: 'utf8', timeout: 15000 });
    outcomes.push({ name, expected: reason, exitCode: result.status, stderr: result.stderr.trim(), rehashed: Boolean(mutate) });
    assert.equal(result.status, 1, name);
    assert.ok(result.stderr.includes(reason), name + ': ' + result.stderr);
  }
} finally {
  await writeFile(output, json(outcomes) + '\n');
  await rm(scratch, { recursive: true, force: true });
}
console.log(outcomes.length + ' verifier rejection controls passed');
} catch (error) {
  const reason = error && error.code ? error.code : (error && error.message ? error.message : String(error));
  console.error('Could not run negative controls: ' + reason);
  process.exitCode = 1;
}
