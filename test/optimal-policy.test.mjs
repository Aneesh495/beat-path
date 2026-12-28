import assert from 'node:assert/strict';
import test from 'node:test';
import { makeLevel, compileLevel } from '../src/level.mjs';
import { optimalPolicy } from '../src/optimal-policy.mjs';
import { OBJECTIVES, compareTuple, objectiveCost, solve } from '../src/solver.mjs';
import { MASKS } from '../src/rules.mjs';
import { replay } from '../src/replay.mjs';
import { backwardAudit, independentReplay } from '../tools/reference.mjs';
import { impossible } from '../levels/index.mjs';
import { token, object } from '../levels/objects.mjs';

function finiteFixtures() {
  return [
    makeLevel({ id: 'policy-directed', title: 'Directed policy', profile: 'directed',
      grid: 1, length: 20, horizon: 5, spawn: { speed: 4 } }),
    makeLevel({ id: 'policy-auto', title: 'Auto policy', grid: 2, length: 24,
      horizon: 8, spawn: { speed: 3 }, objects: [token('bonus', 17, 78)] }),
    makeLevel({ id: 'policy-hazard', title: 'Hazard policy', grid: 1, length: 24,
      horizon: 8, spawn: { speed: 3 }, objects: [object('tiny', 'hazard', 16, 81, 1, 3)] }),
    impossible[0]
  ];
}

// Literal input histories, never a memoized state graph. The independently
// written interpreter determines terminal status and costs.
function literal(level, objective) {
  const best = [];
  let cost = null;
  function visit(inputs) {
    const result = independentReplay(level, inputs).result;
    if (objective === 'avoid' && result.score !== 0) return;
    if (result.phase === 'complete') {
      const next = objectiveCost(objective, { tick: result.ticks, score: result.score }, result.events);
      const cmp = cost === null ? -1 : compareTuple(next, cost);
      if (cmp < 0) {
        cost = next;
        best.length = 0;
      }
      if (cmp <= 0) best.push(inputs);
      return;
    }
    if (result.phase !== 'live' || inputs.length >= level.horizon) return;
    const masks = inputs.length % level.grid ? [inputs.at(-1)] : MASKS[level.profile];
    for (const mask of masks) visit([...inputs, mask]);
  }
  visit([]);
  return { cost, best };
}

test('all optimal policy ranks agree with independent literal input histories', () => {
  let compared = 0;
  let tied = 0;
  for (const level of finiteFixtures().slice(0, 3)) {
    const world = compileLevel(level);
    for (const objective of OBJECTIVES) {
      const expected = literal(level, objective);
      const actual = optimalPolicy(world, { objective });
      const reference = backwardAudit(level, objective, 250000, true);
      assert.equal(actual.outcome, reference.outcome);
      assert.deepEqual(actual.cost, expected.cost);
      assert.deepEqual(actual.cost, reference.cost);
      assert.equal(actual.optimalRoutes, String(expected.best.length));
      assert.equal(actual.optimalRoutes, reference.optimalRoutes);
      assert.deepEqual(actual.firstMoves.map(({ mask, count }) => ({ mask, count })),
        reference.firstMoves);
      assert.equal(actual.outcome, solve(world, { objective }).outcome);
      if (expected.best.length > 1) tied++;
      for (const [rank, inputs] of expected.best.entries()) {
        const selected = optimalPolicy(world, { objective, rank: String(rank) });
        assert.deepEqual(selected.route.inputs, inputs);
        assert.deepEqual(replay(world, inputs).result.phase, 'complete');
        compared++;
      }
    }
  }
  assert.ok(tied > 0);
  console.log('Native policy literal comparison:', compared, 'optimal ranks;', tied, 'tied fixtures');
});

test('infeasible and incomplete policy searches are never confused', () => {
  const impossibleWorld = compileLevel(impossible[0]);
  assert.equal(optimalPolicy(impossibleWorld).outcome, 'unsatisfiable');
  assert.equal(optimalPolicy(impossibleWorld).optimalRoutes, '0');
  const world = compileLevel(finiteFixtures()[0]);
  for (const options of [{ steps: 1 }, { states: 1 }]) {
    const truncated = optimalPolicy(world, options);
    assert.equal(truncated.outcome, 'unresolved');
    assert.equal(truncated.cost, null);
    assert.equal(truncated.optimalRoutes, null);
    assert.equal(truncated.route, null);
  }
  assert.throws(() => optimalPolicy(world, { rank: '01' }), /canonical/);
  assert.throws(() => optimalPolicy(world, { rank: '1000000' }), /outside/);
});
