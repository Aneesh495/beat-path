// Reference interpreter. It deliberately does not import the production collision or simulation modules.
function inside(body, rect) {
  return body.x - body.size < rect.x + rect.w && body.x + body.size > rect.x &&
    body.y - body.size < rect.y + rect.h && body.y + body.size > rect.y;
}

function location(item, time) {
  const result = { x: item.x, y: item.y, w: item.w, h: item.h };
  if (item.motion) {
    const { axis, halfPeriod, travel } = item.motion;
    const direction = Math.floor(time / halfPeriod) % 2;
    const elapsed = time % halfPeriod;
    const numerator = (direction === 0 ? elapsed : halfPeriod - elapsed) * travel;
    result[axis] += Math.floor(numerator / halfPeriod);
  }
  return result;
}

// Clip the relative segment to four open half planes using rational comparisons.
function segment(a, b, first, last, half) {
  let enter = [0, 1];
  let exit = [1, 1];
  const less = (lhs, rhs) => lhs[0] * rhs[1] < rhs[0] * lhs[1];
  for (const axis of ['x', 'y']) {
    const side = axis === 'x' ? first.w : first.h;
    const origin = (a[axis] - first[axis]) * 2;
    const end = (b[axis] - last[axis]) * 2;
    const delta = end - origin;
    const min = -half * 2;
    const max = (side + half) * 2;
    if (!delta) {
      if (origin <= min || origin >= max) return false;
    } else {
      const denominator = Math.abs(delta);
      const from = [(delta > 0 ? min - origin : origin - max), denominator];
      const until = [(delta > 0 ? max - origin : origin - min), denominator];
      if (less(enter, from)) enter = from;
      if (less(until, exit)) exit = until;
      if (!less(enter, exit)) return false;
    }
  }
  return true;
}

function intersects(a, elbow, b, item, time, blink) {
  const first = location(item, time);
  const last = location(item, time + 1);
  const mid = { ...first, x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 };
  if (segment(a, elbow, first, mid, b.size)) return true;
  if (blink) return inside(b, last);
  return segment(elbow, b, mid, last, b.size);
}

function closed(level, body) {
  return body.x < body.size || body.x > level.length + 24 || body.y < level.ceiling + body.size ||
    body.y > level.floor - body.size;
}

function nudge(level, body, solids, axis, distance) {
  const step = Math.sign(distance);
  for (let count = 0; count < Math.abs(distance); count++) {
    body[axis] += step;
    if (closed(level, body) || solids.some(item => inside(body, item))) {
      body[axis] -= step;
      return false;
    }
  }
  return true;
}

function freeBody(level, previous, command, last, solids) {
  const body = { ...previous };
  const press = Boolean(command & 1) && !(last & 1);
  const lift = Boolean(command & 1);
  const g = body.g;
  const start = { x: body.x, y: body.y };
  let velocity = body.vy * g + 1;
  let teleport = false;
  if (body.mode === 'stride' && previous.grounded && press) velocity = -7;
  if (body.mode === 'boost') {
    if (previous.grounded && press) velocity = -9;
    if (!lift && (last & 1)) velocity = Math.max(velocity, -3);
  }
  if (body.mode === 'sail' && lift) velocity -= 2;
  if (body.mode === 'glide') {
    if (press) velocity = -6;
    if (lift) velocity = Math.min(velocity, 2);
  }
  if (body.mode === 'roll' && press) {
    body.g *= -1;
    velocity = -3;
  }
  if (body.mode === 'hop' && lift && previous.grounded) velocity = -5;
  if (body.mode === 'beam') velocity = lift ? -4 : 4;
  if (body.mode === 'vault') {
    velocity++;
    if (press && (previous.grounded || previous.air)) velocity = -10;
    if (press && !previous.grounded) body.air = false;
  }
  if (body.mode === 'blink' && press) {
    teleport = true;
    body.g *= -1;
    velocity = 0;
  }
  body.vy = teleport ? 0 : Math.max(-18, Math.min(18, velocity * g));
  const horizontal = level.profile === 'auto' ? 1 : [0, 0, -1, -1, 1, 1][command];
  nudge(level, body, solids, 'x', horizontal * Math.min(12, Math.floor(body.speed * body.tempo / 2)));
  const elbow = { x: body.x, y: body.y };
  if (teleport) {
    body.y = body.g === 1 ? level.floor - body.size : level.ceiling + body.size;
  } else if (!nudge(level, body, solids, 'y', Math.trunc(body.vy * body.tempo / 2))) {
    body.vy = 0;
  }
  const probe = { ...body, y: body.y + body.g };
  body.grounded = closed(level, probe) || solids.some(item => inside(probe, item));
  if (body.grounded) body.air = true;
  return { body, start, elbow, teleport };
}

function sensorAllows(item, tick, keys, mode) {
  if (!item.when) return true;
  const { key, period, offset, on } = item.when;
  if (key && !keys.has(key)) return false;
  if (item.when.mode && item.when.mode !== mode) return false;
  if (period) {
    const shifted = tick + offset;
    const phase = shifted - Math.floor(shifted / period) * period;
    if (phase >= on) return false;
  }
  return true;
}

function activate(level, next, item, bodyIndex, timeline) {
  const body = next.bodies[bodyIndex];
  if (!body) return;
  const persistent = ['key', 'token', 'checkpoint'].includes(item.type);
  const locked = persistent ? next.collected : body.used;
  if (locked.has(item.id)) return;
  if (item.type !== 'loop') locked.add(item.id);
  const value = item.value;
  if (item.type === 'key') next.keys.add(item.id);
  if (item.type === 'token') next.score += value;
  if (item.type === 'checkpoint') next.checkpoint = item.id;
  if (item.type === 'mode') {
    body.mode = value;
    body.air = true;
  }
  if (item.type === 'gravity') {
    body.g = value === 'flip' ? -body.g : value;
    body.grounded = false;
  }
  if (item.type === 'pad') {
    body.vy = -value * body.g;
    body.grounded = false;
  }
  if (item.type === 'speed') body.speed = value;
  if (item.type === 'tempo') body.tempo = value;
  if (item.type === 'camera') next.camera = value;
  if (item.type === 'size') {
    body.size = value;
    body.x = Math.max(value, body.x);
    if (body.y < level.ceiling + value) body.y = level.ceiling + value;
    if (body.y > level.floor - value) body.y = level.floor - value;
  }
  if (item.type === 'dual') {
    if (value === 'off') next.bodies.splice(1);
    else if (next.bodies.length === 1) {
      const other = { ...body, used: new Set(body.used) };
      if (value === 'mirror') {
        other.y = level.floor + level.ceiling - body.y;
        other.g *= -1;
        other.vy *= -1;
      }
      next.bodies.push(other);
    }
  }
  if (item.type === 'loop') {
    const shift = value - body.x;
    next.bodies.forEach(avatar => { avatar.x += shift; });
    next.laps++;
  }
  timeline.push({ tick: next.tick, id: item.id, type: item.type, avatar: bodyIndex });
}

function encodeFlags(objects, set) {
  return objects.reduceRight((memo, item) => (memo << 1n) | BigInt(set.has(item.id)), 0n).toString(16);
}

function row(level, actor) {
  return [actor.tick, actor.command, actor.phase, actor.score, encodeFlags(level.objects, actor.keys),
    encodeFlags(level.objects, actor.collected), actor.checkpoint, actor.camera, actor.laps,
    actor.bodies.map(body => [body.x, body.y, body.vy || 0, body.g, body.mode, body.speed, body.size,
      Number(body.grounded), encodeFlags(level.objects, body.used), Number(body.air), body.tempo])];
}

function initial(level) {
  const body = { ...level.spawn, used: new Set(), vy: 0, tempo: 2, air: true };
  body.grounded = body.y === (body.g === 1 ? level.floor - body.size : level.ceiling + body.size);
  return {
    tick: 0, phase: 'live', command: 0, bodies: [body], keys: new Set(), collected: new Set(),
    score: 0, checkpoint: null, camera: 0, laps: 0
  };
}

function advance(level, actor, command, timeline) {
  if (actor.phase !== 'live') throw new Error('Reference input after terminal state');
  if (![0, 1, ...(level.profile === 'directed' ? [2, 3, 4, 5] : [])].includes(command) ||
      (actor.tick % level.grid && command !== actor.command)) {
    throw new Error('Reference rejected off-grid input');
  }
  const solids = level.objects.filter(item => item.type === 'block');
  const sensors = level.objects.filter(item => item.type !== 'block');
  const moves = actor.bodies.map(body => freeBody(level, body, command, actor.command, solids));
  const next = {
    ...actor, tick: actor.tick + 1, command, keys: new Set(actor.keys), collected: new Set(actor.collected),
    bodies: moves.map(item => ({ ...item.body, used: new Set(item.body.used) }))
  };
  const touched = [];
  let crash;
  let crashIndex = -1;
  for (const [index, move] of moves.entries()) {
    touched[index] = [];
    const solid = solids.find(item => inside(move.body, item));
    if (solid) {
      crash = solid.id;
      crashIndex = index;
      break;
    }
    for (const item of sensors) {
      if (index && ['dual', 'camera', 'loop', 'checkpoint'].includes(item.type)) continue;
      if (!sensorAllows(item, actor.tick, actor.keys, actor.bodies[index].mode)) continue;
      if (!intersects(move.start, move.elbow, move.body, item, actor.tick, move.teleport)) continue;
      if (item.type === 'hazard') {
        crash = item.id;
        crashIndex = index;
        break;
      }
      touched[index].push(item);
    }
    if (crash) break;
  }
  if (!crash) {
    for (const [index, batch] of touched.entries()) {
      for (const item of batch) activate(level, next, item, index, timeline);
    }
    for (const body of next.bodies) {
      crash ??= solids.find(item => inside(body, item))?.id;
    }
  }
  if (!crash && level.kind === 'circuit' && next.bodies.some(body => body.x > level.length)) crash = 'missed-loop';
  if (crash) {
    next.phase = 'dead';
    timeline.push({ tick: next.tick, id: crash, type: 'collision', avatar: crashIndex });
  } else if (level.kind === 'finite') {
    if (next.bodies.every(body => body.x >= level.length) && level.required.every(id => next.keys.has(id))) {
      next.phase = 'complete';
    } else if (next.tick >= level.horizon) next.phase = 'expired';
  }
  return next;
}

export function independentReplay(level, inputs) {
  let actor = initial(level);
  const trace = [row(level, actor)];
  const timeline = [];
  let events = 0;
  for (const mask of inputs) {
    if (mask !== actor.command) events++;
    actor = advance(level, actor, mask, timeline);
    trace.push(row(level, actor));
  }
  return {
    trace, timeline, result: {
      phase: actor.phase, ticks: actor.tick, events, score: actor.score, checkpoint: actor.checkpoint, laps: actor.laps
    }
  };
}

function tuple(objective, actor, events) {
  const scoreCost = -actor.score || 0;
  if (objective === 'collect') return [scoreCost, events, actor.tick];
  if (objective === 'time') return [actor.tick, events, scoreCost];
  if (objective === 'avoid') return [events, actor.tick];
  return [events, actor.tick, scoreCost];
}

function wins(candidate, best) {
  if (!best) return true;
  const index = candidate.findIndex((value, i) => value !== best[i]);
  return index >= 0 && candidate[index] < best[index];
}

export function backwardAudit(level, objective, cap = 250_000, countRoutes = false, rank = null) {
  const counts = new Map();
  const first = new Map();
  const outgoing = new Map();
  const edges = new Map();
  const costs = new Map();
  const states = new Map();
  const terminals = [];
  const entry = initial(level);
  const queue = [entry];
  const start = JSON.stringify(row(level, entry));
  states.set(start, entry);
  let transitions = 0;
  for (let index = 0; index < queue.length; index++) {
    const actor = queue[index];
    const key = JSON.stringify(row(level, actor));
    if (actor.phase === 'complete') {
      terminals.push(key);
      continue;
    }
    if (actor.phase !== 'live') continue;
    const alphabet = actor.tick % level.grid ? [actor.command] : level.profile === 'directed' ? [0, 1, 2, 3, 4, 5] : [0, 1];
    for (const mask of alphabet) {
      if (++transitions > cap) return { outcome: 'unresolved', transitions, states: states.size };
      const child = advance(level, actor, mask, []);
      if (objective === 'avoid' && child.score) continue;
      const target = JSON.stringify(row(level, child));
      const event = Number(mask !== actor.command);
      if (!states.has(target)) {
        states.set(target, child);
        queue.push(child);
      }
      if (!edges.has(target)) edges.set(target, []);
      edges.get(target).push([key, event, mask]);
      if (rank !== null) {
        if (!outgoing.has(key)) outgoing.set(key, []);
        outgoing.get(key).push({ target, event, mask });
      }
    }
  }
  for (const key of terminals) {
    costs.set(key, tuple(objective, states.get(key), 0));
    if (countRoutes) counts.set(key, 1n);
  }
  const eventIndex = ['time', 'collect'].includes(objective) ? 1 : 0;
  for (let index = queue.length - 1; index >= 0; index--) {
    const target = JSON.stringify(row(level, queue[index]));
    const cost = costs.get(target);
    if (!cost) continue;
    for (const [parent, event, mask] of edges.get(target) ?? []) {
      const candidate = cost.slice();
      candidate[eventIndex] += event;
      if (wins(candidate, costs.get(parent))) {
        costs.set(parent, candidate);
        if (countRoutes) {
          counts.set(parent, counts.get(target));
          if (parent === start) {
            first.clear();
            first.set(mask, counts.get(target));
          }
        }
      } else if (countRoutes && candidate.every((value, i) => value === costs.get(parent)[i])) {
        counts.set(parent, counts.get(parent) + counts.get(target));
        if (parent === start) first.set(mask, (first.get(mask) ?? 0n) + counts.get(target));
      }
    }
  }
  let rankedInputs = null;
  if (rank !== null && costs.has(start)) {
    if (!countRoutes || typeof rank !== 'string' || rank.length > 4096 || !/^(0|[1-9][0-9]*)$/.test(rank)) {
      throw new Error('Invalid independent rank');
    }
    let residual = BigInt(rank);
    if (residual >= counts.get(start)) throw new Error('Independent rank outside optimal routes');
    rankedInputs = [];
    let key = start;
    while (states.get(key).phase !== 'complete') {
      let selected = null;
      for (const edge of (outgoing.get(key) ?? []).slice().sort((a, b) => a.mask - b.mask)) {
        const suffix = costs.get(edge.target);
        if (!suffix) continue;
        const candidate = suffix.slice();
        candidate[eventIndex] += edge.event;
        if (!candidate.every((value, i) => value === costs.get(key)[i])) continue;
        const count = counts.get(edge.target);
        if (residual < count) {
          selected = edge;
          break;
        }
        residual -= count;
      }
      if (!selected) throw new Error('Independent rank reconstruction failed');
      rankedInputs.push(selected.mask);
      key = selected.target;
    }
    if (residual !== 0n) throw new Error('Independent rank remainder');
  }
  return { outcome: costs.has(start) ? 'exact' : 'unsatisfiable',
    cost: costs.get(start) ?? null, transitions, states: states.size, predecessors: costs.size,
    ...(countRoutes ? { optimalRoutes: (counts.get(start) ?? 0n).toString(),
      firstMoves: Array.from(first, ([mask, count]) => ({ mask, count: count.toString() }))
        .sort((a, b) => a.mask - b.mask) } : {}),
    ...(rank !== null ? { rankedInputs } : {}) };
}
