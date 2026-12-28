import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeLevel } from '../src/level.mjs';

test('offline policy kit reproduces source bytes, independent ranks, campaign and altered-claim rejection', () => {
  const dir = mkdtempSync(join(tmpdir(), 'beat-policy-kit-'));
  try {
    const builder = fileURLToPath(new URL('../tools/package-policy-kit.py', import.meta.url));
    const env = {...process.env}; delete env.NODE_TEST_CONTEXT;
    function run(cmd, args, cwd=dir) {
      return spawnSync(cmd,args,{cwd,env,encoding:'utf8',maxBuffer:32_000_000,timeout:120000});
    }
    function ok(result) {
      assert.equal(result.status,0,result.stderr+'\n'+result.stdout);
      return result.stdout;
    }
    ok(run('python3',[builder,'a.tar.gz']));
    ok(run('python3',[builder,'b.tar.gz']));
    assert.deepEqual(readFileSync(join(dir,'a.tar.gz')),readFileSync(join(dir,'b.tar.gz')));
    const isolated = join(dir,'isolated'); mkdirSync(isolated);
    ok(run('tar',['-xzf',join(dir,'a.tar.gz'),'-C',isolated]));
    assert.notEqual(run('git',['rev-parse','HEAD'],isolated).status,0);
    const kit = (...args) => run(process.execPath,['tools/policy-kit.mjs',...args],isolated);
    const identity = JSON.parse(ok(kit('identity')));
    assert.match(identity.source,/^sha256:[0-9a-f]{64}$/);
    assert.equal(identity.authenticatedGitCommit,false);
    const level = join(dir,'fixture.json'), receipt = join(dir,'receipt.json');
    writeFileSync(level,JSON.stringify(makeLevel({id:'kit-policy',title:'Kit policy',profile:'directed',
      grid:1,length:20,horizon:5,spawn:{speed:4}})));
    const first = JSON.parse(ok(kit('policy',level,'events','0')));
    const second = JSON.parse(ok(kit('policy',level,'events','1')));
    assert.equal(first.policy.optimalRoutes,'2');
    assert.notDeepEqual(first.policy.route.inputs,second.policy.route.inputs);
    for (const proof of [first,second]) {
      assert.equal(proof.source,identity.source);
      writeFileSync(receipt,JSON.stringify(proof));
      assert.equal(JSON.parse(ok(kit('verify',receipt,level))).verified,true);
    }
    for (const mutate of [
      p=>p.source='0'.repeat(40), p=>p.policy.optimalRoutes='3', p=>p.policy.rank='0',
      p=>p.policy.firstMoves[0].count='99', p=>p.policy.route.inputs=first.policy.route.inputs,
    ]) {
      const bad=structuredClone(second);mutate(bad);
      writeFileSync(receipt,JSON.stringify(bad));
      assert.notEqual(kit('verify',receipt,level).status,0);
    }
    ok(run(process.execPath,['--test','test/optimal-policy.test.mjs'],isolated));
    const campaign=JSON.parse(ok(kit('audit')));
    assert.equal(campaign.source,identity.source);
    assert.equal(campaign.summary.uniqueLevels,110);
    assert.equal(campaign.summary.verified,146);
    assert.equal(campaign.summary.nativeUnresolved,0);
    assert.equal(campaign.summary.independentUnresolved,0);
    console.log('Offline policy kit verified:',JSON.stringify(campaign.summary));
    ok(run('python3',['tools/package-policy-kit.py','repacked.tar.gz'],isolated));
    assert.deepEqual(readFileSync(join(dir,'a.tar.gz')),readFileSync(join(isolated,'repacked.tar.gz')));
    const member=join(isolated,'docs/policy-kit.md');
    writeFileSync(member,readFileSync(member,'utf8')+'\nchanged');
    assert.notEqual(kit('identity').status,0);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
