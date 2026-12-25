import assert from 'node:assert/strict';
import test from 'node:test';
import { MASKS } from '../src/rules.mjs';

test('pinned legal decision masks do not change between replays', () => {
  const baseline=Object.fromEntries(Object.entries(MASKS).map(([key, values])=>[key,[...values]]));
  try {
    assert.throws(()=>MASKS.auto.push(4), TypeError);
    assert.throws(()=>{MASKS.directed[0]=7;}, TypeError);
    assert.deepEqual(MASKS,baseline);
    assert.ok(Object.values(MASKS).every(Object.isFrozen));
  } finally {
    for (const [key, values] of Object.entries(baseline)) {
      if (!Object.isFrozen(MASKS[key])) MASKS[key].splice(0,MASKS[key].length,...values);
    }
  }
});
