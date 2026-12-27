// Standalone finite affine-gap alignment of abstract integer-symbol words.
// No audio, musical notes, game state, level rules, or external data.
const MAX_LENGTH = 128;
const MAX_WORK = 200_000;
const START = 0, LEFT = 1, RIGHT = 2;
const OPS = ['D', 'L', 'R'];

function bounded(value, min, max) {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

function validate(left, right, costs, budget) {
  for (const word of [left, right]) {
    if (!Array.isArray(word) || word.length > MAX_LENGTH ||
        [...word].some(symbol => !bounded(symbol, 0, 15))) {
      throw new Error('Expected a bounded dense integer-symbol word');
    }
  }
  if (!costs || !['substitution', 'open', 'extend'].every(
    key => bounded(costs[key], 0, 32)
  )) {
    throw new Error('Expected bounded nonnegative integer costs');
  }
  if (!bounded(budget, 0, MAX_WORK)) throw new Error('Invalid work budget');
}

function children(left, right, costs, i, j, previous) {
  const result = [];
  if (i < left.length && j < right.length) {
    result.push([0, i + 1, j + 1, left[i] === right[j] ? 0 : costs.substitution]);
  }
  if (i < left.length) {
    result.push([LEFT, i + 1, j, costs.extend + (previous === LEFT ? 0 : costs.open)]);
  }
  if (j < right.length) {
    result.push([RIGHT, i, j + 1, costs.extend + (previous === RIGHT ? 0 : costs.open)]);
  }
  return result;
}

// One state for each pair of suffix indices and previous operation category.
// The cost of a length-k gap run is open + k * extend. Switching gap
// direction starts a new run; all distinct monotone scripts are counted.
function buildTable(left, right, costs, budget) {
  validate(left, right, costs, budget);
  const cols = right.length + 1;
  const index = (i, j, previous) => 3 * (i * cols + j) + previous;
  const table = Array((left.length + 1) * cols * 3);
  let work = 0;
  for (let i = left.length; i >= 0; i--) {
    for (let j = right.length; j >= 0; j--) {
      for (let previous = 0; previous < 3; previous++) {
        if (i === left.length && j === right.length) {
          table[index(i,j,previous)] = { cost: 0, count: 1n };
          continue;
        }
        const successors = children(left, right, costs, i, j, previous);
        if (work + successors.length > budget) return { status: 'unknown', work };
        work += successors.length;
        let best = Infinity, count = 0n;
        for (const [op, ni, nj, edge] of successors) {
          const child = table[index(ni,nj,op)];
          const total = child.cost + edge;
          if (total < best) { best = total; count = child.count; }
          else if (total === best) count += child.count;
        }
        table[index(i,j,previous)] = { cost: best, count };
      }
    }
  }
  return { status: 'exact', work, table, index };
}

const DEFAULT_COSTS = Object.freeze({ substitution: 2, open: 2, extend: 1 });

export function affineAlignment(left, right, costs = DEFAULT_COSTS, budget = MAX_WORK) {
  const result = buildTable(left, right, costs, budget);
  if (result.status !== 'exact') return result;
  const root = result.table[result.index(0,0,START)];
  return { status: 'exact', work: result.work, cost: root.cost, count: root.count };
}


function optimalChildren(left, right, costs, table, index, i, j, previous) {
  const parent = table[index(i,j,previous)];
  return children(left,right,costs,i,j,previous).filter(([op,ni,nj,edge]) =>
    edge + table[index(ni,nj,op)].cost === parent.cost
  );
}

// Canonical lexicographic order D < L < R. Exact suffix mass makes it
// possible to jump to any rank without materializing the family.
export function unrankAffineAlignment(left, right, rank, costs = DEFAULT_COSTS, budget = MAX_WORK) {
  if (typeof rank !== 'bigint' || rank < 0n) throw new Error('Invalid alignment rank');
  const result = buildTable(left,right,costs,budget);
  if (result.status !== 'exact') return result;
  const {table,index} = result;
  const root = table[index(0,0,START)];
  if (rank >= root.count) throw new Error('Alignment rank out of range');
  let i=0,j=0,previous=START,script='';
  while(i<left.length || j<right.length) {
    let chosen = false;
    for(const [op,ni,nj] of optimalChildren(left,right,costs,table,index,i,j,previous)) {
      const child = table[index(ni,nj,op)];
      if(rank >= child.count) rank -= child.count;
      else {
        script += OPS[op]; i=ni; j=nj; previous=op; chosen=true; break;
      }
    }
    if(!chosen) throw new Error('Inconsistent optimal suffix counts');
  }
  return {status:'exact',work:result.work,script,cost:root.cost,count:root.count};
}

export function rankAffineAlignment(left,right,script,costs=DEFAULT_COSTS,budget=MAX_WORK) {
  if(typeof script!=='string' || script.length>2*MAX_LENGTH || /[^DLR]/.test(script)) {
    throw new Error('Invalid alignment script');
  }
  const result=buildTable(left,right,costs,budget);
  if(result.status!=='exact') return result;
  const {table,index}=result;
  const root=table[index(0,0,START)];
  let i=0,j=0,previous=START,rank=0n;
  for(const letter of script) {
    let chosen=false;
    for(const [op,ni,nj] of optimalChildren(left,right,costs,table,index,i,j,previous)) {
      if(OPS[op]===letter) {
        i=ni;j=nj;previous=op;chosen=true;break;
      }
      rank+=table[index(ni,nj,op)].count;
    }
    if(!chosen) throw new Error('Script is invalid or not optimal');
  }
  if(i!==left.length || j!==right.length) throw new Error('Incomplete alignment script');
  return {status:'exact',work:result.work,rank,cost:root.cost,count:root.count};
}
