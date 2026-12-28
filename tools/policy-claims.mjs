import assert from 'node:assert/strict';
import { canonicalLevel, compileLevel } from '../src/level.mjs';
import { RULES } from '../src/rules.mjs';
import { optimalPolicy } from '../src/optimal-policy.mjs';
import { backwardAudit, independentReplay } from './reference.mjs';
import { sha } from './protocol.mjs';

export function makePolicyClaim(source, level, provenance, objective, selectedRank = '0') {
  return { format: 1, kind: 'optimal-policy', source, rules: RULES,
    level: level.id, provenance, levelHash: sha(canonicalLevel(level)),
    policy: optimalPolicy(compileLevel(level), { objective, rank: selectedRank }) };
}

export function checkPolicyEnvelope(evidence, source) {
  if (!evidence || evidence.format !== 1 || evidence.kind !== 'optimal-policy' ||
      evidence.source !== source || evidence.rules !== RULES || !evidence.policy ||
      !['exact', 'unsatisfiable'].includes(evidence.policy.outcome)) {
    throw new Error('Policy source, rules, or completed outcome mismatch');
  }
}

export function verifyPolicyClaim(evidence, source, level, provenance) {
  checkPolicyEnvelope(evidence, source);
  if (evidence.level !== level.id || evidence.levelHash !== sha(canonicalLevel(level))) {
    throw new Error('Policy level identity mismatch');
  }
  const policy = evidence.policy;
  const audit = backwardAudit(level, policy.objective, 300000, true, policy.rank);
  assert.equal(audit.outcome, policy.outcome, 'Independent policy outcome');
  assert.deepEqual(audit.cost, policy.cost, 'Independent policy cost');
  assert.equal(audit.optimalRoutes, policy.optimalRoutes, 'Independent policy count');
  assert.deepEqual(audit.firstMoves, policy.firstMoves.map(({ mask, count }) => ({ mask, count })),
    'Independent first-move support');
  if (policy.outcome === 'exact') {
    assert.deepEqual(audit.rankedInputs, policy.route.inputs, 'Independent policy rank');
    const independent = independentReplay(level, audit.rankedInputs).result;
    for (const [key, value] of Object.entries(independent)) assert.equal(policy.route.result[key], value, key);
  }
  // Separately confirm the deterministic full native claim, including counters,
  // first-decision spans and route metadata not present in the reference engine.
  assert.deepEqual(evidence, makePolicyClaim(source, level, provenance, policy.objective, policy.rank ?? '0'));
  return { verified: true, level: evidence.level, levelHash: evidence.levelHash,
    source: evidence.source, outcome: policy.outcome, optimalRoutes: policy.optimalRoutes,
    rank: policy.rank, independentTransitions: audit.transitions };
}
