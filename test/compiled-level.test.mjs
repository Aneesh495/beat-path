import assert from 'node:assert/strict';
import test from 'node:test';
import { compileLevel, makeLevel } from '../src/level.mjs';

test('compiled world is detached from the editable track and nested motion', () => {
  const level = makeLevel({ id: 'snapshot', title: 'Snapshot', grid: 1,
    objects: [{ id: 'moving', type: 'hazard', x: 10, y: 60, w: 2, h: 2,
      motion: { axis: 'x', travel: 5, halfPeriod: 2 } }] });
  const world = compileLevel(level);
  assert.equal(world.nearby(64, 64).length, 0);
  level.objects[0].motion.travel = 48;
  level.objects[0].x = 50;
  level.spawn.x = 90;
  level.grid = 4;
  level.required.push('nonexistent');
  assert.equal(world.level.grid, 1);
  assert.equal(world.level.spawn.x, 8);
  assert.deepEqual(world.level.required, []);
  assert.equal(world.objects[0].motion.travel, 5);
  assert.equal(world.objects[0].x, 10);
  assert.equal(world.nearby(64, 64).length, 0);
  assert.equal(world.nearby(10, 10)[0].id, 'moving');
});
