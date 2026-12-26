import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { appendFile, mkdir, rename, writeFile } from 'node:fs/promises';
import { resolve, join, delimiter, sep } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { circuit, cycleInputs } from '../levels/relay.mjs';
import { compileLevel, canonicalLevel } from '../src/level.mjs';
import { advance, initialState } from '../src/model.mjs';
import { recurrence, traceRow } from '../src/replay.mjs';
import { HZ } from '../src/rules.mjs';
import { activeSource, describeHost, json, sha, storageLimit } from './protocol.mjs';
import { independentReplay } from './reference.mjs';

try {

const seconds = Number(process.argv[2] ?? 86400);
if (!Number.isSafeInteger(seconds) || seconds < 3 || seconds > 86400) throw new Error('Soak must be 3 to 86400 seconds');
const folder = resolve(process.argv[3] ?? '.evidence/soak');
await mkdir(folder, { recursive: false });
const source = activeSource();
const runId = randomUUID();
const world = compileLevel(circuit);
const start = initialState(world);
const reference = independentReplay(circuit, cycleInputs);
const cycleLength = cycleInputs.length;
const cycleTrace = reference.trace.slice(1).map((row, index) => normalized(row, index + 1));
const cycles = createHash('sha256');
const tickMs = 1000 / HZ;
const wanted = seconds * HZ;
const interval = join(folder, 'intervals.ndjson');
const candidates = [...new Set([process.cwd(), folder,
  ...(process.env.BEAT_ATTRIBUTED_ROOTS ?? '').split(delimiter).filter(Boolean).map(path => resolve(path))
])].sort((a, b) => a.length - b.length);
const measured = candidates.filter((path, index) =>
  !candidates.slice(0, index).some(parent => path.startsWith(parent + sep)));
let state = start;
let maxLagMs = 0;
let maxGapMs = 0;
let lastTick = 0;
let interrupted;
let reason;
let exitCode = 0;

function normalized(row, phase) {
  const stable = row.slice();
  stable[0] = phase;
  stable[8] = phase === cycleLength ? 1 : 0;
  return json(stable);
}

function storageCheck() {
  const mac = process.platform === 'darwin';
  const location = mac ? '/System/Volumes/Data' : '.';
  const used = Number(execFileSync('df', ['-k', location], { encoding: 'utf8' }).trim().split('\n').at(-1).trim().split(/\s+/)[2]) * 1024;
  const bytes = measured.reduce((sum, path) => sum +
    Number(execFileSync('du', ['-sk', path], { encoding: 'utf8' }).trim().split(/\s+/)[0]) * 1024, 0);
  if (bytes >= storageLimit.project || mac && used >= storageLimit.host) throw new Error('Storage cap reached');
  return { workspaceBytes: bytes, volumeUsedBytes: used };
}

for (const name of ['SIGINT', 'SIGTERM']) process.on(name, () => { interrupted = name; });
const storage = storageCheck();
await writeFile(interval, '', { flag: 'wx' });
const wall = Date.now();
const clock = performance.now();
await writeFile(join(folder, 'start.json'), json({
  source, runId, seconds, wanted, storage, started: new Date(wall).toISOString(),
  hardware: describeHost(), level: circuit.id, levelHash: sha(canonicalLevel(circuit)), hz: HZ
}) + '\n');
try {
  for (let tick = 1; tick <= wanted; tick++) {
    const deadline = clock + tick * tickMs;
    const remaining = deadline - performance.now();
    if (remaining > 0) await wait(remaining);
    if (interrupted) throw new Error('Interrupted by ' + interrupted);
    const now = performance.now() - clock;
    maxLagMs = Math.max(maxLagMs, now - tick * tickMs);
    maxGapMs = Math.max(maxGapMs, now - lastTick);
    lastTick = now;
    if (maxLagMs > 1000 || maxGapMs > 1200) throw new Error('Normal-clock continuity exceeded the permitted lag');
    const phase = (tick - 1) % cycleLength;
    state = advance(world, state, cycleInputs[phase]).state;
    const observed = normalized(traceRow(state), phase + 1);
    if (observed !== cycleTrace[phase]) throw new Error('Circuit changed at tick ' + tick);
    cycles.update(observed + '\n');
    if (phase === cycleLength - 1 && !recurrence(circuit, state, start)) throw new Error('Cycle recurrence failed');
    if (tick % (HZ * 60) === 0 || tick === wanted) {
      await appendFile(interval, json({ tick, monotonicMs: now, wallMs: Date.now() - wall,
        laps: state.laps, maxLagMs, maxGapMs, storage: storageCheck() }) + '\n');
    }
  }
  const remainder = Math.max(clock + seconds * 1000 - performance.now(), wall + seconds * 1000 - Date.now());
  if (remainder > 2000) throw new Error('Wall time disagrees with monotonic pacing');
  if (remainder > 0) await wait(Math.ceil(remainder) + 1);
  if (interrupted) throw new Error('Interrupted by ' + interrupted);
  if (Date.now() - wall < seconds * 1000) throw new Error('Wall time disagrees with monotonic pacing');
} catch (error) {
  reason = error.message;
  exitCode = 1;
}
const result = { source, runId, status: exitCode ? 'failed' : seconds < 86400 ? 'pilot' : 'completed',
  seconds, actualWallMs: Date.now() - wall, monotonicMs: performance.now() - clock,
  ticks: state.tick, laps: state.laps, maxLagMs, maxGapMs, normalizedTrace: cycles.digest('hex'),
  exitCode, reason: reason ?? null, finished: new Date().toISOString() };
await writeFile(join(folder, 'finish.pending'), json(result) + '\n');
await rename(join(folder, 'finish.pending'), join(folder, 'finish.json'));
console.log(json(result));
process.exitCode = exitCode;
} catch (error) {
  const reason = error && error.code ? error.code : (error && error.message ? error.message : String(error));
  console.error('' + reason);
  process.exitCode = 1;
}
