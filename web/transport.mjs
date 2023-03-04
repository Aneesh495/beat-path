import { initialState, advance } from '../src/model.mjs';
import { HZ, INPUT } from '../src/rules.mjs';

const tickDuration = 1000 / HZ;
const keys = new Map([
  ['Space', INPUT.HOLD], ['ArrowUp', INPUT.HOLD], ['KeyW', INPUT.HOLD],
  ['ArrowLeft', INPUT.LEFT], ['KeyA', INPUT.LEFT], ['ArrowRight', INPUT.RIGHT], ['KeyD', INPUT.RIGHT]
]);

export function transport({ get, audio, repaint, message, clearInspection }) {
  let world;
  let actor;
  let checkpoint;
  let lastTime;
  let accumulator;
  let frame;
  let route;
  let actorKind = 'player';
  let replayIsPlayer = false;
  let running = false;
  let recorded = [];
  let practicing = false;
  const down = new Set();
  const held = new Map();
  let queued = 0;

  function current() {
    return { actor, checkpoint, running, actorKind, replayIsPlayer, recorded, practicing };
  }

  function refresh() {
    get('play').innerHTML = running ? 'Pause' : '<span aria-hidden="true">▶</span> Play track';
    get('resume').disabled = !checkpoint || running;
    repaint(current());
  }

  function stop() {
    running = false;
    cancelAnimationFrame(frame);
    audio.stop();
  }

  function reset({ refreshScene = true } = {}) {
    stop();
    clearInspection();
    actor = initialState(world);
    actorKind = 'player';
    checkpoint = null;
    recorded = [];
    practicing = false;
    queued = 0;
    if (refreshScene) refresh();
  }

  function selectMask() {
    if (actor.tick % world.level.grid !== 0) return actor.input;
    let flags = queued;
    for (const code of down) flags |= keys.get(code);
    for (const mask of held.values()) flags |= mask;
    queued = 0;
    if (world.level.profile === 'auto') return flags & INPUT.HOLD;
    if ((flags & (INPUT.LEFT | INPUT.RIGHT)) === (INPUT.LEFT | INPUT.RIGHT)) return flags & INPUT.HOLD;
    return flags;
  }

  function runFrame(now) {
    if (!running) return;
    if (lastTime === undefined) lastTime = now;
    accumulator += Math.min(150, now - lastTime);
    lastTime = now;
    while (accumulator + .001 >= tickDuration && running) {
      accumulator -= tickDuration;
      const command = actorKind === 'replay' ? route[actor.tick] : selectMask();
      if (command === undefined) {
        stop();
        break;
      }
      const tick = advance(world, actor, command, true);
      if (actorKind === 'player' && !practicing && world.level.kind === 'finite') recorded.push(command);
      actor = tick.state;
      if (tick.events.some(event => event.type === 'checkpoint')) checkpoint = actor;
      if (actor.phase !== 'live' || actorKind === 'replay' && actor.tick === route.length) stop();
      if (actor.phase === 'dead') message('Collision at ' + tick.hazard.replaceAll('-', ' '));
      if (actor.phase === 'complete') message(actorKind === 'replay' ?
        (replayIsPlayer ? 'Player replay complete' : 'Solver replay complete') :
        practicing ? 'Practice clear from checkpoint' : 'Track complete');
    }
    audio.schedule();
    refresh();
    if (running) frame = requestAnimationFrame(runFrame);
  }

  function start() {
    clearInspection();
    running = true;
    accumulator = 0;
    lastTime = undefined;
    audio.start(world.level, actor.tick);
    frame = requestAnimationFrame(runFrame);
    refresh();
  }

  function play() {
    if (!world || get('studio').hidden) return;
    if (running) {
      stop();
      refresh();
      return;
    }
    if (actor.phase !== 'live' || actorKind !== 'player') reset({ refreshScene: false });
    start();
  }

  function clearInput() {
    down.clear();
    held.clear();
    queued = 0;
    document.querySelectorAll('.pad.held').forEach(pad => pad.classList.remove('held'));
  }

  window.addEventListener('keydown', event => {
    if (get('studio').hidden || event.ctrlKey || event.metaKey || event.altKey ||
        event.target?.closest?.('input,textarea,select,button,a')) return;
    if (keys.has(event.code)) {
      event.preventDefault();
      if (!down.has(event.code)) queued |= keys.get(event.code);
      down.add(event.code);
    } else if (!event.repeat && event.code === 'KeyR') reset();
    else if (!event.repeat && event.code === 'KeyP') play();
  });
  window.addEventListener('keyup', event => down.delete(event.code));
  window.addEventListener('blur', clearInput);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && running) {
      clearInput();
      stop();
      refresh();
    }
  });

  for (const [id, mask] of [['left-pad', INPUT.LEFT], ['right-pad', INPUT.RIGHT], ['hold-pad', INPUT.HOLD]]) {
    const button = get(id);
    button.addEventListener('pointerdown', event => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      held.set(event.pointerId, mask);
      queued |= mask;
      button.classList.add('held');
    });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(name, event => {
        held.delete(event.pointerId);
        if (![...held.values()].includes(mask)) button.classList.remove('held');
      });
    }
  }
  get('play').addEventListener('click', () => { get('play').blur(); play(); });
  get('reset').addEventListener('click', () => { message('Track reset'); reset(); });
  get('resume').addEventListener('click', () => {
    if (!checkpoint || running) return;
    actor = checkpoint;
    actorKind = 'player';
    practicing = true;
    recorded = [];
    clearInput();
    message('Practice from ' + checkpoint.checkpoint.replaceAll('-', ' '));
    start();
  });
  return {
    load(compiled) {
      world = compiled;
      clearInput();
      reset();
    },
    playRoute(inputs, player = false) {
      reset({ refreshScene: false });
      actorKind = 'replay';
      replayIsPlayer = player;
      route = inputs;
      start();
    },
    pause() {
      stop();
      refresh();
    },
    restartAudio() {
      if (running) audio.start(world.level, actor.tick);
    },
    current
  };
}
