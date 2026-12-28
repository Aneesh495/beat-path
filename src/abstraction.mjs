import { decision, stepDecision } from './decision.mjs';
import { initialState, stateKey } from './model.mjs';
import { encodeInputs, replay, timingSlack, traceRow } from './replay.mjs';
import { compareTuple, OBJECTIVES, objectiveCost } from './solver.mjs';

export const ABSTRACTION_LIMITS = Object.freeze({
  states: 24_000, steps: 300_000, refinements: 256, quotientEdges: 4_000_000
});

function limitsFor(requested) {
  const limits = {};
  for (const [name, cap] of Object.entries(ABSTRACTION_LIMITS)) {
    const limit = requested?.[name] ?? cap;
    if (!Number.isSafeInteger(limit) || limit < 0 || limit > cap) throw new Error('Invalid abstraction limit: ' + name);
    limits[name] = limit;
  }
  return limits;
}

// Keep every reachable live or admissible terminal state. Omitted dead and
// expired states have no path to a goal, and score is monotone for token avoidance.
function concreteGraph(world, root, objective, caps, stats) {
  const entry = { state: root, id: 0, outgoing: new Map(), arrivedBy: null };
  const nodes = [entry];
  const keys = new Map([[stateKey(root), entry]]);
  if (!caps.states) return { reason: 'state-budget' };
  for (const from of nodes) {
    if (from.state.phase !== 'live') continue;
    const { masks, span } = decision(world.level, from.state);
    for (const mask of masks) {
      if (stats.steps + span > caps.steps) return { reason: 'step-budget' };
      const { state, steps } = stepDecision(world, from.state, mask, span);
      stats.steps += steps;
      if (!['live', 'complete'].includes(state.phase) || objective === 'avoid' && state.score) continue;
      const key = stateKey(state);
      let to = keys.get(key);
      if (!to && nodes.length === caps.states) return { reason: 'state-budget' };
      if (!to) {
        to = { state, id: nodes.length, outgoing: new Map(), arrivedBy: null };
        nodes.push(to);
        keys.set(key, to);
        stats.concreteStates++;
      }
      const edge = { from, to, mask, steps, events: Number(from.state.input !== mask) };
      from.outgoing.set(mask, edge);
      to.arrivedBy ??= edge;
      stats.transitions++;
    }
  }
  return { nodes, entry };
}

function groupsFor(nodes) {
  const memberOf = new Int32Array(nodes.length);
  const groups = [];
  const categories = new Map();
  for (const node of nodes) {
    const state = node.state;
    const body = state.avatars[0];
    // Group only equal clocks and previous masks so path weights remain additive.
    const key = state.phase === 'complete' ? ['goal', state.tick, state.input, state.score].join('/') :
      [state.tick, state.input, body.mode, body.g, state.avatars.length, Math.floor(body.y / 36)].join('/');
    let group = categories.get(key);
    if (!group) {
      group = { id: groups.length, tick: state.tick, nodes: [] };
      categories.set(key, group);
      groups.push(group);
    }
    memberOf[node.id] = group.id;
    group.nodes.push(node);
  }
  return { groups, memberOf };
}

function nextColumn(objective) {
  return objective === 'events' || objective === 'avoid' ? 0 : 1;
}

function cheapestSuffix(partition, objective, stats, maxEdges) {
  const { groups, memberOf } = partition;
  const table = new Map();
  const column = nextColumn(objective);
  // All edges advance the decision clock, including edges that finish early.
  const order = groups.slice().sort((a, b) => b.tick - a.tick);
  for (const group of order) {
    const state = group.nodes[0].state;
    if (state.phase === 'complete') {
      table.set(group.id, { cost: objectiveCost(objective, state, 0), edge: null, next: null });
      continue;
    }
    let chosen;
    for (const node of group.nodes) {
      for (const edge of node.outgoing.values()) {
        if (stats.quotientEdges === maxEdges) return { interrupted: true };
        stats.quotientEdges++;
        const nextId = memberOf[edge.to.id];
        const tail = table.get(nextId);
        if (!tail) continue;
        const cost = tail.cost.slice();
        cost[column] += edge.events;
        if (!chosen || compareTuple(cost, chosen.cost) < 0) chosen = { cost, edge, next: tail };
      }
    }
    if (chosen) table.set(group.id, chosen);
  }
  return { best: table.get(memberOf[0]) };
}

function extend(inputs, mask, steps) {
  for (let index = 0; index < steps; index++) inputs.push(mask);
}

function reachingInputs(node) {
  const edges = [];
  for (let cursor = node; cursor.arrivedBy; cursor = cursor.arrivedBy.from) edges.push(cursor.arrivedBy);
  const inputs = [];
  for (const { mask, steps } of edges.reverse()) extend(inputs, mask, steps);
  return inputs;
}

function rollOut(entry, partition, proposed) {
  const inputs = [];
  let cursor = entry;
  for (let link = proposed; link.edge; link = link.next) {
    const candidate = link.edge;
    const targetGroup = partition.memberOf[candidate.to.id];
    const actual = cursor.outgoing.get(candidate.mask);
    if (!actual || partition.memberOf[actual.to.id] !== targetGroup) {
      return { inputs, cursor, candidate, targetGroup };
    }
    extend(inputs, actual.mask, actual.steps);
    cursor = actual.to;
  }
  return { inputs, cursor };
}

function split(partition, passed) {
  const { groups, memberOf } = partition;
  const { cursor, candidate, targetGroup } = passed;
  const source = groups[memberOf[cursor.id]];
  const matches = [];
  const misses = [];
  for (const node of source.nodes) {
    const edge = node.outgoing.get(candidate.mask);
    const bucket = edge && memberOf[edge.to.id] === targetGroup ? matches : misses;
    bucket.push(node);
  }
  if (!matches.length || !misses.length) throw new Error('Counterexample cannot split its source block');
  source.nodes = misses;
  const id = groups.length;
  for (const node of matches) memberOf[node.id] = id;
  groups.push({ id, tick: source.tick, nodes: matches });
  return { enables: matches.length, excludes: misses.length };
}

function counterexample(world, partition, passed) {
  const { cursor, candidate, inputs } = passed;
  const { span } = decision(world.level, cursor.state);
  const observed = stepDecision(world, cursor.state, candidate.mask, span);
  const splitSizes = split(partition, passed);
  return {
    tick: cursor.state.tick, mask: candidate.mask,
    actual: { prefix: encodeInputs(inputs), steps: observed.steps, next: traceRow(observed.state) },
    representative: { prefix: encodeInputs(reachingInputs(candidate.from)), steps: candidate.steps,
      next: traceRow(candidate.to.state) },
    ...splitSizes
  };
}

export function solveWithRefinement(world, options = {}) {
  const { objective = 'events', root = initialState(world) } = options;
  if (!OBJECTIVES.includes(objective)) throw new Error('Invalid abstraction objective');
  if (world.level.kind !== 'finite' || root.phase !== 'live') throw new Error('Abstraction requires a live finite level');
  const caps = limitsFor(options.limits);
  const stats = { concreteStates: 1, transitions: 0, steps: 0, initialBlocks: 0, finalBlocks: 0,
    passes: 0, quotientEdges: 0 };
  const counterexamples = [];
  const result = (outcome, reason, route = null) =>
    ({ outcome, reason, objective, limits: caps, stats, counterexamples, route });
  const graph = concreteGraph(world, root, objective, caps, stats);
  if (!graph.nodes) return result('unresolved', graph.reason);
  const partition = groupsFor(graph.nodes);
  stats.initialBlocks = partition.groups.length;
  while (true) {
    stats.finalBlocks = partition.groups.length;
    stats.passes++;
    const candidate = cheapestSuffix(partition, objective, stats, caps.quotientEdges);
    if (candidate.interrupted) return result('unresolved', 'quotient-budget');
    if (!candidate.best) return result('unsatisfiable', 'no-abstract-route');
    const check = rollOut(graph.entry, partition, candidate.best);
    if (!check.candidate) {
      const record = replay(world, check.inputs, root);
      const cost = objectiveCost(objective, record.state, record.result.events);
      if (record.state.phase !== 'complete' || compareTuple(cost, candidate.best.cost) !== 0 ||
          objective === 'avoid' && record.result.score !== 0) throw new Error('Concrete lower-bound witness failed replay');
      return result('exact', 'lower-bound-attained', {
        inputs: check.inputs, cost, result: record.result, slack: root.tick ? null : timingSlack(world, check.inputs, { avoidTokens: objective === 'avoid' })
      });
    }
    if (counterexamples.length >= caps.refinements) return result('unresolved', 'refinement-budget');
    counterexamples.push(counterexample(world, partition, check));
  }
}
