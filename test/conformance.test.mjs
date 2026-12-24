import assert from 'node:assert/strict';
import test from 'node:test';
import { compileLevel, makeLevel } from '../src/level.mjs';
import { initialState, advance } from '../src/model.mjs';
import { replay } from '../src/replay.mjs';
import { MASKS, MODES } from '../src/rules.mjs';
import { gate, object } from '../levels/objects.mjs';
import { independentReplay } from '../tools/reference.mjs';

const cases = [
  { seed: 193, horizon: 36, objects: [gate('split', 'dual', 11, 'mirror'), gate('same-keys', 'key', 14),
    object('conditional-tooth', 'hazard', 20, 27, 5, 15, { when: { key: 'same-keys', mode: 'sail', period: 7, on: 3 } }),
    gate('reduce', 'size', 31, 1), gate('merge', 'dual', 45, 'off')] },
  { seed: 767, horizon: 48, objects: [object('column', 'block', 37, 38, 4, 28),
    object('moving-tooth', 'hazard', 38, 18, 1, 8, { motion: { axis: 'y', travel: 42, halfPeriod: 2 } }),
    gate('slow', 'tempo', 16, 1), gate('force', 'pad', 27, 20), gate('restart-mark', 'checkpoint', 57)] },
  { seed: 4289, horizon: 44, objects: [gate('keyhole', 'key', 11),
    object('reach-token', 'token', 70, 22, 4, 14, { value: 3, when: { key: 'keyhole', mode: 'glide' } }),
    gate('flip1', 'gravity', 26, -1), gate('flip2', 'gravity', 26, 'flip'),
    object('side-piston', 'hazard', 48, 71, 3, 9, { motion: { axis: 'x', travel: 21, halfPeriod: 3 } })] }
];

function sequence(seed) {
  let state = seed;
  return limit => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * limit);
  };
}

for (const { seed, horizon, objects } of cases) {
  test('independent held-out combinations and input masks for seed ' + seed, () => {
    const random = sequence(seed);
    for (let count = 0; count < 144; count++) {
      const profile = random(2) ? 'auto' : 'directed';
      const level = makeLevel({ id: 'conformance', title: 'Conformance', length: 86, horizon,
        profile, grid: [1, 3, 4, 6][random(4)], objects,
        spawn: { mode: MODES[random(MODES.length)], speed: 1 + random(12) } });
      const world = compileLevel(level);
      let actor = initialState(world);
      const inputs = [];
      while (actor.phase === 'live') {
        const choice = MASKS[profile];
        const mask = actor.tick % level.grid ? actor.input : choice[random(choice.length)];
        inputs.push(mask);
        actor = advance(world, actor, mask).state;
      }
      const production = replay(world, inputs);
      const reference = independentReplay(level, inputs);
      assert.deepEqual(production.trace, reference.trace, 'position or state mismatch for case ' + count);
      assert.deepEqual(production.timeline.filter(event => event.type !== 'input'), reference.timeline,
        'event mismatch for case ' + count);
    }
  });
}

test('decoder custom cap may narrow but never exceed the level or absolute heartbeat limit', async () => {
  const {decodeInputs} = await import('../src/replay.mjs');
  const finite = makeLevel({id:'bounded',title:'Bounded',length:12,horizon:4});
  assert.deepEqual(decodeInputs([[4,0]],finite,4),[0,0,0,0]);
  assert.throws(()=>decodeInputs([[5,0]],finite,5),/cap|limit/i);
  for (const cap of [NaN,Infinity,-1,1.5]) {
    assert.throws(()=>decodeInputs([[1,0]],finite,cap),/cap|limit/i);
  }
  assert.throws(()=>decodeInputs([[4,0]],finite,3),/Invalid input run/);
  assert.deepEqual(decodeInputs([],finite,0),[]);
  const circuit = {...finite,kind:'circuit'};
  assert.throws(()=>decodeInputs([[1,0]],circuit,3601),/cap|limit/i);
});
