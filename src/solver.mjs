import { initialState, stateKey } from './model.mjs';
import { decision, stepDecision } from './decision.mjs';
import { MAX_SIZE, MAX_X_STEP } from './rules.mjs';
import { replay, timingSlack } from './replay.mjs';

export const OBJECTIVES = ['events', 'time', 'collect', 'avoid'];
const STEP_LIMIT = 2_000_000;

function checkedBudget(value) {
  if (!Number.isSafeInteger(value) || value < 1) throw new RangeError('Invalid planner budget');
  return Math.min(STEP_LIMIT, value);
}

export function compareTuple(a, b) {
  for (let index = 0; index < a.length; index++) if (a[index] !== b[index]) return a[index] - b[index];
  return 0;
}

export function objectiveCost(objective, state, events) {
  const scoreCost = -state.score || 0;
  if (objective === 'collect') return [scoreCost, events, state.tick];
  if (objective === 'time') return [state.tick, events, scoreCost];
  if (objective === 'avoid') return [events, state.tick];
  return [events, state.tick, scoreCost];
}

function lowerBound(world, objective, state, events) {
  const remaining = Math.max(0, world.level.length - Math.max(state.avatars[0].x, MAX_SIZE));
  const tick = state.tick + Math.ceil(remaining / MAX_X_STEP);
  return objectiveCost(objective, { score: world.totalScore, tick }, events);
}

function rank(world, objective, row) {
  const body = row.state.avatars[0];
  return [
    objective === 'collect' ? -row.state.score : 0,
    -body.x + row.events * (objective === 'time' ? 1 : 5),
    row.events, body.y, -row.state.score
  ];
}

function abstract(world, row, width) {
  const body = row.state.avatars[0];
  const scale = width <= 24 ? 10 : 4;
  return [Math.floor(body.x / scale), Math.floor(body.y / scale), Math.sign(body.vy),
    body.mode, body.g, row.state.avatars.length, row.state.score, row.state.input, row.state.keys,
    row.state.checkpoint, world.level.profile].join('/');
}

function narrow(world, objective, rows, width) {
  if (rows.length <= width) return rows;
  rows.sort((a, b) => compareTuple(rank(world, objective, a), rank(world, objective, b)));
  const seen = new Set();
  const keep = [];
  const defer = [];
  for (const candidate of rows) {
    const key = abstract(world, candidate, width);
    if (seen.has(key)) defer.push(candidate);
    else {
      seen.add(key);
      keep.push(candidate);
    }
    if (keep.length >= width) return keep;
  }
  return keep.concat(defer.slice(0, width - keep.length));
}

function inputsOf(row) {
  const spans = [];
  let cursor = row;
  while (cursor.parent) {
    spans.push({ mask: cursor.mask, count: cursor.state.tick - cursor.parent.state.tick });
    cursor = cursor.parent;
  }
  return spans.reverse().flatMap(item => Array(item.count).fill(item.mask));
}

export function attachRoute(world, root, row, objective) {
  const inputs = inputsOf(row);
  const played = replay(world, inputs, root);
  if (played.state.phase !== 'complete' || stateKey(played.state) !== stateKey(row.state)
      || (objective === 'avoid' && played.state.score !== 0)) {
    throw new Error('Search witness does not replay');
  }
  return { inputs, result: played.result, timeline: played.timeline,
    cost: objectiveCost(objective, row.state, row.events), slack: root.tick ? null : timingSlack(world, inputs, { avoidTokens: objective === 'avoid' }) };
}

export function* search(world, options = {}) {
  const { objective = 'events', strategy = 'exact', width = 48, root = initialState(world) } = options;
  const budget = checkedBudget(options.budget ?? 300000);
  if (strategy === 'beam' && (!Number.isSafeInteger(width) || width < 1)) throw new RangeError('Invalid beam width');
  if (!OBJECTIVES.includes(objective) || !['exact', 'beam'].includes(strategy)) throw new Error('Invalid planner options');
  if (world.level.kind !== 'finite' || root.phase !== 'live') throw new Error('Planner needs a live finite level');
  let frontier = [{ state: root, parent: null, events: 0 }];
  let best = null;
  let steps = 0;
  let expanded = 0;
  let edges = 0;
  let peak = 1;
  let pruned = 0;
  let exhausted = false;
  let interrupted = false;
  const failures = {};
  while (frontier.length) {
    const layer = new Map();
    for (const row of frontier) {
      const tick = row.state.tick;
      if (best && compareTuple(lowerBound(world, objective, row.state, row.events), best.cost) >= 0) {
        pruned++;
        continue;
      }
      if (tick >= world.level.horizon) continue;
      expanded++;
      const { masks, span } = decision(world.level, row.state);
      for (const mask of masks) {
        if (steps + span > budget) {
          interrupted = true;
          break;
        }
        const result = stepDecision(world, row.state, mask, span);
        edges++;
        steps += result.steps;
        const state = result.state;
        const events = row.events + Number(mask !== row.state.input);
        const child = { state, events, parent: row, mask };
        if (objective === 'avoid' && state.score) {
          failures.token = (failures.token ?? 0) + 1;
        } else if (state.phase === 'complete') {
          child.cost = objectiveCost(objective, state, events);
          if (!best || compareTuple(child.cost, best.cost) < 0) best = child;
        } else if (state.phase === 'live') {
          const key = stateKey(state);
          const old = layer.get(key);
          if (!old || old.events > events) layer.set(key, child);
          else pruned++;
        } else {
          failures[state.phase] = (failures[state.phase] ?? 0) + 1;
        }
        if (edges % 384 === 0) yield { steps, expanded, peak };
      }
      if (interrupted) break;
    }
    if (interrupted) break;
    const completeLayer = [...layer.values()];
    frontier = strategy === 'beam' ? narrow(world, objective, completeLayer, width) : completeLayer;
    if (completeLayer.length !== frontier.length) exhausted = true;
    peak = Math.max(peak, frontier.length);
  }
  const exact = strategy === 'exact' && !interrupted;
  const outcome = best ? (exact ? 'exact' : 'feasible') : exact ? 'unsatisfiable' : 'unresolved';
  return {
    outcome, objective, strategy, reason: interrupted ? 'step-budget' : exhausted ? 'abstract-frontier' : 'frontier-exhausted',
    stats: { steps, expanded, edges, peak, pruned, budget, failures },
    route: best ? attachRoute(world, root, best, objective) : null
  };
}

export function solve(world, options) {
  const iterator = search(world, options);
  let step = iterator.next();
  while (!step.done) step = iterator.next();
  return step.value;
}

export function refine(world, options = {}) {
  const total = checkedBudget(options.budget ?? 240000);
  const initial = solve(world, { ...options, strategy: 'beam', width: 24, budget: Math.max(1, Math.floor(total / 4)) });
  if (initial.route || initial.stats.steps === total) return { ...initial, attempts: [initial.stats] };
  const second = solve(world, { ...options, strategy: 'beam', width: 112, budget: total - initial.stats.steps });
  return { ...second, attempts: [initial.stats, second.stats] };
}

export function incrementalPlanner(world, cap = 24) {
  const solved = new Map();
  return {
    plan(root, objective = 'events') {
      const key = objective + '/' + stateKey(root);
      const remembered = solved.get(key);
      if (remembered) return { ...remembered, cacheHit: true };
      const result = refine(world, { root, objective });
      if (result.route) {
        if (solved.size >= cap) solved.delete(solved.keys().next().value);
        solved.set(key, result);
      }
      return { ...result, cacheHit: false };
    }
  };
}
