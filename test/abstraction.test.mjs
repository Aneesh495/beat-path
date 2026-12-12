import assert from 'node:assert/strict';
import test from 'node:test';
import { relay, impossible } from '../levels/index.mjs';
import { solveWithRefinement } from '../src/abstraction.mjs';
import { compileLevel } from '../src/level.mjs';
import { backwardAudit } from '../tools/reference.mjs';

test('refines a spurious optimum with a concrete preimage split and attains the independent bound', () => {
  const world = compileLevel(relay);
  const unresolved = solveWithRefinement(world, { objective: 'avoid', limits: { refinements: 0 } });
  assert.equal(unresolved.outcome, 'unresolved');
  assert.equal(unresolved.reason, 'refinement-budget');
  const result = solveWithRefinement(world, { objective: 'avoid' });
  assert.equal(result.outcome, 'exact');
  assert.deepEqual(result.route.cost, backwardAudit(relay, 'avoid').cost);
  assert.equal(result.route.result.score, 0);
  assert.ok(result.counterexamples.length > 0);
  assert.equal(result.stats.finalBlocks, result.stats.initialBlocks + result.counterexamples.length);
  for (const rejected of result.counterexamples) {
    assert.ok(rejected.enables > 0 && rejected.excludes > 0);
    assert.notDeepEqual(rejected.actual.next, rejected.representative.next);
  }
});

test('an empty abstract path gives infeasibility and truncated graph construction stays unresolved', () => {
  const world = compileLevel(impossible[0]);
  assert.equal(solveWithRefinement(world).outcome, 'unsatisfiable');
  assert.equal(solveWithRefinement(world, { limits: { steps: 1 } }).outcome, 'unresolved');
  assert.equal(solveWithRefinement(compileLevel(relay), { limits: { states: 1 } }).outcome, 'unresolved');
});
