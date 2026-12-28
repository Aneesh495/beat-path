import assert from 'node:assert/strict';
import { lstat, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { library } from '../levels/index.mjs';
import { parseLevel } from '../src/level.mjs';
import { BYTE_LIMIT } from '../src/rules.mjs';
import { sha } from './protocol.mjs';
import { checkPolicyEnvelope, makePolicyClaim, verifyPolicyClaim } from './policy-claims.mjs';
import { runPolicyAudit } from './policy-audit.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
async function bounded(path, cap = 1_000_000) {
  const info = await lstat(path);
  if (!info.isFile() || info.size > cap) throw Error('Expected a bounded regular file');
  return readFile(path);
}

async function inventory() {
  const expected = JSON.parse(await bounded(join(root, 'tools/policy-kit-files.json')));
  const manifest = JSON.parse(await bounded(join(root, 'policy-kit-manifest.json')));
  assert.equal(manifest.format, 1);
  assert.ok(Array.isArray(expected) && expected.length > 0);
  assert.deepEqual(expected, [...new Set(expected)].sort());
  assert.deepEqual(manifest.entries.map(entry => entry[0]), expected);
  for (const [name, digest] of manifest.entries) {
    assert.match(name, /^(src|levels|tools|docs|test)\/[a-zA-Z0-9_.-]+$/);
    assert.ok(!name.includes('..'));
    assert.match(digest, /^[0-9a-f]{64}$/);
    const [directory] = name.split('/');
    assert.ok((await lstat(join(root,directory))).isDirectory());
    assert.equal(sha(await bounded(join(root,name))), digest, 'Kit member bytes: ' + name);
  }
  const source = 'sha256:' + sha(JSON.stringify(manifest.entries));
  assert.equal(source, manifest.identity);
  return source;
}

async function getLevel(reference) {
  const built = library.find(level => level.id === reference);
  if (built) return { level: built, provenance: 'catalog-original' };
  if (!reference) throw Error('Expected a catalog ID or custom level file');
  return { level: parseLevel((await bounded(resolve(reference), BYTE_LIMIT)).toString('utf8')), provenance: 'unreviewed' };
}

try {
  const [command, ...args] = process.argv.slice(2);
  const source = await inventory();
  if (command === 'identity' && args.length === 0) {
    console.log(JSON.stringify({source, kind: 'content-bound', authenticatedGitCommit: false}));
  } else if (command === 'policy' && args.length >= 1 && args.length <= 3) {
    const [reference, objective = 'events', rank = '0'] = args;
    const {level, provenance} = await getLevel(reference);
    console.log(JSON.stringify(makePolicyClaim(source, level, provenance, objective, rank)));
  } else if (command === 'verify' && args.length >= 1 && args.length <= 2) {
    const evidence = JSON.parse(await bounded(resolve(args[0])));
    checkPolicyEnvelope(evidence, source);
    const {level, provenance} = await getLevel(args[1] ?? evidence.level);
    console.log(JSON.stringify(verifyPolicyClaim(evidence, source, level, provenance)));
  } else if (command === 'audit' && args.length === 0) {
    console.log(JSON.stringify(runPolicyAudit(source)));
  } else {
    throw Error('Usage: identity | policy LEVEL [OBJECTIVE] [RANK] | verify RECEIPT [LEVEL] | audit');
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
