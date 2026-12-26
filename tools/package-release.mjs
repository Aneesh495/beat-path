import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { activeSource, json, sha } from './protocol.mjs';
import { verifyBundle } from './verify.mjs';

try {

const tag = process.argv[2];
if (!/^v\d+\.\d+\.\d+-preview\.\d+$/.test(tag ?? '')) throw new Error('A preview tag is required by this release profile');
const run = (tool, args, options = {}) => execFileSync(tool, args, { encoding: 'utf8', ...options }).trim();
const head = activeSource();
const git = (...args) => run('git', args);
if (git('rev-parse', tag + '^{commit}') !== head) throw new Error('Tag does not resolve to the current commit');
if (git('status', '--porcelain=v1')) throw new Error('Release requires a clean checkout');
const version = JSON.parse(await readFile('package.json', 'utf8')).version;
if (!tag.startsWith('v' + version + '-')) throw new Error('Package version differs from release tag');
const stage = resolve('dist', 'release.pending-' + process.pid);
await mkdir(stage, { recursive: true });
const evidence = join(stage, 'evidence');
await mkdir(evidence);
for (const [tool, args, logfile] of [
  ['make', ['test'], 'unit.txt'],
  ['make', ['build'], 'build.txt'],
  ['make', ['level-check'], 'level-check.json'],
  ['make', ['bench'], 'benchmark.json'],
  ['make', ['demo', 'RUN=' + join(evidence, 'demo.json')], 'demo.txt'],
  ['make', ['custom-audit'], 'custom-audit.json'],
  ['make', ['acceptance', 'BUNDLE=' + join(evidence, 'acceptance')], 'acceptance.txt'],
  ['make', ['verify', 'BUNDLE=' + join(evidence, 'acceptance')], 'verification.txt'],
  ['make', ['negative', 'BUNDLE=' + join(evidence, 'acceptance'), 'EVIDENCE=' + evidence], 'negative.txt'],
  ['make', ['abstraction-audit', 'ABSTRACTION=' + join(evidence, 'abstraction.json')], 'abstraction-audit.txt'],
  ['make', ['verify-abstraction', 'ABSTRACTION=' + join(evidence, 'abstraction.json')], 'abstraction-verification.json'],
  [process.execPath, ['tools/abstraction-audit.mjs', 'negative', join(evidence, 'abstraction.json')], 'abstraction-negative.json'],
  [process.execPath, ['tools/browser-check.mjs', 'dist/studio', join(evidence, 'browser'), join(evidence, 'demo.json')], 'browser.txt'],
  [process.execPath, ['tools/cli.mjs', 'verify-replay', join(evidence, 'browser', 'portable-draft.beat-run.json')], 'portable-run-verification.json'],
  ['make', ['soak', 'DURATION=8', 'SOAK=' + join(evidence, 'circuit-pilot')], 'circuit-pilot.txt'],
  ['make', ['verify-soak', 'SOAK=' + join(evidence, 'circuit-pilot')], 'circuit-verification.txt']
]) {
  console.log(logfile);
  let output;
  try {
    const commandArgs = tool === 'make' ? ['--no-print-directory', ...args] : args;
    output = run(tool, commandArgs, { timeout: 130000, maxBuffer: 16_000_000, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    await writeFile(join(evidence, logfile), String(error.stdout ?? '') + '\n' + String(error.stderr ?? ''));
    throw error;
  }
  await writeFile(join(evidence, logfile), output + '\n');
}

const summary = await verifyBundle(join(evidence, 'acceptance'));
const browser = JSON.parse(await readFile(join(evidence, 'browser', 'browser.json'), 'utf8'));
const abstraction = JSON.parse(await readFile(join(evidence, 'abstraction-verification.json'), 'utf8'));
if (summary.source !== head || browser.source !== head || browser.exitCode || browser.observations.length < 9 ||
    abstraction.source !== head || abstraction.spurious < 1) {
  throw new Error('Browser or replay gate failed on the tagged source');
}

const studio = 'beat-path-' + tag + '-studio.tar.gz';
const data = 'beat-path-' + tag + '-evidence.tar.gz';
const names = [studio, data, 'RELEASE_NOTES.md'];
const metadata = {
  tag, source: head, acceptance: summary, abstraction, browserScenarios: browser.observations.length,
  built: new Date().toISOString(), node: process.version, git: git('--version'),
  github: process.env.GITHUB_RUN_ID && { run: process.env.GITHUB_RUN_ID, attempt: process.env.GITHUB_RUN_ATTEMPT } || null
};
await writeFile(join(evidence, 'release.json'), json(metadata) + '\n');
run('tar', ['-czf', join(stage, studio), '-C', 'dist', 'studio']);
run('tar', ['-czf', join(stage, data), '-C', stage, 'evidence']);
const notes = [
  '# Beat Path ' + tag, '', 'Source `' + head + '`.', '',
  'Playable studio with 50 original finite tracks, 50 authored interchange studies, 10 impossible fixtures, and Clockwork Loop.',
  'The archive includes the browser application and a Node.js loopback server. Extract it and run `node studio/tools/serve.mjs --static`.',
  '',
  '## Verified in this build', '',
  '- ' + summary.denominator + ' frozen jobs. ' + summary.witnesses + ' witnesses replayed and ' +
    summary.independentProofs + ' independent exact checks.',
  '- ' + browser.observations.length + ' real Chrome scenarios with ready, split, clear and mobile captures.',
  '- ' + abstraction.cases + ' abstraction audit cases with ' + abstraction.spurious +
    ' independently checked counterexamples. Two budget-limited cases remained unresolved in that planner.',
  '- The browser replayed the exact demo file and a portable player clear. The independent interpreter verified both.',
  '- Ten evidence rejection controls and a separately measured 8-second 60 Hz circuit pilot.',
  '',
  '## Open gates', '',
  '- Full 24-hour normal-clock circuit evidence.',
  '- Authorized external exports and any publisher integration. The original corpus is the certified support scope.',
  '- Repository size and history milestones.',
  '',
  'This preview is a prerelease. Verify every attached asset with `sha256sum -c SHA256SUMS`.',
  ''
].join('\n');
await writeFile(join(stage, 'RELEASE_NOTES.md'), notes);
const sums = [];
for (const name of names) sums.push(sha(await readFile(join(stage, name))) + '  ' + name);
await writeFile(join(stage, 'SHA256SUMS'), sums.join('\n') + '\n');
const destination = resolve('dist', 'release');
await rename(stage, destination);
console.log(destination, head);
} catch (error) {
  const reason = error && error.message ? error.message : String(error);
  console.error('' + reason);
  process.exitCode = 1;
}
