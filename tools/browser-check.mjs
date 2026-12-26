import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { openServer } from './serve.mjs';
import { makeLevel } from '../src/level.mjs';
import { openChrome, eventually } from './chrome.mjs';

try {

const root = resolve(process.argv[2] ?? 'dist/studio');
const evidence = resolve(process.argv[3] ?? '.evidence/browser');
await mkdir(evidence, { recursive: true });
const demoPath = resolve(process.argv[4] ?? '.evidence/demo.json');
const build = JSON.parse(await readFile(join(root, 'web', 'version.json'), 'utf8'));
const server = await openServer({ root, port: 0 });
const observations = [];
const start = performance.now();
let browser;
let failure;

try {
  browser = await openChrome(evidence);
  const call = browser.request;
  const evaluate = async expression => {
    const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  const element = id => 'document.getElementById(' + JSON.stringify(id) + ')';
  const text = id => evaluate(element(id) + '?.textContent');
  const click = id => evaluate(element(id) + '.click()');
  const awaitText = (id, match) => eventually(async () => {
    const value = await text(id);
    return value?.includes(match) && value;
  }, id + ' showing ' + match);
  const select = (id, value) => evaluate(element(id) + '.value=' + JSON.stringify(value) + ';' +
    element(id) + '.dispatchEvent(new Event("change",{bubbles:true}));');
  const navigate = async url => call('Page.navigate', { url });
  const setFile = async (id, file) => {
    const document = await call('DOM.getDocument');
    const node = await call('DOM.querySelector', { nodeId: document.root.nodeId, selector: '#' + id });
    await call('DOM.setFileInputFiles', { files: [file], nodeId: node.nodeId });
  };
  const reload = async () => {
    await evaluate('window.__beforeReload=1');
    await call('Page.reload', { ignoreCache: true });
    await eventually(() => evaluate('window.__beforeReload !== 1 && document.readyState === "complete"'), 'new document');
  };
  const metric = (width, height, mobile = false) =>
    call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  const key = (type, code, value, keyCode) => call('Input.dispatchKeyEvent', {
    type, code, key: value, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode
  });
  const shot = async filename => {
    const image = await call('Page.captureScreenshot', { format: 'png', fromSurface: true });
    await writeFile(join(evidence, filename), Buffer.from(image.data, 'base64'));
  };
  const observe = (test, observed) => observations.push({ test, observed });

  await call('Emulation.setFocusEmulationEnabled', { enabled: true });
  await metric(1440, 940);
  await navigate(server.url);
  await awaitText('proof', 'Exact route');
  const ua = await evaluate('navigator.userAgent');
  assert.ok(ua.includes('Chrome'));
  assert.equal(await text('level-title'), 'Phase Relay');
  assert.equal(await text('route-time'), '1.93 s');
  assert.equal(await text('route-score'), '0');
  assert.ok(await evaluate('document.querySelector("#markers .window") !== null'));
  await shot('phase-relay-ready.png');
  observe('desktop acquisition', { userAgent: ua, width: 1440, height: 940, route: await text('proof') });

  await evaluate('document.querySelector(".log-button .name[title=\'mirror on\']").closest("button").click()');
  assert.equal(await text('avatar-label'), 'STRIDE + STRIDE');
  await shot('phase-relay-dual.png');
  await click('replay');
  await awaitText('phase', 'COMPLETE');
  assert.equal(await text('tick-readout'), 'TICK 116');
  assert.equal(await text('notice'), 'Solver replay complete');
  assert.equal(await evaluate(element('resume') + '.disabled'), false);
  await shot('phase-relay-complete.png');
  observe('same input route played on live model', { phase: await text('phase'), tick: await text('tick-readout') });

  await click('resume');
  await awaitText('phase', 'PRACTICE RUN');
  assert.match(await text('notice'), /Practice from relay mark/);
  await click('reset');
  await awaitText('phase', 'READY');
  await select('objective', 'collect');
  await awaitText('proof', 'Exact route');
  assert.equal(await text('route-score'), '3');
  await select('objective', 'avoid');
  await awaitText('proof', 'Exact route');
  assert.equal(await text('route-score'), '0');
  observe('checkpoint and objectives', { practice: 'relay-mark', collectibleScore: 3, tokenFreeScore: 0 });

  await call('Browser.grantPermissions', { origin: new URL(server.url).origin, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
  await call('Page.bringToFront');
  const shareAt = await evaluate('(() => { const box = ' + element('share') + '.getBoundingClientRect();' +
    'return {x:Math.floor(box.x+box.width/2),y:Math.floor(box.y+box.height/2)}; })()');
  await call('Input.dispatchMouseEvent', { ...shareAt, type: 'mousePressed', button: 'left', clickCount: 1 });
  await call('Input.dispatchMouseEvent', { ...shareAt, type: 'mouseReleased', button: 'left', clickCount: 1 });
  const copy = await eventually(async () => (await text('notice')) !== 'Solver replay complete' &&
    (await text('notice')) !== 'Track reset' && await text('notice'), 'clipboard result');
  assert.equal(copy, 'Source-bound run link copied');
  const link = await evaluate('navigator.clipboard.readText()');
  assert.ok(link.startsWith(server.url + '#run='));
  await evaluate('location.hash=' + JSON.stringify(new URL(link).hash));
  try {
    await awaitText('proof', 'Shared replay');
  } catch (error) {
    throw new Error(error.message + ' (' + await text('notice') + '; hash bytes ' +
      await evaluate('location.hash.length') + ')');
  }
  assert.equal(await text('notice'), 'Shared replay verified');
  await reload();
  await awaitText('proof', 'Shared replay');
  await evaluate('location.hash="run=invalid"');
  await awaitText('proof', 'Exact route');
  assert.notEqual(await text('notice'), '');
  observe('source-bound share and invalid recovery', { verified: true, rejectedMessage: await text('notice') });
  await evaluate('history.replaceState({},"",location.pathname);');
  await reload();
  await awaitText('proof', 'Exact route');

  await select('levels', 'broken-meter');
  await awaitText('proof', 'Exact route');
  await evaluate('document.activeElement.blur()');
  await call('Page.bringToFront');
  await evaluate('window.__keyProbe = []; window.addEventListener("keydown", e => { window.__keyProbe.push([e.code,e.key,e.target.nodeName,e.target.id,document.visibilityState]); }); document.addEventListener("visibilitychange", () => window.__keyProbe.push(document.visibilityState));');
  await key('keyDown', 'Space', ' ', 32);
  await key('keyDown', 'KeyP', 'p', 80);
  try {
    await awaitText('phase', 'PLAYER RUN');
  } catch (error) {
    throw new Error(error.message + ' (' + await text('phase') + ', ' + await text('tick-readout') +
      ', ' + JSON.stringify(await evaluate('window.__keyProbe')) + ')');
  }
  const jump = await eventually(async () => {
    const view = await evaluate(element('scene') + '.getAttribute("aria-label")');
    return Number(view.split(', ').at(-1)) < 82 && view;
  }, 'keyboard jump displacement').catch(async error => {
    throw new Error(error.message + ' (' + await text('phase') + ', ' + await text('tick-readout') +
      ', ' + JSON.stringify(await evaluate('window.__keyProbe')) + ')');
  });
  await key('keyUp', 'KeyP', 'p', 80);
  await key('keyUp', 'Space', ' ', 32);
  await eventually(async () => Number((await text('tick-readout')).slice(5)) >= 10, 'keyboard ticks');
  await key('keyDown', 'KeyR', 'r', 82);
  await key('keyUp', 'KeyR', 'r', 82);
  await awaitText('phase', 'READY');
  await evaluate(element('levels') + '.value="return-key";' + element('levels') +
    '.dispatchEvent(new Event("change",{bubbles:true}));' + element('solve') + '.click();');
  await awaitText('proof', 'Cancelled');
  await key('keyDown', 'ArrowLeft', 'ArrowLeft', 37);
  await click('play');
  const left = await eventually(async () => {
    const view = await evaluate(element('scene') + '.getAttribute("aria-label")');
    return Number(view.split(', ').at(-2).split(' ').at(-1)) < 28 && view;
  }, 'directed left displacement');
  await key('keyUp', 'ArrowLeft', 'ArrowLeft', 37);
  await click('reset');
  observe('keyboard action, direction, reset and cancellation', { jump, left, bindings: 'P and R', planner: await text('proof') });

  await click('lab-tab');
  const valid = await evaluate(element('source') + '.value');
  const malformed = join(evidence, 'invalid-input.beat.json');
  await writeFile(malformed, valid.replace('"type": "key"', '"type": "runScript"'));
  await setFile('file', malformed);
  await awaitText('lab-message', 'object return-latch');
  await evaluate(element('source') + '.value=' + JSON.stringify(valid.replace('Return Key', 'Browser Draft')) + ';' +
    element('source') + '.dispatchEvent(new Event("input",{bubbles:true}));');
  await click('add-object');
  await awaitText('lab-message', 'Applied object-1');
  await click('save');
  await awaitText('lab-message', 'Draft saved');
  await reload();
  await awaitText('proof', 'Exact route');
  await click('lab-tab');
  await click('reopen');
  await awaitText('lab-message', 'Reopened saved draft');
  await evaluate(element('source') + '.value=' + element('source') +
    '.value.replace("Browser Draft","Damaged Draft");' +
    element('source') + '.dispatchEvent(new Event("input",{bubbles:true}));');
  await click('save');
  await awaitText('lab-message', 'Draft saved');
  await evaluate('(() => { const key="beat-path.editor.1"; const row=JSON.parse(localStorage.getItem(key));' +
    'row.current.hash="corrupted"; localStorage.setItem(key,JSON.stringify(row)); })()');
  await click('reopen');
  await awaitText('lab-message', 'Recovered the previous draft');
  await click('playtest');
  await awaitText('level-title', 'Browser Draft');
  await awaitText('track-category', 'IMPORTED');
  observe('invalid import, object editing, save/reload, playtest', {
    object: 'object-1', label: await text('track-category'), recovered: 'prior checksum-valid draft'
  });

  const demo = JSON.parse(await readFile(demoPath, 'utf8')).run;
  assert.equal(demo.source, build.source);
  const releasedRun = join(evidence, 'phase-relay.beat-run.json');
  await writeFile(releasedRun, JSON.stringify({ run: demo, custom: null }) + '\n');
  await setFile('run-input', releasedRun);
  await awaitText('proof', 'Shared replay');
  await awaitText('notice', 'Shared replay verified');
  await click('replay');
  await awaitText('phase', 'COMPLETE');
  assert.equal(await text('tick-readout'), 'TICK ' + demo.result.ticks);
  await shot('phase-relay-packaged-witness.png');
  observe('recorded release witness played in browser', {
    source: demo.source, traceHash: demo.traceHash, inputs: demo.inputs, terminalTick: demo.result.ticks
  });

  const portableSource = join(evidence, 'player-fixture.beat.json');
  const level = makeLevel({ id: 'portable-draft', title: 'Portable Draft', length: 44, horizon: 50,
    objects: Array.from({ length: 150 }, (_, index) =>
      ({ id: 'upper-note-' + index, type: 'token', x: 10 + index % 28, y: 16 + index % 12, w: 1, h: 1, value: 1 })) });
  await writeFile(portableSource, JSON.stringify(level));
  await click('lab-tab');
  await setFile('file', portableSource);
  await awaitText('import-status', 'Imported');
  await click('playtest');
  await awaitText('level-title', 'Portable Draft');
  await click('play');
  await awaitText('phase', 'COMPLETE');
  await click('use-clear');
  await awaitText('proof', 'Player clear');
  await click('share');
  await awaitText('notice', 'Run exceeds the link limit');
  await call('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: evidence });
  await click('run-files');
  await click('save-run');
  await awaitText('notice', 'Source-bound run file saved');
  const recorded = join(evidence, 'portable-draft.beat-run.json');
  const file = await eventually(async () => {
    try { return await readFile(recorded, 'utf8'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; return null; }
  }, 'downloaded player run');
  const witness = JSON.parse(file);
  assert.ok(Buffer.byteLength(file) > 9000);
  assert.equal(witness.run.source, build.source);
  assert.equal(witness.run.objective, 'player');
  assert.equal(witness.run.result.phase, 'complete');
  await select('levels', 'broken-meter');
  await awaitText('level-title', 'Broken Meter');
  await setFile('run-input', recorded);
  await awaitText('proof', 'Shared replay');
  await click('replay');
  await awaitText('notice', 'Player replay complete');
  assert.equal(await text('tick-readout'), 'TICK ' + String(witness.run.result.ticks).padStart(3, '0'));
  const tamperedRun = join(evidence, 'forged-run.beat-run.json');
  await writeFile(tamperedRun, JSON.stringify({ ...witness, run: { ...witness.run, traceHash: '0'.repeat(64) } }));
  await setFile('run-input', tamperedRun);
  await awaitText('notice', 'Replay trace mismatch');
  assert.equal(await text('level-title'), 'Portable Draft');
  observe('portable player clear and round-trip replay', {
    bytes: Buffer.byteLength(file), traceHash: witness.run.traceHash, terminalTick: witness.run.result.ticks,
    tamperedTrace: 'rejected'
  });

  await metric(390, 844, true);
  await call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
  await select('levels', 'phase-relay');
  await awaitText('proof', 'Exact route');
  assert.ok(await evaluate('document.documentElement.scrollWidth <= 390'));
  await shot('phase-relay-mobile.png');
  await click('play');
  await evaluate(element('hold-pad') + '.scrollIntoView({block:"center"});');
  const center = await evaluate('(() => { const box = ' + element('hold-pad') + '.getBoundingClientRect();' +
    'return {x:Math.floor(box.x+box.width/2),y:Math.floor(box.y+box.height/2)}; })()');
  await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [center] });
  assert.ok(await evaluate(element('hold-pad') + '.classList.contains("held")'));
  await call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.ok(await evaluate('!' + element('hold-pad') + '.classList.contains("held")'));
  observe('mobile resize and touch', { width: 390, height: 844, overflow: false, touch: 'press and release' });

  assert.deepEqual(browser.errors, []);
} catch (error) {
  failure = error.stack;
} finally {
  const summary = {
    schema: 'beat-path/browser/1', source: build.source, wallMs: Math.round(performance.now() - start),
    observations, errors: browser?.errors ?? [], exitCode: failure ? 1 : 0, failure: failure ?? null
  };
  await writeFile(join(evidence, 'browser.json'), JSON.stringify(summary, null, 2) + '\n');
  if (failure) {
    await writeFile(join(evidence, 'chrome-stderr.txt'), browser?.stderr() ?? '');
    console.error(failure);
    process.exitCode = 1;
  } else console.log('Browser:', observations.length, 'scenarios passed at source', build.source);
  await browser?.close();
  await new Promise(resolve => {
    server.server.close(resolve);
    server.server.closeAllConnections();
  });
}
} catch (error) {
  const reason = error && error.message ? error.message : String(error);
  console.error('Could not check browser evidence: ' + reason);
  process.exitCode = 1;
}
