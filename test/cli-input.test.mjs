import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../tools/cli.mjs', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: 120000 });
const dir = mkdtempSync(join(tmpdir(), 'beat-cli-'));
const bad = join(dir, 'bad.json');
writeFileSync(bad, 'not json');
const nullFile = join(dir, 'null.json');
writeFileSync(nullFile, 'null');

function plainFailure(result, pattern) {
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr.trim(), pattern);
  assert.equal(result.stderr.trim().split('\n').length, 1, result.stderr);
}

for (const flag of ['--help', '-h', 'help']) {
  test(flag + ' prints the command list and exits 0', () => {
    const result = run(flag);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /^Expected level-check, solve, demo, verify-replay, custom-audit or bench/);
  });
}

test('an unknown command still fails with the command list', () => {
  plainFailure(run('bogus'), /^Expected level-check/);
});

for (const command of ['solve', 'level-check', 'custom-audit']) {
  test(command + ' names an unknown level id or missing level file', () => {
    plainFailure(run(command, 'no-such-level'), /^Unknown level id or missing level file: no-such-level$/);
  });
}

test('verify-replay reports missing evidence by name', () => {
  plainFailure(run('verify-replay', join(dir, 'missing.json')), /^Replay evidence not found: /);
});

test('verify-replay reports malformed evidence JSON by name', () => {
  plainFailure(run('verify-replay', bad), /^Replay evidence is not valid JSON: /);
});

test('verify-replay rejects JSON null evidence', () => {
  plainFailure(run('verify-replay', nullFile), /^Replay evidence must be a JSON object: /);
});

test('solve still solves a catalog level', () => {
  const result = run('solve', 'phase-relay');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).level, 'phase-relay');
});

test('a demo run still verifies', () => {
  const out = join(dir, 'demo.json');
  const demo = run('demo', 'phase-relay', 'events', out);
  assert.equal(demo.status, 0, demo.stderr);
  const verified = run('verify-replay', out, 'phase-relay');
  assert.equal(verified.status, 0, verified.stderr);
});

test('acceptance reports an unwritable evidence directory on one line', () => {
  const acceptance = fileURLToPath(new URL('../tools/acceptance.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [acceptance, '/no/such/dir/out'], { encoding: 'utf8', timeout: 20000 });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /^Could not write acceptance evidence: EACCES/);
  assert.equal(result.stderr.trim().split('\n').length, 1, result.stderr);
});

test('negative controls report a missing evidence directory on one line', () => {
  const negative = fileURLToPath(new URL('../tools/negative.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [negative, '/no/such/dir/out'], { encoding: 'utf8', timeout: 20000 });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /^Could not run negative controls: ENOENT/);
  assert.equal(result.stderr.trim().split('\n').length, 1, result.stderr);
});

test('soak rejects an invalid duration on one line', () => {
  const soak = fileURLToPath(new URL('../tools/soak.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [soak, '/no/such'], { encoding: 'utf8', timeout: 20000 });
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stderr.trim(), 'Soak must be 3 to 86400 seconds');
  assert.doesNotMatch(result.stderr, /\n\s+at /);
});

test('verify-soak reports a missing evidence directory on one line', () => {
  const verify = fileURLToPath(new URL('../tools/verify-soak.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [verify, '/no/such'], { encoding: 'utf8', timeout: 20000 });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /^Could not verify soak evidence: ENOENT/);
  assert.doesNotMatch(result.stderr, /\n\s+at /);
});

test('browser-check reports a missing evidence directory on one line', () => {
  const tool = fileURLToPath(new URL('../tools/browser-check.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [tool, '/no/such'], { encoding: 'utf8', timeout: 20000 });
  plainFailure(result, /^Could not check browser evidence: ENOENT/);
});

test('package-release reports a missing preview tag on one line', () => {
  const tool = fileURLToPath(new URL('../tools/package-release.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [tool], { encoding: 'utf8', timeout: 20000 });
  plainFailure(result, /^A preview tag is required by this release profile$/);
});
