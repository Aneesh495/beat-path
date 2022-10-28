import { compileLevel, parseLevel } from '../src/level.mjs';
import { solve, refine } from '../src/solver.mjs';

self.onmessage = ({ data }) => {
  try {
    const world = compileLevel(parseLevel(data.level));
    const options = { objective: data.objective, budget: 420000, root: data.root };
    const exact = solve(world, options);
    const result = exact.outcome === 'unresolved' ? refine(world, options) : exact;
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
