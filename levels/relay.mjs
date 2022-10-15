import { makeLevel } from '../src/level.mjs';
import { ceilingHazard, floorHazard, gate, object } from './objects.mjs';

export const relay = makeLevel({
  id: 'phase-relay', title: 'Phase Relay',
  description: 'Cross an inverted channel, split into two runners, and time the shutter before the final drop.',
  length: 248, horizon: 140,
  objects: [
    floorHazard('entry-gate', 34, 9, 10),
    object('amber-note', 'token', 62, 62, 4, 3, { value: 2 }),
    gate('gravity-in', 'gravity', 68, -1),
    gate('relay-mark', 'checkpoint', 101),
    gate('mirror-on', 'dual', 112, 'mirror'),
    object('pulse-shutter', 'hazard', 145, 12, 13, 72, { when: { period: 42, on: 17, offset: 2 } }),
    gate('mirror-off', 'dual', 176, 'off'),
    ceilingHazard('roof-teeth', 183, 9, 12),
    object('ivory-note', 'token', 124, 58, 4, 3, { value: 1 }),
    gate('gravity-out', 'gravity', 204, 1),
    gate('out-zoom', 'camera', 212, 11),
    gate('last-speed', 'speed', 222, 3),
    floorHazard('exit-gate', 235, 6, 8)
  ]
});

export const circuit = makeLevel({
  id: 'clockwork-loop', title: 'Clockwork Loop', kind: 'circuit', length: 148, horizon: 120,
  description: 'A repeating pulse circuit. Jump on the second lit subdivision and return to the entry state.',
  objects: [
    floorHazard('cycle-tooth', 54, 9, 10),
    object('overhead-piston', 'hazard', 76, 23, 7, 7, { motion: { axis: 'y', travel: 20, halfPeriod: 15 } }),
    gate('return-loop', 'loop', 128, 8)
  ]
});

export const cycleInputs = Array.from({ length: 60 }, (_, tick) => Number(tick >= 20 && tick < 28));
