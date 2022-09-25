import { makeLevel } from '../src/level.mjs';
import { gate, object } from './objects.mjs';

export const impossible = [
  ['No Exit', 'stride', 'auto', 24, 'sealed', 16, 12, 72],
  ['No Side Door', 'blink', 'auto', 26, 'sealed', 17, 12, 72],
  ['Flight Cage', 'sail', 'auto', 28, 'sealed', 18, 12, 72],
  ['Beam Stop', 'beam', 'auto', 27, 'sealed', 19, 12, 72],
  ['Gravity Cage', 'roll', 'auto', 31, 'sealed', 18, 12, 72],
  ['Short Clock', 'stride', 'directed', 34, 'budget', 32, 12, 72],
  ['Locked Relay', 'vault', 'auto', 25, 'locked', 32, 20, 5],
  ['Unread Key', 'glide', 'directed', 26, 'locked', 35, 26, 8],
  ['No Upper Route', 'boost', 'auto', 31, 'sealed', 19, 12, 72],
  ['Dark Latch', 'hop', 'auto', 30, 'locked', 38, 52, 8]
].map(([title, mode, profile, length, rule, x, y, h]) => makeLevel({
  id: title.toLowerCase().replaceAll(' ', '-'), title, profile, length, grid: 4,
  description: 'Exhaustive negative fixture with a bounded decision horizon.',
  horizon: rule === 'budget' ? 8 : 16, spawn: { mode },
  objects: rule === 'sealed' ? [gate('wall', 'hazard', x)] : rule === 'locked' ? [object('lock', 'key', x, y, 3, h)] : [],
  required: rule === 'locked' ? ['lock'] : []
}));
