import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const cli = join(root, 'tools', 'cli.mjs');
const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();

function demoFrom(cwd) {
  return spawnSync(process.execPath, [cli, 'demo'], { cwd, encoding: 'utf8' });
}

test('demo records the checkout commit when run from the repository root', () => {
  const result = demoFrom(root);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).source, head);
});

test('demo works and records the checkout commit when run from another directory', () => {
  const elsewhere = mkdtempSync(join(tmpdir(), 'beat-path-cwd-'));
  const result = demoFrom(elsewhere);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).source, head);
});

test('demo does not borrow the commit of an unrelated repository', () => {
  const other = mkdtempSync(join(tmpdir(), 'beat-path-other-'));
  const git = (...args) => execFileSync('git', args, { cwd: other, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  git('init', '-q');
  git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'other');
  const otherHead = git('rev-parse', 'HEAD').trim();
  const result = demoFrom(other);
  assert.equal(result.status, 0, result.stderr);
  const source = JSON.parse(result.stdout).source;
  assert.notEqual(source, otherHead);
  assert.equal(source, head);
});
