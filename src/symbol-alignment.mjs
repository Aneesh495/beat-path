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


const CERT_LIMIT = 8_000_000;

// Every state is represented in fixed ascending (i,j,previous) order.
// Decimal strings preserve exact counts across JSON serialization.
export function buildAlignmentCertificate(left,right,costs=DEFAULT_COSTS,budget=MAX_WORK) {
  const computed=buildTable(left,right,costs,budget);
  if(computed.status!=='exact') return computed;
  return {
    version:'affine-symbol-v1',left:[...left],right:[...right],
    costs:{substitution:costs.substitution,open:costs.open,extend:costs.extend},
    work:computed.work,
    states:computed.table.map(({cost,count})=>[cost,count.toString()])
  };
}

function exactKeys(value, keys) {
  return value!==null && typeof value==='object' && !Array.isArray(value) &&
    Object.keys(value).length===keys.length && keys.every(key=>Object.hasOwn(value,key));
}

// Verify evidence by independent index arithmetic and explicit outgoing
// transitions. No call to the builder or its children/optimal helpers.
// All rows are checked in reverse order so a supplied child is already
// verified before it is used in a recurrence.
export function verifyAlignmentCertificate(certificate) {
  if(!exactKeys(certificate,['version','left','right','costs','work','states']) ||
      certificate.version!=='affine-symbol-v1' ||
      !exactKeys(certificate.costs,['substitution','open','extend'])) {
    throw new Error('Invalid certificate shape');
  }
  const {left,right,costs,work,states}=certificate;
  validate(left,right,costs,work);
  const m=left.length,n=right.length,w=n+1;
  if(!Array.isArray(states)||states.length!==3*(m+1)*w) {
    throw new Error('Missing or extra certificate state');
  }
  const observed=states.map(row=>{
    if(!Array.isArray(row)||row.length!==2||!bounded(row[0],0,16384)||
       typeof row[1]!=='string'||!(/^[1-9][0-9]{0,159}$/).test(row[1])) {
      throw new Error('Invalid certificate state');
    }
    return {cost:row[0],count:BigInt(row[1])};
  });
  let traversed=0;
  for(let i=m;i>=0;i--) for(let j=n;j>=0;j--) for(let prev=2;prev>=0;prev--) {
    const here=observed[3*(i*w+j)+prev];
    if(i===m&&j===n) {
      if(here.cost!==0||here.count!==1n) throw new Error('Invalid terminal evidence');
      continue;
    }
    const branches=[];
    if(i<m&&j<n) branches.push([3*((i+1)*w+j+1),left[i]!==right[j]?costs.substitution:0]);
    if(i<m) branches.push([3*((i+1)*w+j)+1,prev===1?costs.extend:costs.open+costs.extend]);
    if(j<n) branches.push([3*(i*w+j+1)+2,prev===2?costs.extend:costs.open+costs.extend]);
    traversed+=branches.length;
    const totals=branches.map(([at,edge])=>observed[at].cost+edge);
    const min=Math.min(...totals);
    let count=0n;
    for(let k=0;k<branches.length;k++) if(totals[k]===min) {
      count+=observed[branches[k][0]].count;
    }
    if(here.cost!==min||here.count!==count) throw new Error('Invalid transition recurrence');
  }
  if(traversed!==work) throw new Error('Invalid transition work count');
  return {status:'exact',work,cost:observed[0].cost,count:observed[0].count};
}

export function encodeAlignmentCertificate(certificate) {
  verifyAlignmentCertificate(certificate);
  const {version,left,right,costs,work,states}=certificate;
  return JSON.stringify({
    version,left,right,costs:{substitution:costs.substitution,open:costs.open,extend:costs.extend},
    work,states
  })+'\n';
}

export function decodeAlignmentCertificate(text) {
  if(typeof text!=='string'||text.length>CERT_LIMIT) throw new Error('Invalid certificate size');
  const candidate=JSON.parse(text);
  if(encodeAlignmentCertificate(candidate)!==text) throw new Error('Noncanonical certificate encoding');
  return candidate;
}
