import { authored, circuit, custom, impossible, library, relay } from '../levels/index.mjs';
import { cycleInputs } from '../levels/relay.mjs';
import { active } from '../src/contacts.mjs';
import { canonicalLevel, compileLevel, parseLevel } from '../src/level.mjs';
import { stateKey } from '../src/model.mjs';
import { beatAt, decodeInputs, digest, makeRun, replay } from '../src/replay.mjs';
import { HZ, RULES } from '../src/rules.mjs';
import { OBJECTIVES } from '../src/solver.mjs';
import { setupEditor } from './editor.mjs';
import { BeatAudio } from './music.mjs';
import { sceneRenderer } from './scene.mjs';
import { transport } from './transport.mjs';

const get = id => document.getElementById(id);
const audio = new BeatAudio();
const draw = sceneRenderer(get('scene'));
const formatter = new Intl.NumberFormat('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const labels = { exact: 'Exact route', feasible: 'Verified route', unsatisfiable: 'No legal route',
  unresolved: 'Unresolved', cancelled: 'Cancelled', cycle: 'Cycle replay', shared: 'Shared replay', continuation: 'Verified continuation' };
const icon = { input: 'input', token: 'token', hazard: 'hazard' };
let world;
let preview;
let record;
let worker;
let imported = false;
let source;
let activeTab = 'studio';
let soloLevel;
const continuations = new Map();

const message = text => { get('notice').textContent = text; };

function mark(className) {
  const dot = document.createElement('span');
  dot.className = className;
  dot.setAttribute('aria-hidden', 'true');
  return dot;
}

function ballPosition(tick) {
  const seconds = tick / HZ;
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' +
    (seconds % 60).toFixed(3).padStart(6, '0');
}

function repaint({ actor, actorKind, running, practicing }) {
  const show = preview ?? actor;
  if (!show) return;
  const ghost = running && actorKind === 'player' ? record?.states[actor.tick] : null;
  draw(world, show, record, ghost);
  const state = preview ? 'INSPECTING' : show.phase !== 'live' ? show.phase.toUpperCase()
    : running ? (actorKind === 'solver' ? 'SOLVER REPLAY' : practicing ? 'PRACTICE RUN' : 'PLAYER RUN') : show.tick ? 'PAUSED' : 'READY';
  get('phase').textContent = state;
  get('avatar-label').textContent = show.avatars.map(body => body.mode.toUpperCase()).join(' + ');
  get('clock').textContent = ballPosition(show.tick);
  const body = show.avatars[0];
  get('scene').setAttribute('aria-label', 'Beat Path scene, primary at ' + body.x + ', ' + body.y);
  get('tick-readout').textContent = 'TICK ' + String(show.tick).padStart(3, '0');
  get('model-note').textContent = ghost ? 'Light outline · solver' : record ? 'Dotted line · solver route' : 'Live model';
  get('timeline-position').textContent = formatter.format(show.tick / HZ) + ' s';
  if (record && !preview) get('scrub').value = Math.min(show.tick, record.result.ticks);
  get('replan').disabled = running || show.phase !== 'live' || actorKind !== 'player' || !actor.tick || game.current().practicing;
}

const game = transport({ get, audio, repaint, message });

function inspect(tick) {
  if (!record) return;
  game.pause();
  preview = record.states[Math.min(tick, record.states.length - 1)];
  get('scrub').value = preview.tick;
  get('sample-label').textContent = 'Beat ' + formatter.format(beatAt(preview.tick, world.level.bpm)) + ' · tick ' + preview.tick;
  repaint(game.current());
}

function renderTimeline() {
  const markerList = get('markers');
  const log = get('route-log');
  markerList.replaceChildren();
  log.replaceChildren();
  get('scrub').max = record?.result.ticks ?? 1;
  get('scrub').value = 0;
  get('scrub').disabled = !record;
  get('event-count').textContent = record ? record.timeline.length + ' EVENTS' : '';
  get('sample-label').textContent = record ? 'Beat-aligned input and triggers' : 'No active route';
  if (!record) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'Route events will appear here.';
    log.append(empty);
    return;
  }
  const duration = Math.max(1, record.result.ticks);
  for (const hazard of world.objects.filter(item => item.type === 'hazard' && item.when?.period)) {
    let begin = null;
    for (let tick = 0; tick <= duration; tick++) {
      const state = record.states[tick];
      const isActive = tick < duration && active(hazard, tick, state.keys, state.avatars[0].mode, world.keyBits);
      if (isActive && begin === null) begin = tick;
      if (!isActive && begin !== null) {
        const dot = mark('marker window');
        dot.title = hazard.id + ' active from tick ' + begin + ' to ' + tick;
        dot.style.left = 100 * begin / duration + '%';
        dot.style.width = 100 * (tick - begin) / duration + '%';
        markerList.append(dot);
        begin = null;
      }
    }
  }
  for (const event of record.timeline) {
    const kind = icon[event.type] ?? 'trigger';
    const dot = mark('marker ' + kind);
    dot.style.left = 100 * event.tick / duration + '%';
    markerList.append(dot);
    const row = document.createElement('button');
    row.className = 'log-button';
    const time = mark('time');
    time.textContent = formatter.format(event.tick / HZ);
    time.removeAttribute('aria-hidden');
    const marker = mark('legend ' + kind);
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = event.id.replaceAll('-', ' ');
    name.title = name.textContent;
    const tag = document.createElement('span');
    tag.className = 'kind';
    tag.textContent = event.type;
    row.append(time, marker, name, tag);
    row.addEventListener('click', () => inspect(event.tick));
    log.append(row);
  }
  if (!record.timeline.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'The elapsed ticks require no input changes or triggers.';
    log.append(empty);
  }
}

function routeStatus(status, inputs = null) {
  preview = null;
  record = inputs ? { ...replay(world, inputs), inputs } : null;
  const proof = get('proof');
  proof.textContent = labels[status] ?? status;
  proof.classList.toggle('alert', ['unresolved', 'unsatisfiable', 'cancelled'].includes(status));
  get('route-time').textContent = record ? formatter.format(record.result.ticks / HZ) + ' s' : '·';
  get('route-inputs').textContent = record?.result.events ?? '·';
  get('route-score').textContent = record?.result.score ?? '·';
  get('replay').disabled = !record;
  get('share').disabled = !record;
  renderTimeline();
  repaint(game.current());
}

function stopPlanning() {
  worker?.terminate();
  worker = null;
  get('solve').textContent = 'Solve';
}

function beginPlanning(continuation) {
  stopPlanning();
  if (world.level.kind === 'circuit') {
    if (!imported && world.level === circuit) routeStatus('cycle', cycleInputs);
    else routeStatus('Circuit solving unavailable');
    return;
  }
  const current = game.current();
  const prefix = continuation ? current.recorded.slice() : [];
  const objective = get('objective').value;
  const key = continuation ? world.level.id + '/' + objective + '/' + stateKey(current.actor) : null;
  if (key && continuations.has(key)) {
    routeStatus('continuation', prefix.concat(continuations.get(key)));
    return;
  }
  const task = new Worker(new URL('./planner.mjs', import.meta.url), { type: 'module' });
  worker = task;
  routeStatus('Searching');
  get('solve').textContent = 'Cancel';
  task.onmessage = ({ data }) => {
    if (worker !== task) return;
    stopPlanning();
    if (data.error) {
      routeStatus('unresolved');
      message(data.error);
      return;
    }
    const { result } = data;
    if (key && result.route) {
      if (continuations.size >= 24) continuations.delete(continuations.keys().next().value);
      continuations.set(key, result.route.inputs);
    }
    routeStatus(continuation && result.route ? 'continuation' : result.outcome,
      result.route ? prefix.concat(result.route.inputs) : null);
    if (result.outcome === 'unresolved') message('Search ended at the declared budget');
  };
  task.onerror = () => {
    if (worker !== task) return;
    stopPlanning();
    routeStatus('unresolved');
    message('Planner worker failed to initialize');
  };
  task.postMessage({ level: canonicalLevel(world.level), objective, root: continuation ? current.actor : undefined });
}

function selectTab(tab) {
  activeTab = tab;
  for (const name of ['studio', 'lab']) {
    get(name).hidden = name !== tab;
    const button = get(name + '-tab');
    button.classList.toggle('current', tab === name);
    button.setAttribute('aria-pressed', String(tab === name));
  }
  if (tab === 'lab') game.pause();
  else repaint(game.current());
}

const editor = setupEditor(get, level => {
  openLevel(level, true);
  selectTab('studio');
  message('Draft ready to playtest');
});

function category(level) {
  if (imported) return 'IMPORTED · UNREVIEWED';
  if (impossible.includes(level)) return 'IMPOSSIBILITY FIXTURE';
  if (custom.includes(level)) return 'ORIGINAL INTERCHANGE';
  if (level.kind === 'circuit') return 'ORIGINAL CIRCUIT';
  return 'ORIGINAL TRACK';
}

function openLevel(level, external = false, solve = true) {
  stopPlanning();
  message('');
  continuations.clear();
  imported = external;
  world = compileLevel(level);
  record = null;
  preview = null;
  const picker = get('levels');
  if (soloLevel) soloLevel.remove();
  if (external) {
    soloLevel = new Option(level.title + ' · imported', 'draft');
    picker.add(soloLevel, 0);
  }
  picker.value = external ? 'draft' : level.id;
  get('level-title').textContent = level.title;
  get('level-description').textContent = level.description;
  get('track-category').textContent = category(level);
  get('track-code').textContent = external ? 'LOCAL JSON' :
    String(library.indexOf(level) + 1).padStart(2, '0') + ' / ' + library.length;
  get('profile').textContent = level.profile === 'auto' ? 'AUTO SCROLL' : 'PLAYER DIRECTED';
  get('bpm').textContent = level.bpm + ' BPM';
  for (const id of ['left-pad', 'right-pad']) get(id).hidden = level.profile === 'auto';
  get('objective').value = 'events';
  get('objective').disabled = level.kind === 'circuit';
  get('alternate').disabled = level.kind === 'circuit';
  editor.load(level, external ? 'Imported · provenance unreviewed' : 'Original catalog level');
  game.load(world);
  if (solve) beginPlanning(false);
}

for (const [title, entries] of [['Studio tracks', authored], ['Circuit', [circuit]], ['Interchange corpus', custom],
  ['Impossible fixtures', impossible]]) {
  const group = document.createElement('optgroup');
  group.label = title;
  for (const level of [relay, ...entries.filter(item => item !== relay)].filter(item => entries.includes(item))) {
    group.append(new Option(level.title, level.id));
  }
  get('levels').append(group);
}

get('levels').addEventListener('change', event => {
  const level = library.find(item => item.id === event.target.value);
  if (level) openLevel(level);
});
for (const tab of ['studio', 'lab']) get(tab + '-tab').addEventListener('click', () => selectTab(tab));
get('solve').addEventListener('click', () => {
  if (!worker) beginPlanning(false);
  else {
    stopPlanning();
    routeStatus('cancelled');
    message('Planner cancelled');
  }
});
get('objective').addEventListener('change', () => beginPlanning(false));
get('alternate').addEventListener('click', () => {
  const picker = get('objective');
  picker.value = OBJECTIVES[(OBJECTIVES.indexOf(picker.value) + 1) % OBJECTIVES.length];
  beginPlanning(false);
});
get('replan').addEventListener('click', () => beginPlanning(true));
get('play').addEventListener('click', () => { preview = null; repaint(game.current()); });
get('reset').addEventListener('click', () => { preview = null; repaint(game.current()); });
get('replay').addEventListener('click', () => {
  if (!record) return;
  preview = null;
  message('');
  game.playRoute(record.inputs);
});
get('scrub').addEventListener('input', event => inspect(Number(event.target.value)));
new ResizeObserver(() => { if (activeTab === 'studio') repaint(game.current()); }).observe(get('viewport'));

function encode(text) {
  const bytes = new TextEncoder().encode(text);
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function decode(encoded) {
  if (!/^[a-zA-Z0-9_-]{1,24000}$/.test(encoded)) throw new Error('Invalid share data');
  const bytes = Uint8Array.from(atob(encoded.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

get('share').addEventListener('click', async () => {
  try {
    if (!record || !source) throw new Error('Source identity unavailable');
    const current = record;
    const level = world.level;
    const objective = get('objective').value;
    const canonical = canonicalLevel(level);
    const levelHash = await digest(canonical);
    const run = await makeRun({ level, levelHash, source, inputs: current.inputs, objective, record: current });
    const text = JSON.stringify({ run, custom: imported ? canonical : null });
    if (text.length > 9000) throw new Error('Share is too large for a link. Export the level from Level lab.');
    const url = new URL(location.href);
    url.hash = 'run=' + encode(text);
    await navigator.clipboard.writeText(url.href);
    message('Source-bound run link copied');
  } catch (error) {
    message(error.message);
  }
});

get('sound').addEventListener('click', async () => {
  try {
    audio.enabled = !audio.enabled;
    if (audio.enabled) await audio.unlock();
    else audio.stop();
    get('sound').textContent = audio.enabled ? 'Sound on' : 'Sound off';
    get('sound').setAttribute('aria-pressed', String(audio.enabled));
    game.restartAudio();
  } catch {
    audio.enabled = false;
    get('sound').textContent = 'Sound unavailable';
  }
});

get('latency').addEventListener('input', event => {
  audio.offset = Number(event.target.value) / 1000;
  get('offset-readout').textContent = event.target.value + ' ms';
  game.restartAudio();
});

async function startup() {
  try {
    const response = await fetch('./version.json', { cache: 'no-store' });
    const version = await response.json();
    if (!/^[a-f0-9]{40}$/.test(version.source)) throw new Error('Invalid source identity');
    source = version.source;
    get('version').textContent = 'v' + version.version + ' · ' + source.slice(0, 12);
  } catch {
    get('version').textContent = 'Local development · source unavailable';
  }
  await loadLink();
}

async function loadLink() {
  if (!location.hash.startsWith('#run=')) {
    openLevel(relay);
    return;
  }
  try {
    const { run, custom } = JSON.parse(decode(location.hash.slice(5)));
    if (run.rules !== RULES || run.source !== source || !OBJECTIVES.includes(run.objective)) {
      throw new Error('Replay source or rules mismatch');
    }
    const level = custom === null ? library.find(item => item.id === run.level) : parseLevel(custom);
    if (!level || level.id !== run.level || await digest(canonicalLevel(level)) !== run.levelHash) {
      throw new Error('Replay level identity mismatch');
    }
    const inputs = decodeInputs(run.inputs, level);
    const played = replay(compileLevel(level), inputs);
    if (JSON.stringify(run.result) !== JSON.stringify(played.result) ||
        await digest(JSON.stringify(played.trace)) !== run.traceHash) throw new Error('Replay trace mismatch');
    openLevel(level, custom !== null, false);
    get('objective').value = run.objective;
    routeStatus('shared', inputs);
    message('Shared replay verified');
  } catch (error) {
    openLevel(relay);
    message(error.message);
  }
}

window.addEventListener('hashchange', loadLink);
startup();
