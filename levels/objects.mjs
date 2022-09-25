export function object(id, type, x, y, w, h, extra = {}) {
  return { id, type, x, y, w, h, ...extra };
}

export function gate(id, type, x, value, extra = {}) {
  return object(id, type, x, 12, 4, 72, { ...(value === undefined ? {} : { value }), ...extra });
}

export function floorHazard(id, x, width, height) {
  return object(id, 'hazard', x, 84 - height, width, height);
}

export function ceilingHazard(id, x, width, height) {
  return object(id, 'hazard', x, 12, width, height);
}

export function token(id, x, y, value = 1) {
  return object(id, 'token', x, y, 5, 5, { value });
}
