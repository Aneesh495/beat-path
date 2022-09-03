import { makeLevel } from '../src/level.mjs';

export const first = makeLevel({
  id: 'broken-meter', title: 'Broken Meter', description: 'Jump the low relay gate and follow the pulse to the exit.',
  length: 112,
  objects: [
    { id: 'first-gate', type: 'hazard', x: 30, y: 75, w: 10, h: 9 },
    { id: 'high-note', type: 'token', x: 39, y: 57, w: 5, h: 7, value: 1 },
    { id: 'second-gate', type: 'hazard', x: 78, y: 73, w: 8, h: 11 }
  ]
});
