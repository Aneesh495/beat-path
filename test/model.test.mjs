import assert from 'node:assert/strict';
import test from 'node:test';
import { compileLevel, makeLevel, parseLevel } from '../src/level.mjs';
import { advance, initialState, stateKey } from '../src/model.mjs';
import { replay, recurrence, timingSlack } from '../src/replay.mjs';
import { BYTE_LIMIT, MODES } from '../src/rules.mjs';
import { solve, incrementalPlanner } from '../src/solver.mjs';
import { independentReplay, backwardAudit } from '../tools/reference.mjs';
import { first } from '../levels/first.mjs';
import { circuit, cycleInputs, relay } from '../levels/relay.mjs';
import { gate, object, token } from '../levels/objects.mjs';

for (const [index, mode] of MODES.entries()) {
  test(mode + ' has its authored first input dynamics', () => {
    const world = compileLevel(makeLevel({ id: mode, title: mode, grid: 1, spawn: { mode } }));
    const expected = [75, 73, 81, 76, 79, 77, 78, 72, 14][index];
    const result = replay(world, [1, 1, 0, 0, 1, 0]);
    assert.equal(result.states[1].avatars[0].y, expected);
    assert.deepEqual(result.trace, independentReplay(world.level, [1, 1, 0, 0, 1, 0]).trace);
  });
}

test('solids stop a swept horizontal step while sensors do not', () => {
  const start = { id: 'sweep-test', title: 'Swept contacts', grid: 1, spawn: { speed: 12 } };
  const solid = makeLevel({ ...start, objects: [object('short-wall', 'block', 15, 60, 1, 24)] });
  const danger = makeLevel({ ...start, objects: [object('short-wall', 'hazard', 15, 60, 1, 24)] });
  const sensor = makeLevel({ ...start, objects: [gate('checkpoint', 'checkpoint', 15)] });
  assert.equal(replay(compileLevel(solid), [0]).state.avatars[0].x, 13);
  assert.equal(replay(compileLevel(danger), [0]).state.phase, 'dead');
  assert.equal(replay(compileLevel(sensor), [0]).state.avatars[0].x, 20);
  assert.equal(replay(compileLevel(sensor), [0]).state.checkpoint, 'checkpoint');
});

test('hazards see relative swept motion and same-tick keys take effect the next tick', () => {
  const level = makeLevel({
    id: 'condition-check', title: 'Condition check', grid: 1, spawn: { speed: 3 },
    objects: [gate('arm-key', 'key', 10), object('piston', 'hazard', 15, 75, 2, 9, {
      motion: { axis: 'x', travel: 6, halfPeriod: 1 }, when: { key: 'arm-key' }
    })]
  });
  const run = replay(compileLevel(level), [0, 0]);
  assert.equal(run.states[1].phase, 'live');
  assert.equal(run.state.phase, 'dead');
  assert.deepEqual(run.trace, independentReplay(level, [0, 0]).trace);
});

test('multi-portal sequence and dual synchronization agree on every tick', () => {
  const level = makeLevel({
    id: 'portal-check', title: 'Portal check', grid: 1, length: 148, spawn: { speed: 4 },
    objects: [gate('roll-in', 'mode', 17, 'roll'), gate('resize', 'size', 4 + 20, 3),
      gate('time-scale', 'tempo', 32, 3), gate('split', 'dual', 39, 'mirror'),
      gate('faster', 'speed', 51, 5), gate('invert', 'gravity', 64, 'flip'),
      gate('pad', 'pad', 78, 10), gate('offset', 'camera', 99, -8),
      gate('rally', 'checkpoint', 106), gate('join', 'dual', 119, 'off')]
  });
  const world = compileLevel(level);
  const planned = solve(world);
  assert.equal(planned.outcome, 'exact');
  const live = replay(world, planned.route.inputs);
  assert.deepEqual(live.trace, independentReplay(level, planned.route.inputs).trace);
  assert.ok(live.states.some(state => state.avatars.length === 2 && state.avatars[0].g !== state.avatars[1].g));
  assert.equal(live.state.camera, -8);
  assert.equal(live.state.checkpoint, 'rally');
  for (const item of level.objects) assert.ok(live.timeline.some(event => event.id === item.id), item.id);
});

test('invalid large, executable and malformed inputs identify the failure', () => {
  assert.throws(() => parseLevel(' '.repeat(BYTE_LIMIT + 1)), /byte/);
  assert.throws(() => parseLevel('{ malformed'), /invalid JSON/);
  assert.throws(() => parseLevel(JSON.stringify({ ...first, objects: [{ ...first.objects[0], script: 'run()' }] })), /object first-gate.script/);
  assert.throws(() => parseLevel(JSON.stringify({ ...first, objects: [...first.objects, first.objects[0]] })), /duplicate identifier/);
});

test('small forward and backward proofs and bounded alternative outcomes', () => {
  const level = makeLevel({ id: 'choice', title: 'Choice', length: 28, horizon: 20, grid: 2,
    objects: [token('optional', 20, 59)] });
  const world = compileLevel(level);
  for (const objective of ['events', 'time', 'collect', 'avoid']) {
    const result = solve(world, { objective });
    assert.deepEqual(result.route.cost, backwardAudit(level, objective).cost);
    assert.equal(result.outcome, 'exact');
    if (objective === 'collect') assert.ok(result.route.result.score > 0);
    if (objective === 'avoid') assert.equal(result.route.result.score, 0);
  }
  assert.equal(solve(world, { budget: 1 }).outcome, 'unresolved');
});

test('replanning starts at the observed hybrid state, including off-grid ticks', () => {
  const world = compileLevel(relay);
  const result = solve(world);
  const prefix = result.route.inputs.slice(0, 53);
  const run = replay(world, prefix);
  const planner = incrementalPlanner(world);
  const next = planner.plan(run.state);
  assert.ok(next.route);
  assert.equal(next.cacheHit, false);
  assert.equal(planner.plan(run.state).cacheHit, true);
  assert.equal(replay(world, prefix.concat(next.route.inputs)).state.phase, 'complete');
  assert.ok(timingSlack(world, result.route.inputs).tested > 0);
  assert.throws(() => advance(world, { ...initialState(world), tick: 1 }, 1), /Illegal input/);
});

test('circuit returns to an identical discrete state and clock phase', () => {
  const world = compileLevel(circuit);
  const result = replay(world, cycleInputs);
  assert.ok(recurrence(circuit, result.state, result.states[0]));
  assert.deepEqual(result.trace, independentReplay(circuit, cycleInputs).trace);
  assert.equal(recurrence(circuit, { ...result.state, tick: 61 }, result.states[0]), false);
});

test('planner rejects invalid resource limits and refinement respects a single tick budget', async () => {
  const { refine } = await import('../src/solver.mjs');
  const world = compileLevel(makeLevel({ id: 'budget-check', title: 'Budget check', grid: 1, length: 30 }));
  for (const budget of [NaN, Infinity, -1, 0, 1.5, '3']) {
    assert.throws(() => solve(world, { budget }), /budget/i);
    assert.throws(() => refine(world, { budget }), /budget/i);
  }
  for (const width of [0, -1, NaN, Infinity, 1.5]) {
    assert.throws(() => solve(world, { strategy: 'beam', width }), /width/i);
  }
  const result = refine(world, { budget: 1 });
  assert.ok(result.attempts.reduce((sum, run) => sum + run.steps, 0) <= 1);
});

test('moving hazard envelopes respect the same horizontal track margin as static objects', () => {
  const base = {id:'moving-margin',title:'Moving margin',length:100,grid:1};
  const hazard = travel => object('edge-arm','hazard',116,30,5,5,{motion:{axis:'x',travel,halfPeriod:3}});
  assert.doesNotThrow(() => makeLevel({...base,objects:[hazard(4)]}));
  assert.throws(() => makeLevel({...base,objects:[hazard(5)]}), /motion.travel/);
});

test('absolute fictional game state keys preserve lap counts but recurrence keys do not', () => {
  const world=compileLevel(makeLevel({id:'key-laps',title:'Key laps'}));
  const state=initialState(world);
  const other={...state,laps:state.laps+1};
  assert.notEqual(stateKey(state),stateKey(other));
  assert.equal(stateKey(state,false),stateKey(other,false));
  assert.equal(stateKey(state),stateKey({...state}));
});
