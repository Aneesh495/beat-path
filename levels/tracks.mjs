import { makeLevel } from '../src/level.mjs';
import { first } from './first.mjs';
import { relay } from './relay.mjs';
import { ceilingHazard, floorHazard, gate, object, token } from './objects.mjs';

const studies = [
  ['stride', 'Counterstep', 118, 33, 71, 9, 65, 119],
  ['stride', 'Copper Step', 134, 44, 93, 12, 56, 130],
  ['stride', 'Night Crossing', 146, 39, 107, 8, 61, 104],
  ['stride', 'Interval Study', 148, 49, 100, 11, 60, 145],
  ['boost', 'Lacquer Spring', 114, 36, 76, 15, 55, 106],
  ['boost', 'Pressure Seal', 130, 37, 88, 18, 51, 125],
  ['boost', 'Soft Landing', 144, 42, 92, 14, 66, 115],
  ['boost', 'Day Break', 156, 52, 108, 16, 53, 135],
  ['sail', 'Solar Sail', 108, 32, 69, 14, 42, 100],
  ['sail', 'Updraft', 128, 39, 86, 21, 51, 116],
  ['sail', 'Cloud Circuit', 142, 46, 96, 15, 48, 124],
  ['sail', 'North Current', 156, 52, 111, 23, 36, 108],
  ['glide', 'Low Sun', 116, 35, 78, 10, 63, 110],
  ['glide', 'Overland', 134, 49, 86, 12, 67, 128],
  ['glide', 'Silk Channel', 144, 48, 95, 15, 65, 125],
  ['glide', 'Thread Line', 158, 51, 109, 14, 69, 111],
  ['roll', 'Opposite Rail', 106, 31, 67, 11, 19, 120],
  ['roll', 'Switch Yard', 132, 41, 87, 16, 29, 136],
  ['roll', 'Polar Line', 142, 49, 95, 22, 25, 108],
  ['roll', 'Magnetic Shadow', 152, 56, 114, 18, 46, 126],
  ['hop', 'Rail Hops', 108, 37, 84, 5, 73, 126],
  ['hop', 'Skipping Stone', 130, 48, 88, 6, 70, 140],
  ['hop', 'Low Register', 142, 53, 96, 7, 67, 128],
  ['hop', 'Tin Rhythm', 154, 41, 106, 5, 72, 111],
  ['beam', 'Saw Channel', 112, 30, 72, 21, 44, 120],
  ['beam', 'Knife Light', 132, 38, 87, 30, 33, 138],
  ['beam', 'Diagonal Study', 144, 43, 104, 19, 47, 112],
  ['beam', 'Violet Prism', 150, 52, 111, 26, 37, 127],
  ['vault', 'Double Lift', 118, 35, 77, 16, 58, 129],
  ['vault', 'Atrium', 130, 44, 93, 17, 51, 103],
  ['vault', 'Twin Arch', 144, 46, 106, 21, 48, 118],
  ['vault', 'High Register', 156, 54, 112, 20, 50, 138],
  ['blink', 'Other Side', 110, 32, 69, 24, 16, 130],
  ['blink', 'Glass Switch', 130, 36, 82, 19, 16, 108],
  ['blink', 'Mirror Signal', 142, 44, 91, 36, 16, 133],
  ['blink', 'Closed Aperture', 156, 53, 111, 32, 16, 120]
];

function study([mode, title, length, x1, x2, h, note, bpm], index) {
  const objects = [
    floorHazard('initial-bank', x1, 6 + index % 4, h),
    ceilingHazard('return-bank', x2, 7 + index % 3, Math.min(25, h + 5)),
    token('passing-note', x1 + 12, note, 1 + index % 3)
  ];
  if (index % 4 === 1) objects.push(object('sill', 'block', x2 + 5, 46, 12, 3));
  if (index % 4 === 2) {
    objects.push(object('shuttle', 'hazard', x2 + 14, 34, 5, 12, {
      motion: { axis: 'y', travel: 18, halfPeriod: 8 + index % 9 }
    }));
  }
  if (index % 4 === 3) objects.push(gate('late-mark', 'checkpoint', length - 16));
  return makeLevel({
    id: title.toLowerCase().replaceAll(' ', '-'), title, length, bpm, spawn: { mode },
    description: 'Read the ' + mode + ' timing window between the lower bank and the return bank.',
    song: ['relay', 'glass', 'tunnel'][index % 3], objects
  });
}

export const directed = [
  makeLevel({
    id: 'return-key', title: 'Return Key', description: 'Take the latch to the left before crossing the right boundary.',
    profile: 'directed', length: 82, horizon: 72, grid: 6, spawn: { x: 28 },
    required: ['return-latch'], objects: [
      object('return-latch', 'key', 4, 73, 9, 11), gate('start-pad', 'pad', 39, 9),
      floorHazard('right-riser', 52, 10, 10), token('upper-note', 61, 49)]
  }),
  makeLevel({
    id: 'switchback', title: 'Switchback', description: 'Stay on the moving beat and use a grounded jump across the exit gate.',
    profile: 'directed', length: 95, horizon: 108, grid: 6, spawn: { x: 12, speed: 3 },
    objects: [
      object('time-gate', 'hazard', 28, 12, 8, 72, { when: { period: 30, on: 13, offset: 14 } }),
      floorHazard('exit-riser', 66, 8, 9), gate('safe-mark', 'checkpoint', 45)]
  }),
  makeLevel({
    id: 'reservoir', title: 'Reservoir', description: 'Change direction on the upper rail to recover the first key.',
    profile: 'directed', length: 103, horizon: 108, grid: 6, spawn: { x: 18, mode: 'blink' },
    objects: [object('opener', 'key', 8, 12, 14, 12), ceilingHazard('top-tooth', 45, 12, 8),
      floorHazard('low-tooth', 72, 10, 7), gate('final-lift', 'gravity', 82, -1)],
    required: ['opener']
  })
];

const transitions = [
  ['Arc Furnace', 'stride', [[28, 'pad', 9], [61, 'mode', 'glide'], [106, 'speed', 3], [145, 'mode', 'beam']], [[48, 9], [131, 11]]],
  ['Tunnel Pressure', 'hop', [[39, 'size', 1], [68, 'mode', 'blink'], [108, 'gravity', -1], [151, 'mode', 'vault']], [[33, 6], [96, 15]]],
  ['Clock Drift', 'boost', [[24, 'tempo', 3], [63, 'mode', 'sail'], [116, 'tempo', 1], [137, 'mode', 'glide']], [[41, 13], [99, 13]]],
  ['Parallax Lock', 'beam', [[28, 'camera', 20], [54, 'dual', 'parallel'], [108, 'dual', 'off'], [142, 'mode', 'roll']], [[57, 22], [116, 14]]],
  ['Twin Lanterns', 'blink', [[31, 'dual', 'mirror'], [61, 'size', 3], [106, 'dual', 'off'], [131, 'mode', 'hop']], [[20, 12], [149, 5]]],
  ['Upstream Echo', 'glide', [[36, 'gravity', -1], [75, 'mode', 'vault'], [111, 'pad', 12], [148, 'mode', 'boost']], [[24, 10], [96, 18]]],
  ['Cold Transmission', 'roll', [[29, 'speed', 3], [69, 'mode', 'stride'], [110, 'checkpoint'], [137, 'mode', 'blink']], [[46, 17], [117, 9]]],
  ['Pulse Glass', 'vault', [[32, 'size', 4], [57, 'mode', 'beam'], [106, 'size', 2], [148, 'mode', 'sail']], [[27, 12], [111, 13]]],
  ['Meter Exchange', 'sail', [[22, 'tempo', 1], [63, 'mode', 'hop'], [104, 'tempo', 2], [141, 'mode', 'stride']], [[31, 19], [123, 7]]]
];

export const mixedTracks = [relay, ...transitions.map(([title, mode, transitions, teeth], index) => makeLevel({
  id: title.toLowerCase().replaceAll(' ', '-'), title,
  description: 'Follow the mode changes, cross the banks, and watch the piston at the exit.',
  length: 189 + index * 2, horizon: 200, spawn: { mode }, bpm: 102 + index * 4,
  objects: [
    ...transitions.map(([x, type, value], gateIndex) => gate('transition-' + (gateIndex + 1), type, x, value)),
    ...teeth.map(([x, height], bankIndex) => floorHazard('bank-' + (bankIndex + 1), x, 6, height)),
    ceilingHazard('roof-bank', 113, 7, 10 + index),
    token('piston-note', 157, 51 - index),
    object('piston', 'hazard', 166 + index, 22, 7, 7, {
      motion: { axis: 'y', travel: 24, halfPeriod: 7 + index }
    })
  ]
}))];

export const authored = [first, ...studies.map(study), ...directed, ...mixedTracks];
