import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeInputs, decodeInputs} from '../src/replay.mjs';
import {HEARTBEAT_LIMIT} from '../src/rules.mjs';

test('encoder cannot create an impossible mask stream or oversize replay', () => {
  for (const invalid of [6,7,-1,NaN,undefined,'1',true,1.5]) {
    assert.throws(()=>encodeInputs([0,invalid]), /input mask/i);
  }
  assert.throws(()=>encodeInputs(Array(HEARTBEAT_LIMIT+1).fill(0)), /replay.*limit/i);
  const level={kind:'finite',horizon:60,grid:1,profile:'directed'};
  const values=[0,0,1,1,2,3,4,5,5,0];
  assert.deepEqual(decodeInputs(encodeInputs(values),level),values);
  assert.deepEqual(encodeInputs([]),[]);
  assert.deepEqual(encodeInputs((function*(){yield 0;yield 0;yield 1})()),[[2,0],[1,1]]);
});
