import { advance } from './model.mjs';
import { MASKS } from './rules.mjs';

export function decision(level, state) {
  const offset = state.tick % level.grid;
  return {
    masks: offset ? [state.input] : MASKS[level.profile],
    span: Math.min(level.grid - offset, level.horizon - state.tick)
  };
}

export function stepDecision(world, state, mask, span) {
  let steps = 0;
  while (steps < span && state.phase === 'live') {
    state = advance(world, state, mask).state;
    steps++;
  }
  return { state, steps };
}
