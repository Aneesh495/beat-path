import { BYTE_LIMIT, HEARTBEAT_LIMIT, MAX_SIZE, MAX_X_STEP, MODES, OBJECT_LIMIT, RULES, TYPES } from './rules.mjs';

const ID = /^[a-z0-9][a-z0-9_-]{0,47}$/;
const spatialCell = 32;

function fault(path, detail) {
  throw new Error(path + ': ' + detail);
}

function record(value, path, fields) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fault(path, 'expected object');
  for (const key of Object.keys(value)) {
    if (!fields.includes(key)) fault(path + '.' + key, 'unsupported field');
  }
  return value;
}

function number(value, min, max, path) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    fault(path, 'expected integer ' + min + ' to ' + max);
  }
  return value;
}

function option(value, values, path) {
  if (!values.includes(value)) fault(path, 'expected ' + values.join(', '));
  return value;
}

function identifier(value, path) {
  if (typeof value !== 'string' || !ID.test(value)) fault(path, 'expected a lowercase object identifier');
  return value;
}

function string(value, limit, path) {
  if (typeof value !== 'string' || !value.trim() || value.length > limit || /[\u0000-\u001f\u007f]/.test(value)) {
    fault(path, 'expected a nonempty string of at most ' + limit + ' characters');
  }
  return value;
}

function condition(raw, path) {
  const item = record(raw, path, ['period', 'on', 'offset', 'key', 'mode']);
  const out = {};
  if (item.period !== undefined) {
    out.period = number(item.period, 1, 600, path + '.period');
    out.on = number(item.on, 1, out.period, path + '.on');
    out.offset = number(item.offset ?? 0, 0, out.period - 1, path + '.offset');
  } else if (item.on !== undefined || item.offset !== undefined) {
    fault(path, 'on and offset require period');
  }
  if (item.key !== undefined) out.key = identifier(item.key, path + '.key');
  if (item.mode !== undefined) out.mode = option(item.mode, MODES, path + '.mode');
  if (!Object.keys(out).length) fault(path, 'empty condition');
  return out;
}

function object(raw, index, level) {
  const id = identifier(raw?.id, 'objects[' + index + '].id');
  const at = 'object ' + id;
  const item = record(raw, at, ['id', 'type', 'x', 'y', 'w', 'h', 'value', 'motion', 'when']);
  const type = option(item.type, TYPES, at + '.type');
  const x = number(item.x, 0, level.length + 24, at + '.x');
  const y = number(item.y, level.ceiling, level.floor - 1, at + '.y');
  const out = {
    id, type, x, y,
    w: number(item.w, 1, level.length + 25 - x, at + '.w'),
    h: number(item.h, 1, level.floor - y, at + '.h')
  };
  const values = {
    mode: () => option(item.value, MODES, at + '.value'),
    gravity: () => option(item.value, [-1, 1, 'flip'], at + '.value'),
    dual: () => option(item.value, ['mirror', 'parallel', 'off'], at + '.value'),
    speed: () => number(item.value, 1, MAX_X_STEP, at + '.value'),
    size: () => number(item.value, 1, MAX_SIZE, at + '.value'),
    tempo: () => option(item.value, [1, 2, 3], at + '.value'),
    camera: () => number(item.value, -48, 48, at + '.value'),
    pad: () => number(item.value, 1, 20, at + '.value'),
    token: () => number(item.value, 1, 10, at + '.value'),
    loop: () => number(item.value, 2, x - 1, at + '.value')
  };
  if (Object.hasOwn(values, type)) out.value = values[type]();
  else if (item.value !== undefined) fault(at + '.value', 'this object takes no value');
  if (item.when !== undefined) {
    if (['block', 'loop'].includes(type)) fault(at + '.when', 'condition unavailable for ' + type);
    out.when = condition(item.when, at + '.when');
  }
  if (item.motion !== undefined) {
    if (type !== 'hazard') fault(at + '.motion', 'motion is only supported on hazards');
    const motion = record(item.motion, at + '.motion', ['axis', 'travel', 'halfPeriod']);
    const axis = option(motion.axis, ['x', 'y'], at + '.motion.axis');
    const max = axis === 'x' ? Math.min(48, level.length + 25 - x - out.w) : level.floor - y - out.h;
    out.motion = {
      axis,
      travel: number(motion.travel, 1, max, at + '.motion.travel'),
      halfPeriod: number(motion.halfPeriod, 1, 300, at + '.motion.halfPeriod')
    };
  }
  return out;
}

function parse(raw) {
  const top = record(raw, 'level', ['rules', 'id', 'title', 'description', 'trust', 'source', 'profile',
    'kind', 'length', 'ceiling', 'floor', 'horizon', 'grid', 'bpm', 'song', 'spawn', 'objects', 'required']);
  const out = {
    rules: option(top.rules, [RULES], 'rules'),
    id: identifier(top.id, 'id'),
    title: string(top.title, 80, 'title'),
    description: string(top.description, 500, 'description'),
    trust: option(top.trust, ['original', 'creator-authorized', 'unreviewed'], 'trust'),
    source: string(top.source, 240, 'source'),
    profile: option(top.profile, ['auto', 'directed'], 'profile'),
    kind: option(top.kind, ['finite', 'circuit'], 'kind'),
    length: number(top.length, 12, 4800, 'length'),
    ceiling: number(top.ceiling, 0, 36, 'ceiling'),
    floor: number(top.floor, 54, 144, 'floor'),
    horizon: number(top.horizon, 4, HEARTBEAT_LIMIT, 'horizon'),
    grid: option(top.grid, [1, 2, 3, 4, 6, 8, 10, 12], 'grid'),
    bpm: number(top.bpm, 45, 240, 'bpm'),
    song: option(top.song, ['relay', 'tunnel', 'glass'], 'song')
  };
  const spawn = record(top.spawn, 'spawn', ['x', 'y', 'g', 'mode', 'speed', 'size']);
  const size = number(spawn.size, 1, MAX_SIZE, 'spawn.size');
  out.spawn = {
    x: number(spawn.x, size, out.length - 1, 'spawn.x'),
    y: number(spawn.y, out.ceiling + size, out.floor - size, 'spawn.y'),
    g: option(spawn.g, [-1, 1], 'spawn.g'),
    mode: option(spawn.mode, MODES, 'spawn.mode'),
    speed: number(spawn.speed, 1, MAX_X_STEP, 'spawn.speed'),
    size
  };
  if (!Array.isArray(top.objects) || top.objects.length > OBJECT_LIMIT) {
    fault('objects', 'expected array with at most ' + OBJECT_LIMIT + ' objects');
  }
  out.objects = Array.from(top.objects, (item, index) => object(item, index, out));
  const ids = new Map();
  for (const item of out.objects) {
    if (ids.has(item.id)) fault('object ' + item.id, 'duplicate identifier');
    ids.set(item.id, item);
  }
  for (const item of out.objects) {
    if (item.when?.key && ids.get(item.when.key)?.type !== 'key') {
      fault('object ' + item.id + '.when.key', 'unknown key ' + item.when.key);
    }
    if (item.type === 'block' && overlapsSpawn(item, out.spawn)) {
      fault('object ' + item.id, 'block overlaps spawn');
    }
  }
  if (out.objects.filter(item => item.type === 'loop').length !== Number(out.kind === 'circuit')) {
    fault('objects', 'circuits require one loop gate and finite levels permit none');
  }
  if (!Array.isArray(top.required) || top.required.length > 16 || new Set(top.required).size !== top.required.length) {
    fault('required', 'expected array of up to 16 distinct key identifiers');
  }
  out.required = Array.from(top.required, id => {
    if (ids.get(id)?.type !== 'key') fault('required', 'unknown key');
    return id;
  });
  return out;
}

function overlapsSpawn(rect, spawn) {
  return spawn.x + spawn.size > rect.x && spawn.x - spawn.size < rect.x + rect.w &&
    spawn.y + spawn.size > rect.y && spawn.y - spawn.size < rect.y + rect.h;
}

export function parseLevel(text) {
  if (typeof text !== 'string' || text.length > BYTE_LIMIT || new TextEncoder().encode(text).length > BYTE_LIMIT) {
    fault('level', 'input exceeds ' + BYTE_LIMIT + ' bytes');
  }
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    fault('level', 'invalid JSON');
  }
  return parse(raw);
}

export function canonicalLevel(level) {
  return JSON.stringify(parse(level));
}

export function makeLevel(spec) {
  return parse({
    rules: RULES, description: 'An original Beat Path track.', trust: 'original',
    source: 'Beat Path original', profile: 'auto', kind: 'finite', length: 200,
    ceiling: 12, floor: 84, horizon: 120, grid: 4, bpm: 120, song: 'relay',
    ...spec,
    spawn: { x: 8, y: 82, g: 1, mode: 'stride', speed: 2, size: 2, ...spec.spawn },
    objects: spec.objects ?? [],
    required: spec.required ?? []
  });
}

function interval(start, end) {
  return [Math.floor(start / spatialCell), Math.floor(end / spatialCell)];
}

export function compileLevel(level) {
  // Derive the spatial index, rules and nested object records from one
  // validated snapshot; editor changes must not mutate an existing world.
  level = parse(level);
  const objects = level.objects.map((item, index) => ({ ...item, bit: 1n << BigInt(index), index }));
  const ids = new Map(objects.map(item => [item.id, item]));
  const cells = new Map();
  for (const item of objects) {
    const drift = item.motion?.axis === 'x' ? item.motion.travel : 0;
    const [first, last] = interval(item.x, item.x + item.w + drift);
    for (let column = first; column <= last; column++) {
      if (!cells.has(column)) cells.set(column, []);
      cells.get(column).push(item.index);
    }
  }
  // Movement queries are at most MAX_X_STEP + 2*MAX_SIZE units wide,
  // so they normally hit either one bucket or two adjacent buckets.
  // Each bucket was already inserted in ascending original object order.
  // Cache a linear union only for adjacent nonempty buckets actually used.
  const adjacent = new Map();
  let mergeComparisons = 0;
  function adjacentIndices(first) {
    const a = cells.get(first) ?? [];
    const b = cells.get(first + 1) ?? [];
    if (!a.length || !b.length) return a.length ? a : b;
    if (adjacent.has(first)) return adjacent.get(first);
    const result = [];
    let i = 0, j = 0;
    while (i < a.length && j < b.length) {
      mergeComparisons++;
      if (a[i] === b[j]) { result.push(a[i++]); j++; }
      else if (a[i] < b[j]) result.push(a[i++]);
      else result.push(b[j++]);
    }
    while (i < a.length) result.push(a[i++]);
    while (j < b.length) result.push(b[j++]);
    adjacent.set(first, result);
    return result;
  }
  return {
    level, objects,
    spatialIndexStats() { return { cachedAdjacentPairs: adjacent.size, mergeComparisons }; },
    required: level.required.reduce((bits, id) => bits | ids.get(id).bit, 0n),
    keyBits: new Map(objects.filter(item => item.type === 'key').map(item => [item.id, item.bit])),
    totalScore: objects.filter(item => item.type === 'token').reduce((sum, item) => sum + item.value, 0),
    nearby(left, right) {
      const [first, last] = interval(left, right);
      if (first === last) return (cells.get(first) ?? []).map(index => objects[index]);
      if (last === first + 1) return adjacentIndices(first).map(index => objects[index]);
      // Wide diagnostic/editor queries retain the original general union.
      const matches = new Set();
      for (let column = first; column <= last; column++) {
        for (const index of cells.get(column) ?? []) matches.add(index);
      }
      return [...matches].sort((a, b) => a - b).map(index => objects[index]);
    }
  };
}
