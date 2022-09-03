export function active(item, tick, keys, mode, keyBits) {
  const when = item.when;
  if (!when) return true;
  if (when.mode && when.mode !== mode) return false;
  if (when.key && !(keys & keyBits.get(when.key))) return false;
  return !when.period || (tick + when.offset) % when.period < when.on;
}

export function position(item, tick) {
  const motion = item.motion;
  if (!motion) return item;
  const phase = tick % (motion.halfPeriod * 2);
  const ramp = Math.min(phase, motion.halfPeriod * 2 - phase);
  return { ...item, [motion.axis]: item[motion.axis] + Math.floor(motion.travel * ramp / motion.halfPeriod) };
}

export function overlaps(x, y, size, rect) {
  return x + size > rect.x && x - size < rect.x + rect.w &&
    y + size > rect.y && y - size < rect.y + rect.h;
}

function interval(origin, delta, left, right) {
  if (!delta) return origin > left && origin < right ? [-Infinity, Infinity] : null;
  const enter = (left - origin) / delta;
  const leave = (right - origin) / delta;
  return delta > 0 ? [enter, leave] : [leave, enter];
}

export function crosses(from, to, size, first, last = first) {
  const horizontal = interval(from.x, to.x - from.x - (last.x - first.x),
    first.x - size, first.x + first.w + size);
  const vertical = interval(from.y, to.y - from.y - (last.y - first.y),
    first.y - size, first.y + first.h + size);
  return !!horizontal && !!vertical &&
    Math.max(0, horizontal[0], vertical[0]) < Math.min(1, horizontal[1], vertical[1]);
}

export function boundsGap(from, to, size, first, last) {
  const xGap = Math.max(Math.min(first.x, last.x) - Math.max(from.x, to.x) - size,
    Math.min(from.x, to.x) - size - Math.max(first.x + first.w, last.x + last.w), 0);
  const yGap = Math.max(Math.min(first.y, last.y) - Math.max(from.y, to.y) - size,
    Math.min(from.y, to.y) - size - Math.max(first.y + first.h, last.y + last.h), 0);
  return Math.max(xGap, yGap);
}

export function sweepBody(level, avatar, blocks, dx, dy, blink) {
  const half = avatar.size;
  const start = { x: avatar.x, y: avatar.y };
  let x = Math.max(half, Math.min(level.length + 24, start.x + dx));
  for (const box of blocks) {
    if (start.y + half <= box.y || start.y - half >= box.y + box.h) continue;
    if (dx > 0 && start.x + half <= box.x) x = Math.min(x, box.x - half);
    if (dx < 0 && start.x - half >= box.x + box.w) x = Math.max(x, box.x + box.w + half);
  }
  const elbow = { x, y: start.y };
  let y = blink ?? Math.max(level.ceiling + half, Math.min(level.floor - half, start.y + dy));
  if (blink === null) {
    for (const box of blocks) {
      if (x + half <= box.x || x - half >= box.x + box.w) continue;
      if (dy > 0 && start.y + half <= box.y) y = Math.min(y, box.y - half);
      if (dy < 0 && start.y - half >= box.y + box.h) y = Math.max(y, box.y + box.h + half);
    }
  }
  const end = { x, y };
  const support = y === (avatar.g > 0 ? level.floor - half : level.ceiling + half) ||
    blocks.some(box => x + half > box.x && x - half < box.x + box.w &&
      y === (avatar.g > 0 ? box.y - half : box.y + box.h + half));
  return {
    start, elbow, end, support,
    clipped: blink !== null || y !== start.y + dy,
    crushed: blocks.find(box => overlaps(x, y, half, box))
  };
}

export function contact(path, size, first, last, discontinuous) {
  const midpoint = { ...first, x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 };
  if (crosses(path.start, path.elbow, size, first, midpoint)) return true;
  if (discontinuous) return overlaps(path.end.x, path.end.y, size, last);
  return crosses(path.elbow, path.end, size, midpoint, last);
}
