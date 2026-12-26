import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { circuit, cycleInputs } from '../levels/relay.mjs';
import { canonicalLevel } from '../src/level.mjs';
import { HZ } from '../src/rules.mjs';
import { activeSource, json, sha, storageLimit } from './protocol.mjs';
import { independentReplay } from './reference.mjs';

try {

const folder = resolve(process.argv[2] ?? '.evidence/soak');
const read = async (name, cap) => {
  const path = join(folder, name);
  const info = await stat(path);
  if (!info.isFile() || info.size > cap) throw new Error('Unbounded soak entry: ' + name);
  return readFile(path, 'utf8');
};
const start = JSON.parse(await read('start.json', 12_000));
const finish = JSON.parse(await read('finish.json', 12_000));
const intervals = (await read('intervals.ndjson', 800_000)).trim().split('\n').map(line => JSON.parse(line));
const source = activeSource();
assert.equal(start.source, source);
assert.equal(finish.source, source);
assert.equal(start.runId, finish.runId);
assert.equal(start.level, circuit.id);
assert.equal(start.levelHash, sha(canonicalLevel(circuit)));
assert.equal(start.hz, HZ);
assert.equal(start.wanted, start.seconds * HZ);
assert.ok(Number.isSafeInteger(start.seconds) && start.seconds >= 3 && start.seconds <= 86400);
assert.equal(finish.exitCode, 0);
assert.equal(finish.status, start.seconds === 86400 ? 'completed' : 'pilot');
assert.equal(finish.ticks, start.wanted);
assert.equal(finish.laps, start.seconds);
assert.ok(finish.actualWallMs >= start.seconds * 1000);
assert.ok(finish.monotonicMs >= start.seconds * 1000 - .05);
assert.ok(Math.abs(Date.parse(finish.finished) - Date.parse(start.started) - finish.actualWallMs) <= 20);
assert.ok(finish.maxLagMs <= 1000 && finish.maxGapMs <= 1200);
assert.equal(intervals.length, Math.ceil(start.seconds / 60));
for (const [index, interval] of intervals.entries()) {
  const target = Math.min(start.wanted, (index + 1) * 60 * HZ);
  assert.equal(interval.tick, target);
  assert.equal(interval.laps, target / HZ);
  assert.ok(Math.abs(interval.monotonicMs - target * 1000 / HZ) <= 1000);
  assert.ok(Math.abs(interval.wallMs - interval.monotonicMs) <= 1500);
  assert.ok(interval.maxLagMs <= finish.maxLagMs && interval.maxGapMs <= finish.maxGapMs);
  assert.ok(interval.storage.workspaceBytes < storageLimit.project);
  if (start.hardware.os === 'darwin') assert.ok(interval.storage.volumeUsedBytes < storageLimit.host);
}
const cycle = independentReplay(circuit, cycleInputs).trace.slice(1);
const lap = cycle.map(json).join('\n') + '\n';
const hash = createHash('sha256');
const block = lap.repeat(120);
let remaining = start.seconds;
while (remaining >= 120) {
  hash.update(block);
  remaining -= 120;
}
hash.update(lap.repeat(remaining));
assert.equal(hash.digest('hex'), finish.normalizedTrace);
console.log(json({ source, result: finish.status, seconds: finish.seconds, ticks: finish.ticks, heartbeatIntervals: intervals.length }));
} catch (error) {
  const reason = error && error.code ? error.code : (error && error.message ? error.message : String(error));
  console.error('Could not verify soak evidence: ' + reason);
  process.exitCode = 1;
}
