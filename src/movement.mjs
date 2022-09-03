import { clamp } from './rules.mjs';

export function applyMotion(level, avatar, held, press, release) {
  const next = { ...avatar };
  let blink = null;
  let velocity = next.vy;
  const g = next.g;
  if (next.mode === 'roll' && press) {
    next.g = -g;
    next.grounded = false;
    next.vy = -g * 3;
    return { avatar: next, blink };
  }
  switch (next.mode) {
    case 'stride':
      velocity = next.grounded && press ? -7 * g : velocity + g;
      break;
    case 'boost':
      velocity = next.grounded && press ? -9 * g : velocity + g;
      if (release && velocity * g < -3) velocity = -3 * g;
      break;
    case 'sail':
      velocity += (held ? -1 : 1) * g;
      break;
    case 'glide':
      velocity = press ? -6 * g : velocity + g;
      if (held && velocity * g > 2) velocity = 2 * g;
      break;
    case 'hop':
      velocity = next.grounded && held ? -5 * g : velocity + g;
      break;
    case 'beam':
      velocity = (held ? -4 : 4) * g;
      break;
    case 'vault':
      velocity = press && (next.grounded || next.air) ? -10 * g : velocity + 2 * g;
      if (press && !next.grounded) next.air = false;
      break;
    case 'blink':
      if (press) {
        next.g = -g;
        blink = next.g > 0 ? level.floor - next.size : level.ceiling + next.size;
        velocity = 0;
      } else velocity += g;
      break;
    case 'roll':
      velocity += g;
      break;
  }
  next.vy = clamp(velocity, -18, 18);
  return { avatar: next, blink };
}
