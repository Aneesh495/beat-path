import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

test('standalone affine alignment source archive is reproducible and runs after extraction',()=>{
  const area=mkdtempSync(join(tmpdir(),'symbol-align-'));
  try {
    const builder=fileURLToPath(new URL('../tools/package-symbol-alignment-study.py',import.meta.url));
    const env={...process.env};delete env.NODE_TEST_CONTEXT;
    const invoke=(cmd,args,cwd=area,input)=>spawnSync(cmd,args,{cwd,input,env,encoding:'utf8',maxBuffer:10_000_000});
    const check=result=>{
      assert.equal(result.status,0,result.stdout+'\n'+result.stderr);
      return result.stdout;
    };
    check(invoke('python3',[builder,'one.tar.gz']));
    check(invoke('python3',[builder,'two.tar.gz']));
    assert.deepEqual(readFileSync(join(area,'one.tar.gz')),readFileSync(join(area,'two.tar.gz')));
    const extracted=join(area,'isolated');mkdirSync(extracted);
    check(invoke('tar',['-xzf',join(area,'one.tar.gz'),'-C',extracted]));
    const tests=check(invoke(process.execPath,['--test','--test-reporter=tap','test/symbol-alignment.test.mjs','test/symbol-alignment-cli.test.mjs'],extracted));
    assert.match(tests,/pass 8/);
    const a=JSON.stringify(Array(64).fill(0)),b=JSON.stringify(Array(64).fill(1));
    const proof=check(invoke(process.execPath,['study/symbol-alignment-cli.mjs','proof',a,b,'0,0,0'],extracted));
    const verified=check(invoke(process.execPath,['study/symbol-alignment-cli.mjs','verify'],extracted,proof));
    assert.equal(JSON.parse(verified).count,'706829476163540077094231781323762631545566527489');
    const bad=JSON.parse(proof);bad.states[0][1]='1';
    assert.notEqual(invoke(process.execPath,['study/symbol-alignment-cli.mjs','verify'],extracted,JSON.stringify(bad)+'\n').status,0);
    check(invoke('python3',['tools/package-symbol-alignment-study.py','repacked.tar.gz'],extracted));
    assert.deepEqual(readFileSync(join(area,'one.tar.gz')),readFileSync(join(extracted,'repacked.tar.gz')));
  } finally { rmSync(area,{recursive:true,force:true}); }
});
