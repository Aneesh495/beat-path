export const RULES = 'beat-path/1';
export const HZ = 60;
export const MAX_X_STEP = 12;
export const MAX_SIZE = 6;
export const MODES = Object.freeze([
  'stride', 'boost', 'sail', 'glide', 'roll', 'hop', 'beam', 'vault', 'blink'
]);
export const TYPES = Object.freeze([
  'block', 'hazard', 'mode', 'gravity', 'speed', 'pad', 'dual', 'size',
  'tempo', 'camera', 'checkpoint', 'token', 'key', 'loop'
]);
export const INPUT = Object.freeze({ HOLD: 1, LEFT: 2, RIGHT: 4 });
export const MASKS = Object.freeze({ auto: Object.freeze([0, 1]), directed: Object.freeze([0, 1, 2, 3, 4, 5]) });
export const HEARTBEAT_LIMIT = 3600;
export const OBJECT_LIMIT = 256;
export const BYTE_LIMIT = 192_000;

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function actionLabel(mask) {
  return [mask & 2 && 'Left', mask & 4 && 'Right', mask & 1 && 'Hold']
    .filter(Boolean).join(' + ') || 'Release';
}
