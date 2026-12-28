import assert from 'node:assert/strict';
import { authored, custom, impossible, mixedTracks } from '../levels/index.mjs';
import { compileLevel, canonicalLevel } from '../src/level.mjs';
import { optimalPolicy } from '../src/optimal-policy.mjs';
import { OBJECTIVES } from '../src/solver.mjs';
import { backwardAudit, independentReplay } from './reference.mjs';
import { activeSource, json, sha } from './protocol.mjs';

import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

export function runPolicyAudit(source) {
  // Fixed original corpus only, no arbitrary external inputs or live effects.
  // Larger graphs remain explicitly unresolved at the frozen per-case bound.
  const limits = { states: 12000, steps: 100000 };
  const expandedLimits = { states: 24000, steps: 300000 };
  const groups = [
    ['authored', authored], ['interchange', custom], ['impossible', impossible]
  ];
  const cases = groups.flatMap(([family, levels]) => levels.map(level => ({family, level, objective: 'events'})));
  for (const level of [...mixedTracks.slice(0, 3), ...authored.filter((_, i) => i >= 1 && i <= 36 && (i - 1) % 4 === 0)]) {
    for (const objective of OBJECTIVES.filter(x => x !== 'events')) cases.push({ family: 'objective-contrast', level, objective });
  }
  const keys = new Set(cases.map(({ level, objective }) => level.id + ':' + objective));
  assert.equal(keys.size, cases.length);
  const entries = [];
  let sampledExtra = 0;
  for (const { family, level, objective } of cases) {
    const world = compileLevel(level);
    const initial = optimalPolicy(world, { objective, ...limits });
    const selectedLimits = initial.outcome === 'unresolved' ? expandedLimits : limits;
    const native = initial.outcome === 'unresolved'
      ? optimalPolicy(world, { objective, ...selectedLimits })
      : initial;
    const entry = { family, level: level.id, mode: level.spawn.mode, objective,
      levelHash: sha(canonicalLevel(level)), nativeOutcome: native.outcome,
      initialOutcome: initial.outcome, initialReason: initial.reason,
      initialStats: initial.stats, selectedLimits,
      independentOutcome: null, verified: false, cost: native.cost,
      optimalRoutes: native.optimalRoutes, ranks: [], stats: native.stats };
    if (native.outcome !== 'unresolved') {
      const independent = backwardAudit(level, objective, selectedLimits.steps, true, native.rank);
      entry.independentOutcome = independent.outcome;
      if (independent.outcome !== 'unresolved') {
        assert.equal(independent.outcome, native.outcome, level.id + ': status');
        assert.deepEqual(independent.cost, native.cost, level.id + ': cost');
        assert.equal(independent.optimalRoutes, native.optimalRoutes, level.id + ': count');
        assert.deepEqual(independent.firstMoves,
          native.firstMoves.map(({ mask, count }) => ({ mask, count })), level.id + ': first masks');
        entry.verified = true;
        if (native.outcome === 'exact') {
          const ranks = new Set(['0']);
          const count = BigInt(native.optimalRoutes);
          if (count > 1n && native.stats.states <= 5000 && sampledExtra < 36) {
            ranks.add((count / 2n).toString());
            ranks.add((count - 1n).toString());
            sampledExtra++;
          }
          for (const rank of ranks) {
            const selected = rank === '0' ? native : optimalPolicy(world, { objective, ...selectedLimits, rank });
            const ref = rank === '0' ? independent : backwardAudit(level, objective, selectedLimits.steps, true, rank);
            assert.equal(ref.outcome, 'exact');
            assert.deepEqual(selected.route.inputs, ref.rankedInputs, level.id + ': rank ' + rank);
            const played = independentReplay(level, ref.rankedInputs).result;
            for (const [key, value] of Object.entries(played)) assert.equal(selected.route.result[key], value);
            entry.ranks.push(rank);
          }
        }
      }
    }
    entries.push(entry);
  }
  const summary = { cases: entries.length, uniqueLevels: new Set(entries.map(x => x.level)).size,
    nativeExact: entries.filter(x => x.nativeOutcome === 'exact').length,
    nativeUnsatisfiable: entries.filter(x => x.nativeOutcome === 'unsatisfiable').length,
    nativeUnresolved: entries.filter(x => x.nativeOutcome === 'unresolved').length,
    initialUnresolved: entries.filter(x => x.initialOutcome === 'unresolved').length,
    recoveredAtExpandedBound: entries.filter(x => x.initialOutcome === 'unresolved' && x.verified).length,
    unresolvedCases: entries.filter(x => x.nativeOutcome === 'unresolved' || x.independentOutcome === 'unresolved')
      .map(x => ({ level: x.level, objective: x.objective, native: x.nativeOutcome,
        independent: x.independentOutcome, initialReason: x.initialReason, stats: x.stats })),
    independentUnresolved: entries.filter(x => x.independentOutcome === 'unresolved').length,
    verified: entries.filter(x => x.verified).length,
    rankedReplays: entries.reduce((total, x) => total + x.ranks.length, 0),
    multiRankCases: entries.filter(x => x.ranks.length > 1).length,
    verifiedModes: [...new Set(entries.filter(x => x.verified && x.nativeOutcome === 'exact').map(x => x.mode))].sort(),
    impossibleVerified: entries.filter(x => x.family === 'impossible' && x.verified && x.nativeOutcome === 'unsatisfiable').length
  };
  assert.equal(summary.uniqueLevels, 110);
  assert.equal(summary.impossibleVerified, impossible.length);
  assert.equal(summary.nativeExact + summary.nativeUnsatisfiable + summary.nativeUnresolved, summary.cases);
  assert.ok(summary.rankedReplays > 0 && summary.multiRankCases > 0);
  return { format: 1, source, limits, expandedLimits, summary, entries };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const packet = runPolicyAudit(activeSource());
  if (process.argv.includes('--summary')) console.log('Original optimal policy campaign:', json(packet.summary));
  else console.log(json(packet));
}
