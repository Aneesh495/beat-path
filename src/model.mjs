import { INPUT, MASKS, MAX_SIZE, MAX_X_STEP, clamp } from './rules.mjs';
import { active, boundsGap, contact, overlaps, position, sweepBody } from './contacts.mjs';
import { applyMotion } from './movement.mjs';

const persistent = new Set(['token', 'key', 'checkpoint']);
const primaryOnly = new Set(['dual', 'camera', 'loop', 'checkpoint']);

export function initialState({ level }) {
  const { spawn } = level;
  return {
    tick: 0, input: 0, phase: 'live', score: 0, keys: 0n, collected: 0n, checkpoint: null,
    camera: 0, laps: 0,
    avatars: [{ ...spawn, vy: 0, grounded: spawn.y === (spawn.g > 0 ? level.floor - spawn.size :
      level.ceiling + spawn.size), used: 0n, air: true, tempo: 2 }]
  };
}

export function legalInput(level, state, mask) {
  return MASKS[level.profile].includes(mask) && (state.tick % level.grid === 0 || mask === state.input);
}

function signatureAvatar(avatar) {
  return [avatar.x, avatar.y, avatar.g, avatar.mode, avatar.speed, avatar.size, avatar.vy,
    Number(avatar.grounded), avatar.used.toString(36), Number(avatar.air), avatar.tempo].join(',');
}

export function stateKey(state, includeTick = true) {
  return [includeTick ? state.tick : '', state.input, state.phase, state.keys.toString(36),
    state.collected.toString(36), state.score, state.camera, state.checkpoint ?? '',
    // Absolute keys retain progress; relative recurrence intentionally quotients laps.
    includeTick ? state.laps : '',
    ...state.avatars.map(signatureAvatar)].join('/');
}

function moveAvatar(world, state, avatar, mask, rows, index) {
  const held = !!(mask & INPUT.HOLD);
  const wasHeld = !!(state.input & INPUT.HOLD);
  const physics = applyMotion(world.level, avatar, held, held && !wasHeld, wasHeld && !held);
  const direction = world.level.profile === 'auto' ? 1 : Number(!!(mask & INPUT.RIGHT)) - Number(!!(mask & INPUT.LEFT));
  const dx = direction * Math.min(MAX_X_STEP, Math.floor(avatar.speed * avatar.tempo / 2));
  const dy = Math.trunc(physics.avatar.vy * avatar.tempo / 2);
  const candidates = world.nearby(Math.min(avatar.x, avatar.x + dx) - MAX_SIZE, Math.max(avatar.x, avatar.x + dx) + MAX_SIZE);
  const blocks = candidates.filter(item => item.type === 'block');
  const path = sweepBody(world.level, physics.avatar, blocks, dx, dy, physics.blink);
  const next = {
    ...physics.avatar, ...path.end,
    vy: path.clipped ? 0 : physics.avatar.vy,
    grounded: path.support, air: path.support || physics.avatar.air
  };
  const sensors = [];
  let clearance = null;
  if (path.crushed) return { avatar: next, fatal: path.crushed.id, sensors, clearance: 0 };
  for (const item of candidates) {
    if (item.type === 'block' || (index && primaryOnly.has(item.type))) continue;
    if (!active(item, state.tick, state.keys, avatar.mode, world.keyBits)) continue;
    const first = position(item, state.tick);
    const last = position(item, state.tick + 1);
    const hit = contact(path, next.size, first, last, physics.blink !== null);
    if (item.type === 'hazard') {
      if (hit) return { avatar: next, fatal: item.id, sensors, clearance: 0 };
      if (rows) {
        const gap = Math.min(
          boundsGap(path.start, path.elbow, next.size, first, last),
          boundsGap(path.elbow, path.end, next.size, first, last));
        clearance = Math.min(clearance ?? Infinity, gap);
      }
    } else if (hit) sensors.push(item);
  }
  return { avatar: next, sensors, clearance, fatal: null };
}

function applySensor(world, next, item, index, events) {
  const body = next.avatars[index];
  if (!body) return;
  if (persistent.has(item.type) && next.collected & item.bit) return;
  if (!persistent.has(item.type) && item.type !== 'loop' && body.used & item.bit) return;
  if (persistent.has(item.type)) next.collected |= item.bit;
  else if (item.type !== 'loop') body.used |= item.bit;
  const value = item.value;
  switch (item.type) {
    case 'key': next.keys |= item.bit; break;
    case 'token': next.score += value; break;
    case 'mode': body.mode = value; body.air = true; break;
    case 'gravity':
      body.g = value === 'flip' ? -body.g : value;
      body.grounded = false;
      break;
    case 'speed': body.speed = value; break;
    case 'tempo': body.tempo = value; break;
    case 'pad': body.vy = -body.g * value; body.grounded = false; break;
    case 'size':
      body.size = value;
      body.x = Math.max(value, body.x);
      body.y = clamp(body.y, world.level.ceiling + value, world.level.floor - value);
      break;
    case 'camera': next.camera = value; break;
    case 'checkpoint': next.checkpoint = item.id; break;
    case 'dual':
      if (value === 'off') next.avatars.length = 1;
      else if (next.avatars.length === 1) {
        const other = value === 'mirror' ? { y: world.level.ceiling + world.level.floor - body.y,
          g: -body.g, vy: -body.vy } : {};
        next.avatars.push({ ...body, ...other });
      }
      break;
    case 'loop': {
      const offset = value - body.x;
      for (const avatar of next.avatars) avatar.x += offset;
      next.laps++;
      break;
    }
  }
  events?.push({ tick: next.tick, id: item.id, type: item.type, avatar: index });
}

export function advance(world, state, mask, capture = false) {
  if (state.phase !== 'live') return { state, events: [], clearance: null, hazard: null };
  if (!legalInput(world.level, state, mask)) throw new Error('Illegal input at tick ' + state.tick);
  const events = capture ? [] : null;
  const movements = state.avatars.map((body, index) => moveAvatar(world, state, body, mask, capture, index));
  const next = { ...state, input: mask, tick: state.tick + 1, avatars: movements.map(result => result.avatar) };
  let hazardAvatar = movements.findIndex(result => result.fatal);
  let hazard = hazardAvatar < 0 ? null : movements[hazardAvatar].fatal;
  if (!hazard) {
    for (let index = 0; index < movements.length; index++) {
      for (const item of movements[index].sensors) applySensor(world, next, item, index, events);
    }
    for (const [index, avatar] of next.avatars.entries()) {
      const objects = world.nearby(avatar.x - avatar.size, avatar.x + avatar.size);
      const block = objects.find(item => item.type === 'block' && overlaps(avatar.x, avatar.y, avatar.size, item));
      if (block) {
        hazard = block.id;
        hazardAvatar = index;
        break;
      }
    }
  }
  if (!hazard && world.level.kind === 'circuit') {
    hazardAvatar = next.avatars.findIndex(body => body.x > world.level.length);
    if (hazardAvatar >= 0) hazard = 'missed-loop';
  }
  if (hazard) {
    next.phase = 'dead';
    events?.push({ tick: next.tick, id: hazard, type: 'collision', avatar: hazardAvatar });
  } else if (world.level.kind === 'finite') {
    if (next.avatars.every(body => body.x >= world.level.length) && (next.keys & world.required) === world.required) next.phase = 'complete';
    else if (next.tick >= world.level.horizon) next.phase = 'expired';
  }
  const gaps = movements.map(row => row.clearance).filter(gap => gap !== null);
  return { state: next, events: events ?? [], clearance: gaps.length ? Math.min(...gaps) : null, hazard };
}
