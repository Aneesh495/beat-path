import test from 'node:test';
import assert from 'node:assert/strict';
import { affineAlignment, rankAffineAlignment, unrankAffineAlignment, buildAlignmentCertificate, verifyAlignmentCertificate, encodeAlignmentCertificate, decodeAlignmentCertificate } from '../src/symbol-alignment.mjs';

// Independently generate all literal monotone scripts, then score each
// maximal same-direction gap run as a single block.
function scripts(m, n) {
  if (!m && !n) return [''];
  return [
    ...(m && n ? scripts(m-1,n-1).map(s=>'D'+s) : []),
    ...(m ? scripts(m-1,n).map(s=>'L'+s) : []),
    ...(n ? scripts(m,n-1).map(s=>'R'+s) : [])
  ];
}
function literalCost(script, a, b, costs) {
  let i=0, j=0, cost=0;
  for (const block of script.match(/D|L+|R+/g) ?? []) {
    if (block === 'D') {
      cost += a[i++] === b[j++] ? 0 : costs.substitution;
    } else {
      cost += costs.open + block.length * costs.extend;
      if (block[0] === 'L') i += block.length;
      else j += block.length;
    }
  }
  assert.equal(i,a.length); assert.equal(j,b.length);
  return cost;
}
function words(max) {
  const all=[[]];
  for (let n=1;n<=max;n++) for (let mask=0;mask<1<<n;mask++) {
    all.push(Array.from({length:n},(_,i)=>mask>>i&1));
  }
  return all;
}
const schemes = [
  {substitution:2,open:2,extend:1},
  {substitution:6,open:0,extend:1},
  {substitution:0,open:0,extend:0},
  {substitution:3,open:4,extend:0}
];
test('exact affine alignment costs and counts match literal scripts',()=>{
  for(const a of words(3)) for(const b of words(3)) for(const costs of schemes) {
    const values=scripts(a.length,b.length).map(s=>literalCost(s,a,b,costs));
    const best=Math.min(...values),count=BigInt(values.filter(x=>x===best).length);
    const result=affineAlignment(a,b,costs);
    assert.equal(result.status,'exact');
    assert.equal(result.cost,best);
    assert.equal(result.count,count);
  }
});
test('large zero-cost family has independently checked Delannoy count and explicit cap',()=>{
  const n=64, zero={substitution:0,open:0,extend:0};
  const counts=Array.from({length:n+1},()=>Array(n+1).fill(1n));
  for(let i=1;i<=n;i++) for(let j=1;j<=n;j++) {
    counts[i][j]=counts[i-1][j]+counts[i][j-1]+counts[i-1][j-1];
  }
  const a=Array(n).fill(0),b=Array(n).fill(1),result=affineAlignment(a,b,zero);
  assert.equal(result.status,'exact');
  assert.equal(result.cost,0);
  assert.equal(result.count,counts[n][n]);
  assert.ok(result.count>2n**128n);
  assert.deepEqual(affineAlignment(a,b,zero,result.work),result);
  const unknown=affineAlignment(a,b,zero,result.work-1);
  assert.equal(unknown.status,'unknown');
  assert.equal('cost' in unknown,false);
  assert.equal('count' in unknown,false);
  assert.deepEqual(affineAlignment([],[],zero,0),{status:'exact',work:0,cost:0,count:1n});
});
test('reject malformed symbols, costs and work bounds',()=>{
  assert.throws(()=>affineAlignment([0,,1],[]));
  assert.throws(()=>affineAlignment([-1],[]));
  assert.throws(()=>affineAlignment([Infinity],[]));
  assert.throws(()=>affineAlignment(Array(129).fill(0),[]));
  assert.throws(()=>affineAlignment([],[],{substitution:-1,open:0,extend:0}));
  assert.throws(()=>affineAlignment([],[],schemes[0],-1));
});


test('canonical rank and unrank match literal sorted optimal scripts',()=>{
  let checked=0;
  for(const a of words(3)) for(const b of words(3)) for(const costs of schemes) {
    const candidates=scripts(a.length,b.length);
    const best=Math.min(...candidates.map(s=>literalCost(s,a,b,costs)));
    const optimal=candidates.filter(s=>literalCost(s,a,b,costs)===best).sort();
    for(const [k,script] of optimal.entries()) {
      const actual=unrankAffineAlignment(a,b,BigInt(k),costs);
      assert.equal(actual.script,script);
      assert.equal(actual.cost,best);
      assert.equal(actual.count,BigInt(optimal.length));
      assert.equal(rankAffineAlignment(a,b,script,costs).rank,BigInt(k));
      checked++;
    }
    assert.throws(()=>unrankAffineAlignment(a,b,BigInt(optimal.length),costs));
  }
  assert.equal(checked,7522);
});
test('arbitrary BigInt ranks and malformed scripts are explicit',()=>{
  const a=Array(64).fill(0),b=Array(64).fill(1),zero=schemes[2];
  const root=affineAlignment(a,b,zero);
  for(const rank of [0n,1n,root.count/2n,root.count-2n,root.count-1n]) {
    const result=unrankAffineAlignment(a,b,rank,zero);
    assert.equal(literalCost(result.script,a,b,zero),0);
    assert.equal(rankAffineAlignment(a,b,result.script,zero).rank,rank);
  }
  assert.equal(unrankAffineAlignment(a,b,0n,zero).script,'D'.repeat(64));
  assert.equal(unrankAffineAlignment(a,b,root.count-1n,zero).script,'R'.repeat(64)+'L'.repeat(64));
  assert.throws(()=>unrankAffineAlignment([0],[0],1n));
  assert.throws(()=>unrankAffineAlignment([0],[0],-1n));
  assert.throws(()=>unrankAffineAlignment([0],[0],0));
  assert.throws(()=>rankAffineAlignment([0],[0],'LR'));
  assert.throws(()=>rankAffineAlignment([0],[0],'DD'));
  assert.throws(()=>rankAffineAlignment([0],[0],''));
  assert.throws(()=>rankAffineAlignment([0],[0],'x'));
  const unknown=unrankAffineAlignment(a,b,0n,zero,root.work-1);
  assert.equal(unknown.status,'unknown');
  assert.equal('script' in unknown,false);
});


test('detached alignment recurrence verifies all literal small words and rejects altered evidence',()=>{
  for(const a of words(2)) for(const b of words(2)) for(const costs of schemes) {
    const cert=buildAlignmentCertificate(a,b,costs);
    const text=encodeAlignmentCertificate(cert);
    const replay=verifyAlignmentCertificate(decodeAlignmentCertificate(text));
    const literal=scripts(a.length,b.length).map(s=>literalCost(s,a,b,costs));
    const minimum=Math.min(...literal);
    assert.equal(replay.cost,minimum);
    assert.equal(replay.count,BigInt(literal.filter(x=>x===minimum).length));
    assert.deepEqual(replay,affineAlignment(a,b,costs));
  }
  const cert=buildAlignmentCertificate([1,0,1],[0,1,0],schemes[0]);
  const mutate=fn=>{const bad=structuredClone(cert);fn(bad);return bad;};
  assert.throws(()=>verifyAlignmentCertificate(mutate(x=>x.states[0][0]++)));
  assert.throws(()=>verifyAlignmentCertificate(mutate(x=>x.states[4][1]='999')));
  assert.throws(()=>verifyAlignmentCertificate(mutate(x=>x.states.pop())));
  assert.throws(()=>verifyAlignmentCertificate(mutate(x=>x.states.push([0,'1']))));
  assert.throws(()=>verifyAlignmentCertificate(mutate(x=>x.states.at(-1)[1]='2')));
  assert.throws(()=>verifyAlignmentCertificate(mutate(x=>x.work++)));
  assert.throws(()=>verifyAlignmentCertificate(mutate(x=>x.states[0][1]='01')));
  assert.throws(()=>verifyAlignmentCertificate(mutate(x=>x.extra=true)));
  assert.throws(()=>decodeAlignmentCertificate(encodeAlignmentCertificate(cert)+'\n'));
  assert.throws(()=>decodeAlignmentCertificate('x'.repeat(8_000_001)));
});
test('large detached Delannoy proof checks all table states',()=>{
  const a=Array(64).fill(0),b=Array(64).fill(1),zero=schemes[2];
  const cert=buildAlignmentCertificate(a,b,zero);
  assert.equal(cert.states.length,12675);
  const evidence=encodeAlignmentCertificate(cert);
  const replay=verifyAlignmentCertificate(decodeAlignmentCertificate(evidence));
  assert.equal(replay.count,706829476163540077094231781323762631545566527489n);
  assert.equal(replay.work,37248);
  assert.equal(buildAlignmentCertificate(a,b,zero,37247).status,'unknown');
});
