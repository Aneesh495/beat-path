import { decision, stepDecision } from './decision.mjs';
import { initialState, stateKey } from './model.mjs';
import { compareTuple, OBJECTIVES, objectiveCost } from './solver.mjs';
import { replay } from './replay.mjs';

export const POLICY_LIMITS = Object.freeze({ states: 24000, steps: 300000 });

function limit(value, name) {
  const max = POLICY_LIMITS[name];
  const selected = value ?? max;
  if (!Number.isSafeInteger(selected) || selected < 1 || selected > max) {
    throw new RangeError('Invalid policy ' + name + ' budget');
  }
  return selected;
}

function rankValue(rank) {
  if (typeof rank !== 'string' || rank.length > 4096 || !/^(0|[1-9][0-9]*)$/.test(rank)) {
    throw new RangeError('Invalid canonical policy rank');
  }
  return BigInt(rank);
}

// Materialize the finite reachable decision graph and compute exact suffix
// costs/counts backwards. Every edge has a unique legal input span, and each
// edge strictly advances the clock. Merging states therefore does not merge
// distinct input histories: every optimal incoming edge counts its suffix.
export function optimalPolicy(world, options = {}) {
  const objective = options.objective ?? 'events';
  if (!OBJECTIVES.includes(objective) || world.level.kind !== 'finite') {
    throw new Error('Policy requires a finite level and supported objective');
  }
  const requested = rankValue(options.rank ?? '0');
  const stateLimit = limit(options.states, 'states');
  const stepLimit = limit(options.steps, 'steps');
  const root = initialState(world);
  const make = state => ({ state, edges: [], cost: null, count: 0n, optimal: [] });
  const entry = make(root);
  const nodes = [entry];
  const keys = new Map([[stateKey(root), entry]]);
  const stats = { states: 1, transitions: 0, admissible: 0, steps: 0,
    viable: 0, optimalEdges: 0, stateLimit, stepLimit };
  const unresolved = reason => ({
    objective, outcome: 'unresolved', reason, cost: null, optimalRoutes: null,
    firstMoves: [], rank: null, route: null, stats
  });

  for (const node of nodes) {
    if (node.state.phase !== 'live' || node.state.tick >= world.level.horizon) continue;
    const { masks, span } = decision(world.level, node.state);
    for (const mask of masks) {
      // Reserve the entire span as in the forward bounded solver. A smaller
      // cap can never certify an incomplete graph even if the edge dies early.
      if (stats.steps + span > stepLimit) return unresolved('step-budget');
      const { state, steps } = stepDecision(world, node.state, mask, span);
      stats.steps += steps;
      stats.transitions++;
      if (!['live', 'complete'].includes(state.phase) ||
          (objective === 'avoid' && state.score !== 0)) continue;
      if (state.tick <= node.state.tick || steps <= 0) throw new Error('Non-advancing decision');
      const key = stateKey(state);
      let child = keys.get(key);
      if (!child) {
        if (nodes.length >= stateLimit) return unresolved('state-budget');
        child = make(state);
        nodes.push(child);
        keys.set(key, child);
        stats.states++;
      }
      node.edges.push({ child, mask, steps, events: Number(mask !== node.state.input) });
      stats.admissible++;
    }
  }

  const eventIndex = ['collect', 'time'].includes(objective) ? 1 : 0;
  for (const node of nodes.slice().sort((a, b) => b.state.tick - a.state.tick)) {
    if (node.state.phase === 'complete') {
      node.cost = objectiveCost(objective, node.state, 0);
      node.count = 1n;
    } else {
      for (const edge of node.edges) {
        if (!edge.child.cost) continue;
        const cost = edge.child.cost.slice();
        cost[eventIndex] += edge.events;
        const cmp = node.cost === null ? -1 : compareTuple(cost, node.cost);
        if (cmp < 0) {
          node.cost = cost;
          node.count = edge.child.count;
          node.optimal = [edge];
        } else if (cmp === 0) {
          node.count += edge.child.count;
          node.optimal.push(edge);
        }
      }
      node.optimal.sort((a, b) => a.mask - b.mask);
    }
    if (node.cost !== null) stats.viable++;
    stats.optimalEdges += node.optimal.length;
  }
  if (entry.cost === null) {
    return { objective, outcome: 'unsatisfiable', reason: 'frontier-exhausted',
      cost: null, optimalRoutes: '0', firstMoves: [], rank: null, route: null, stats };
  }
  if (requested >= entry.count) throw new RangeError('Policy rank outside optimal routes');

  let residual = requested;
  let node = entry;
  const inputs = [];
  while (node.state.phase !== 'complete') {
    let chosen = null;
    for (const edge of node.optimal) {
      if (residual < edge.child.count) {
        chosen = edge;
        break;
      }
      residual -= edge.child.count;
    }
    if (!chosen) throw new Error('Inconsistent policy count');
    inputs.push(...Array(chosen.steps).fill(chosen.mask));
    node = chosen.child;
  }
  if (residual !== 0n) throw new Error('Nonzero terminal rank');
  const played = replay(world, inputs, root);
  if (played.state.phase !== 'complete' ||
      compareTuple(objectiveCost(objective, played.state, played.result.events), entry.cost) !== 0 ||
      stateKey(played.state) !== stateKey(node.state)) throw new Error('Policy rank witness did not replay');
  return { objective, outcome: 'exact', reason: 'frontier-exhausted', cost: entry.cost,
    optimalRoutes: entry.count.toString(),
    firstMoves: entry.optimal.map(edge => ({ mask: edge.mask, ticks: edge.steps,
      count: edge.child.count.toString() })),
    rank: requested.toString(), route: { inputs, result: played.result }, stats };
}
