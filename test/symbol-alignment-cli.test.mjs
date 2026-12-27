import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const cli=fileURLToPath(new URL('../study/symbol-alignment-cli.mjs',import.meta.url));
function run(args,input) {
  return spawnSync(process.execPath,[cli,...args],{input,encoding:'utf8',maxBuffer:10_000_000});
}
test('offline symbolic CLI proves, ranks and replays a detached result',()=>{
  const a='[0,1]',b='[1,0]',costs='0,0,0';
  const align=run(['align',a,b,costs]);
  assert.equal(align.status,0);
  assert.equal(JSON.parse(align.stdout).count,'13');
  const last=run(['unrank',a,b,'12',costs]);
  assert.equal(last.status,0);
  assert.equal(JSON.parse(last.stdout).script,'RRLL');
  const inverse=run(['rank',a,b,'RRLL',costs]);
  assert.equal(inverse.status,0);assert.equal(JSON.parse(inverse.stdout).rank,'12');
  const proof=run(['proof',a,b,costs]);
  assert.equal(proof.status,0);
  const verify=run(['verify'],proof.stdout);
  assert.equal(verify.status,0);assert.equal(JSON.parse(verify.stdout).count,'13');
  const changed=JSON.parse(proof.stdout);changed.states[0][1]='12';
  assert.notEqual(run(['verify'],JSON.stringify(changed)+'\n').status,0);
  assert.notEqual(run(['align','[99]',b,costs]).status,0);
  assert.notEqual(run(['unrank',a,b,'013',costs]).status,0);
  assert.notEqual(run(['other']).status,0);
});
