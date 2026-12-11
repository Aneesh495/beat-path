import assert from 'node:assert/strict';
import test from 'node:test';
import { first } from '../levels/first.mjs';
import { canonicalLevel, compileLevel, parseLevel } from '../src/level.mjs';
import { initialState, advance } from '../src/model.mjs';
import { HZ } from '../src/rules.mjs';

test('Broken Meter clears on legal grid inputs and loses when left idle', () => {
  const world = compileLevel(parseLevel(canonicalLevel(first)));
  const play = inputs => {
    let state = initialState(world);
    while (state.phase === 'live') {
      state = advance(world, state, inputs(state.tick)).state;
    }
    return state;
  };
  assert.equal(play(() => 0).phase, 'dead');
  const output = play(tick => Number((tick >= 8 && tick < 12) || (tick >= 32 && tick < 36)));
  assert.equal(output.phase, 'complete');
  assert.equal(output.tick, 52);
  assert.equal(output.tick / HZ, 52 / 60);
});
