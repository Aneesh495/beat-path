import { advance, initialState, stateKey } from './model.mjs';
import { actionLabel, HEARTBEAT_LIMIT, HZ, MASKS, RULES } from './rules.mjs';

export function encodeInputs(inputs) {
  const output = [];
  let count = 0;
  for (const mask of inputs) {
    if (!MASKS.directed.includes(mask)) throw new Error('Invalid input mask');
    if (++count > HEARTBEAT_LIMIT) throw new Error('Replay exceeds input limit');
    const last = output.at(-1);
    if (last?.[1] === mask) last[0]++;
    else output.push([1, mask]);
  }
  return output;
}

export function decodeInputs(encoded, level, cap = level.kind === 'finite' ? level.horizon : HEARTBEAT_LIMIT) {
  const maximum = level.kind === 'finite' ? level.horizon : HEARTBEAT_LIMIT;
  if (!Number.isSafeInteger(cap) || cap < 0 || cap > maximum) throw new Error('Invalid replay input cap');
  if (!Array.isArray(encoded) || encoded.length > cap) throw new Error('Invalid encoded input list');
  const inputs = [];
  for (const pair of encoded) {
    if (!Array.isArray(pair) || pair.length !== 2 || !Number.isSafeInteger(pair[0]) ||
        pair[0] < 1 || inputs.length + pair[0] > cap || !MASKS[level.profile].includes(pair[1])) {
      throw new Error('Invalid input run');
    }
    if (inputs.length && inputs.at(-1) === pair[1]) throw new Error('Adjacent input runs must differ');
    if (inputs.length % level.grid !== 0) throw new Error('Input edge falls off the decision grid');
    for (let count = 0; count < pair[0]; count++) inputs.push(pair[1]);
  }
  return inputs;
}

export function traceRow(state) {
  return [
    state.tick, state.input, state.phase, state.score, state.keys.toString(16), state.collected.toString(16),
    state.checkpoint, state.camera, state.laps,
    state.avatars.map(body => [body.x, body.y, body.vy || 0, body.g, body.mode, body.speed,
      body.size, Number(body.grounded), body.used.toString(16), Number(body.air), body.tempo])
  ];
}

export function replay(world, inputs, actor = initialState(world)) {
  const states = [actor];
  const trace = [traceRow(actor)];
  const timeline = [];
  let state = actor;
  let events = 0;
  let minClearance = null;
  for (const mask of inputs) {
    if (state.phase !== 'live') throw new Error('Input after terminal tick ' + state.tick);
    if (state.input !== mask) {
      events++;
      timeline.push({ tick: state.tick, id: actionLabel(mask), type: 'input', avatar: 0 });
    }
    const step = advance(world, state, mask, true);
    state = step.state;
    states.push(state);
    timeline.push(...step.events);
    trace.push(traceRow(state));
    if (step.clearance !== null) minClearance = Math.min(minClearance ?? Infinity, step.clearance);
  }
  const result = { phase: state.phase, ticks: state.tick, events, score: state.score, checkpoint: state.checkpoint,
    laps: state.laps, clearanceLowerBound: minClearance };
  return { state, states, timeline, trace, result };
}

export function timingSlack(world, inputs, { avoidTokens = false } = {}) {
  if (world.level.kind !== 'finite' || inputs.length === 0) return null;
  const grid = world.level.grid;
  const edges = inputs.map((mask, index) => index && mask !== inputs[index - 1] ? index : null).filter(x => x !== null);
  if (inputs[0]) edges.unshift(0);
  const byEdge = [];
  for (const index of edges.slice(0, 32)) {
    const previous = inputs[index - 1] ?? 0;
    const next = inputs[index];
    const checks = [-grid, grid].map(displacement => {
      const changed = inputs.slice();
      const shifted = index + displacement;
      if (shifted < 0 || shifted >= inputs.length) return false;
      const left = Math.min(index, shifted);
      const right = Math.max(index, shifted);
      const displaced = displacement < 0 ? previous : next;
      if (changed.slice(left, right).some(mask => mask !== displaced)) return false;
      changed.fill(displacement < 0 ? next : previous, left, right);
      let state = initialState(world);
      for (let tick = 0; tick < world.level.horizon && state.phase === 'live'; tick++) {
        state = advance(world, state, changed[tick] ?? changed.at(-1)).state;
      }
      return state.phase === 'complete' && (!avoidTokens || state.score === 0);
    });
    byEdge.push({ tick: index, early: checks[0], late: checks[1] });
  }
  return { grid, tested: byEdge.length, total: edges.length, edges: byEdge };
}

export function recurrence(level, state, other) {
  if (!other || level.kind !== 'circuit' || state.laps <= other.laps) return false;
  const delta = state.tick - other.tick;
  if (delta <= 0 || delta % level.grid !== 0 || stateKey(state, false) !== stateKey(other, false)) return false;
  for (const item of level.objects) {
    if (item.when?.period && delta % item.when.period !== 0) return false;
    if (item.motion && delta % (2 * item.motion.halfPeriod) !== 0) return false;
  }
  return true;
}

export function beatAt(tick, bpm) {
  return tick * bpm / (HZ * 60);
}

export async function digest(text) {
  const hash = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map(value => value.toString(16).padStart(2, '0')).join('');
}

export async function makeRun({ level, levelHash, source, inputs, objective, record }) {
  const traceHash = await digest(JSON.stringify(record.trace));
  return { rules: RULES, source, level: level.id, levelHash, objective,
    inputs: encodeInputs(inputs), result: record.result, traceHash };
}
