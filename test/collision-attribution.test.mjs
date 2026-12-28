import assert from 'node:assert/strict';
import test from 'node:test';
import { compileLevel, makeLevel } from '../src/level.mjs';
import { replay } from '../src/replay.mjs';
import { gate, object } from '../levels/objects.mjs';

const cases = [
  ['mirror collision after splitting', {objects: [gate('split', 'dual', 12, 'mirror'),
    object('ceiling-wall', 'block', 9, 12, 12, 7)]}, 'ceiling-wall', 1],
  ['primary collision after growing', {objects: [gate('grow', 'size', 12, 6),
    object('overhead', 'block', 10, 70, 8, 3)]}, 'overhead', 0],
  ['missed circuit loop', {kind: 'circuit', length: 48, spawn: {x: 45, speed: 5},
    objects: [gate('return', 'loop', 20, 5)]}, 'missed-loop', 0],
  ['ordinary swept hazard', {objects: [object('danger', 'hazard', 12, 78, 4, 6)]}, 'danger', 0]
];

for (const [description, spec, id, avatar] of cases) {
  test(description + ' attributes the terminal event to the offending avatar', () => {
    const level = makeLevel({id: 'collision-attribution', title: description, grid: 1,
      ...spec, spawn: {speed: 4, ...spec.spawn}});
    const {state, timeline} = replay(compileLevel(level), [0]);
    assert.equal(state.phase, 'dead');
    assert.deepEqual(timeline.filter(event => event.type === 'collision'),
      [{tick: 1, id, type: 'collision', avatar}]);
  });
}
