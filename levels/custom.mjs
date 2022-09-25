import { makeLevel } from '../src/level.mjs';
import { MODES } from '../src/rules.mjs';
import { ceilingHazard, floorHazard, gate, object, token } from './objects.mjs';

// Original author-defined inputs for exercising the same interchange format used by imports.
const phrases = [
  ['Frost', 28, 61, 35], ['Vapor', 29, 65, 43], ['Slate', 33, 67, 50],
  ['Cinder', 38, 76, 56], ['Olive', 36, 82, 38], ['Ash', 31, 73, 44],
  ['Claret', 43, 84, 29], ['Silver', 40, 90, 55], ['Sand', 44, 96, 48],
  ['Indigo', 46, 99, 42]
];

const sections = [
  ['Shift', ['boost', 'stride', 'vault', 'glide', 'hop', 'roll', 'sail', 'beam', 'blink', 'stride']],
  ['Reed', ['glide', 'sail', 'hop', 'beam', 'vault', 'stride', 'blink', 'roll', 'boost', 'sail']],
  ['Latch', ['blink', 'roll', 'stride', 'sail', 'beam', 'vault', 'glide', 'hop', 'boost', 'beam']],
  ['Coil', ['vault', 'beam', 'sail', 'stride', 'blink', 'boost', 'roll', 'glide', 'hop', 'roll']],
  ['Mark', ['hop', 'glide', 'blink', 'boost', 'roll', 'beam', 'stride', 'vault', 'sail', 'vault']]
];

function sectionObjects(index, a, b, y, caseIndex) {
  switch (index) {
    case 0: return [gate('step-size', 'size', a + 14, 1), ceilingHazard('return-roof', b, 7, 10)];
    case 1: return [gate('pickup-pad', 'pad', a - 8, 8), object('reed-shuttle', 'hazard', b, 15, 6, 8,
      { motion: { axis: 'x', travel: 7 + caseIndex, halfPeriod: 10 + caseIndex } })];
    case 2: return [gate('relay-key', 'key', a + 12), object('latched-barrier', 'hazard', b, y, 5, 9,
      { when: { key: 'relay-key', period: 42, on: 8, offset: caseIndex + 1 } })];
    case 3: return [gate('changeover', 'mode', a + 17, MODES[(caseIndex + 6) % MODES.length]),
      gate('switchback-gravity', 'gravity', b, 'flip')];
    default: return [gate('register', 'checkpoint', a + 11), gate('shift-view', 'camera', b, caseIndex - 4),
      object('raised-rail', 'block', b - 10, 80, 8, 4)];
  }
}

export const custom = sections.flatMap(([section, modes], index) =>
  phrases.map(([name, a, b, y], caseIndex) => {
    const x = a + [0, 4, 7, 1, 5][index];
    const end = b + [24, 37, 33, 45, 28][index];
    const id = 'interchange-' + section.toLowerCase() + '-' + name.toLowerCase();
    return makeLevel({
      id, title: name + ' ' + section, description: 'Original interchange study for ' + section.toLowerCase() + ' objects.',
      source: 'Beat Path independently authored interchange corpus', length: end, horizon: 140, grid: caseIndex % 2 ? 4 : 6,
      spawn: { mode: modes[caseIndex], speed: index === 2 ? 3 : 2 },
      bpm: 94 + caseIndex * 5 + index, song: index % 2 ? 'glass' : 'tunnel',
      objects: [
        floorHazard('entry-teeth', x, 5 + caseIndex % 3, modes[caseIndex] === 'hop' ? 5 : 5 + (caseIndex + index) % 5),
        ...sectionObjects(index, x, b, y, caseIndex),
        token('study-note', b + 13, y, index + 1)
      ],
      required: index === 2 ? ['relay-key'] : []
    });
  })
);
