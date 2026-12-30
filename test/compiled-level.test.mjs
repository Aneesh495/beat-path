import assert from 'node:assert/strict';
import test from 'node:test';
import { compileLevel, makeLevel } from '../src/level.mjs';

test('compiled world is detached from the editable track and nested motion', () => {
  const level = makeLevel({ id: 'snapshot', title: 'Snapshot', grid: 1,
    objects: [{ id: 'moving', type: 'hazard', x: 10, y: 60, w: 2, h: 2,
      motion: { axis: 'x', travel: 5, halfPeriod: 2 } }] });
  const world = compileLevel(level);
  assert.equal(world.nearby(64, 64).length, 0);
  level.objects[0].motion.travel = 48;
  level.objects[0].x = 50;
  level.spawn.x = 90;
  level.grid = 4;
  level.required.push('nonexistent');
  assert.equal(world.level.grid, 1);
  assert.equal(world.level.spawn.x, 8);
  assert.deepEqual(world.level.required, []);
  assert.equal(world.objects[0].motion.travel, 5);
  assert.equal(world.objects[0].x, 10);
  assert.equal(world.nearby(64, 64).length, 0);
  assert.equal(world.nearby(10, 10)[0].id, 'moving');
});


test('adjacent spatial unions preserve original object order and reuse exact merged indices', () => {
  let state=0x5c0ffee;
  const next=()=>state=(Math.imul(state,1664525)+1013904223)>>>0;
  let queries=0, oldMembershipVisits=0, mergeComparisons=0, cachedPairs=0;
  for(const shape of ['dense','sparse','mixed']){
    const objects=Array.from({length:256},(_,i)=>{
      const x=shape==='dense'?next()%150:next()%4700;
      const w=shape==='sparse'?1+next()%8:1+next()%100;
      const motion={axis:'x',travel:1+next()%24,halfPeriod:1+next()%20};
      return {id:'h'+i,type:'hazard',x,y:50,w,h:2,motion};
    });
    const world=compileLevel(makeLevel({id:'index-'+shape,title:'Spatial index control',length:4800,objects}));
    const spans=objects.map(o=>[Math.floor(o.x/32),Math.floor((o.x+o.w+o.motion.travel)/32)]);
    const query=(left,right)=>{
      const first=Math.floor(left/32),last=Math.floor(right/32);
      const expected=spans.flatMap(([start,end],index)=>start<=last&&end>=first?[index]:[]);
      const actual=world.nearby(left,right).map(o=>o.index);
      assert.deepEqual(actual,expected,shape+' '+left+'..'+right);
      if(last===first+1) for(const [start,end] of spans){
        oldMembershipVisits+=Number(start<=first&&end>=first)+Number(start<=last&&end>=last);
      }
      queries++;
    };
    for(let x=-6;x<=4820;x+=7)for(const width of [0,6,12,24,41,128])query(x,x+width);
    const once=world.spatialIndexStats();
    for(let x=-6;x<=4820;x+=7)for(const width of [6,12,24])query(x,x+width);
    assert.deepEqual(world.spatialIndexStats(),once);
    assert.ok(once.cachedAdjacentPairs>0);
    cachedPairs+=once.cachedAdjacentPairs;
    mergeComparisons+=once.mergeComparisons;
    assert.ok(once.cachedAdjacentPairs<=151);
  }
  assert.ok(queries>18_000);
  assert.ok(oldMembershipVisits>20*mergeComparisons);
  console.log('spatial adjacent reuse:',queries,'literal ordered queries,',
    oldMembershipVisits,'baseline set insertions,',mergeComparisons,'one-time merge comparisons,',cachedPairs,'pairs');
});
