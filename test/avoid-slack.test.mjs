import assert from 'node:assert/strict';
import test from 'node:test';
import { compileLevel, makeLevel } from '../src/level.mjs';
import { replay, timingSlack } from '../src/replay.mjs';
import { solve } from '../src/solver.mjs';
import { solveWithRefinement } from '../src/abstraction.mjs';
import { token } from '../levels/objects.mjs';

test('timing slack for token avoidance preserves the zero-token constraint', () => {
  const world = compileLevel(makeLevel({id:'avoid-slack',title:'Avoid slack',length:45,
    horizon:45,grid:1,spawn:{speed:3},objects:[token('optional',13,78)]}));
  const result = solve(world,{objective:'avoid'});
  assert.equal(result.outcome,'exact');
  assert.equal(result.route.result.score,0);
  assert.equal(timingSlack(world,result.route.inputs).edges[0].late,true,
    'the one-tick displacement still completes in the ordinary objective');
  const displaced=result.route.inputs.slice();
  displaced[0]=0;
  const moved=replay(world,displaced);
  assert.equal(moved.state.phase,'complete');
  assert.equal(moved.state.score,1);
  assert.equal(result.route.slack.edges[0].late,false,
    'a completing route that collects a forbidden token is not avoidance slack');
  const refined=solveWithRefinement(world,{objective:'avoid'});
  assert.equal(refined.outcome,'exact');
  assert.deepEqual(refined.route.inputs,result.route.inputs);
  assert.equal(refined.route.slack.edges[0].late,false);
});
