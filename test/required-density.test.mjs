import test from 'node:test';
import assert from 'node:assert/strict';
import { makeLevel, canonicalLevel, parseLevel, compileLevel } from '../src/level.mjs';

test('required keys must be dense and remain enforceable through canonical level identity', () => {
  const spec = { id: 'key-track', title: 'Key track',
    objects: [{id: 'key-a', type: 'key', x: 20, y: 40, w: 4, h: 4}] };
  assert.throws(() => makeLevel({...spec, required: new Array(1)}), /required|key/i);
  const sparse = new Array(2); sparse[1] = 'key-a';
  assert.throws(() => makeLevel({...spec, required: sparse}), /required|key/i);
  const level = makeLevel({...spec, required: ['key-a']});
  const reparsed = parseLevel(canonicalLevel(level));
  assert.deepEqual(reparsed.required, ['key-a']);
  assert.equal(compileLevel(reparsed).required, 1n);
});
