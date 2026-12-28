import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeLevel } from '../src/level.mjs';

const cli = fileURLToPath(new URL('../tools/cli.mjs', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: 120000 });
function success(...args) {
  const result = run(...args);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test('source-bound policy CLI independently verifies each ranked optimum and rejects altered claims', () => {
  const dir = mkdtempSync(join(tmpdir(), 'beat-policy-'));
  try {
    const level = join(dir, 'level.json');
    const receipt = join(dir, 'policy.json');
    const fixture = makeLevel({ id: 'policy-cli', title: 'Policy CLI', profile: 'directed',
      grid: 1, length: 20, horizon: 5, spawn: { speed: 4 } });
    writeFileSync(level, JSON.stringify(fixture));
    const first = success('policy', level, 'events', receipt, '0');
    assert.equal(first.policy.outcome, 'exact');
    assert.equal(first.policy.optimalRoutes, '2');
    assert.equal(success('verify-policy', receipt, level).verified, true);
    const second = success('policy', level, 'events', receipt, '1');
    assert.notDeepEqual(first.policy.route.inputs, second.policy.route.inputs);
    assert.equal(success('verify-policy', receipt, level).rank, '1');
    const exact = JSON.parse(readFileSync(receipt, 'utf8'));
    for (const mutate of [
      x => { x.policy.optimalRoutes = '3'; },
      x => { x.policy.firstMoves[0].count = '2'; },
      x => { x.policy.rank = '0'; },
      x => { x.policy.route.inputs = first.policy.route.inputs; },
      x => { x.policy.stats.transitions++; },
      x => { x.levelHash = '0'.repeat(64); },
      x => { x.source = '0'.repeat(40); },
      x => { x.policy.outcome = 'unresolved'; }
    ]) {
      const copy = structuredClone(exact);
      mutate(copy);
      writeFileSync(receipt, JSON.stringify(copy));
      assert.equal(run('verify-policy', receipt, level).status, 1);
    }
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
});
