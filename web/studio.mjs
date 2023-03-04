import { authored, circuit, custom, impossible, library, relay } from '../levels/index.mjs';
import { cycleInputs } from '../levels/relay.mjs';
import { active } from '../src/contacts.mjs';
import { canonicalLevel, compileLevel } from '../src/level.mjs';
import { stateKey } from '../src/model.mjs';
import { beatAt, replay } from '../src/replay.mjs';
import { HZ } from '../src/rules.mjs';
import { OBJECTIVES } from '../src/solver.mjs';
import { setupEditor } from './editor.mjs';
import { downloadJson } from './files.mjs';
import { decodeLink, encodeLink, readRun, RUN_FILE_LIMIT, serializeRun } from './run-file.mjs';
import { BeatAudio } from './music.mjs';
import { sceneRenderer } from './scene.mjs';
import { transport } from './transport.mjs';

const get = id => document.getElementById(id);
const audio = new BeatAudio();
const draw = sceneRenderer(get('scene'));
const formatter = new Intl.NumberFormat('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const labels = { exact: 'Exact route', feasible: 'Verified route', unsatisfiable: 'No legal route',
  unresolved: 'Unresolved', cancelled: 'Cancelled', cycle: 'Cycle replay', player: 'Player clear', shared: 'Shared replay', continuation: 'Verified continuation' };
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

function repaint({ actor, actorKind, replayIsPlayer, running, practicing }) {
  const show = preview ?? actor;
  if (!show) return;
  const ghost = running && actorKind === 'player' && record?.states[actor.tick];
  draw(world, show, record, ghost);
  const state = preview ? 'INSPECTING' : show.phase !== 'live' ? show.phase.toUpperCase()
    : running ? playbackLabel(actorKind, replayIsPlayer, practicing) : show.tick ? 'PAUSED' : 'READY';
  get('phase').textContent = state;
  get('avatar-label').textContent = show.avatars.map(body => body.mode.toUpperCase()).join(' + ');
  get('clock').textContent = ballPosition(show.tick);
  const body = show.avatars[0];
  get('scene').setAttribute('aria-label', 'Beat Path scene, primary at ' + body.x + ', ' + body.y);
  get('tick-readout').textContent = 'TICK ' + String(show.tick).padStart(3, '0');
  const author = record?.objective === 'player' ? 'player' : 'solver';
  get('model-note').textContent = ghost ? 'Light outline · ' + author : record ? 'Dotted line · ' + author + ' route' : 'Live model';
  get('timeline-position').textContent = formatter.format(show.tick / HZ) + ' s';
  if (record && !preview) get('scrub').value = Math.min(show.tick, record.result.ticks);
  get('replan').disabled = running || actor.phase !== 'live' || actorKind !== 'player' || !actor.tick || practicing || world.level.kind !== 'finite';
  get('use-clear').hidden = actorKind !== 'player' || actor.phase !== 'complete' || practicing || record?.objective === 'player';
}

function playbackLabel(actorKind, replayIsPlayer, practicing) {
  if (actorKind === 'replay') return replayIsPlayer ? 'PLAYER REPLAY' : 'SOLVER REPLAY';
  return practicing ? 'PRACTICE RUN' : 'PLAYER RUN';
}

const game = transport({ get, audio, repaint, message, clearInspection: () => { preview = null; } });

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

function routeStatus(status, inputs = null, objective = get('objective').value) {
  preview = null;
  record = inputs ? { ...replay(world, inputs), inputs, objective } : null;
  const proof = get('proof');
  proof.textContent = labels[status] ?? status;
  proof.classList.toggle('alert', ['unresolved', 'unsatisfiable', 'cancelled'].includes(status));
  get('route-time').textContent = record ? formatter.format(record.result.ticks / HZ) + ' s' : '·';
  get('route-inputs').textContent = record?.result.events ?? '·';
  get('route-score').textContent = record?.result.score ?? '·';
  get('replay').disabled = !record;
  get('share').disabled = !record;
  get('save-run').disabled = !record;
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
get('use-clear').addEventListener('click', () => {
  const { actor, actorKind, practicing, recorded } = game.current();
  if (actorKind !== 'player' || actor.phase !== 'complete' || practicing) return;
  stopPlanning();
  routeStatus('player', recorded.slice(), 'player');
  message('Player clear ready to share');
});
get('replay').addEventListener('click', () => {
  if (!record) return;
  preview = null;
  message('');
  game.playRoute(record.inputs, record.objective === 'player');
});
get('scrub').addEventListener('input', event => inspect(Number(event.target.value)));
new ResizeObserver(() => { if (activeTab === 'studio') repaint(game.current()); }).observe(get('viewport'));

const currentRun = () => serializeRun({ level: world?.level, source, record, imported });

async function openRun(text) {
  const played = await readRun(text, source, library);
  openLevel(played.level, played.imported, false);
  if (played.run.objective !== 'player') get('objective').value = played.run.objective;
  selectTab('studio');
  routeStatus('shared', played.inputs, played.run.objective);
  message('Shared replay verified');
}

get('share').addEventListener('click', async () => {
  try {
    const url = new URL(location.href);
    url.hash = 'run=' + encodeLink(await currentRun());
    await navigator.clipboard.writeText(url.href);
    message('Source-bound run link copied');
  } catch (error) {
    message(error.message);
  }
});

get('save-run').addEventListener('click', async () => {
  const id = world?.level.id;
  try {
    downloadJson(await currentRun(), id + '.beat-run.json');
    get('run-file-actions').hidePopover();
    message('Source-bound run file saved');
  } catch (error) {
    message(error.message);
  }
});

get('open-run').addEventListener('click', () => get('run-input').click());
get('run-input').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  get('run-file-actions').hidePopover();
  try {
    if (file.size > RUN_FILE_LIMIT) throw new Error('Run file exceeds the byte limit');
    await openRun(await file.text());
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
    await openRun(decodeLink(location.hash.slice(5)));
  } catch (error) {
    openLevel(relay);
    message(error.message);
  }
}

window.addEventListener('hashchange', loadLink);
startup();
