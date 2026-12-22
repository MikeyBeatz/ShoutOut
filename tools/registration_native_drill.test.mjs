import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {mkdtempSync, rmSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {runInNewContext} from 'node:vm';
import {runDrill} from './registration_native_drill.mjs';
import {verifyDrillSource} from './registration_native_release.mjs';
import {recoveryFixture} from './registration_native_recovery_fixture.mjs';
import {digest, target} from './registration_protection_state.mjs';

const project='--project='+target.project;
const sha='a'.repeat(40);
const source=[project,'--source-commit='+sha,'--ci-run=123'];
const owner='synthetic@example.invalid';
const pilot='registrationNativeRecovery/pilotV1', drill='registrationNativeDrill/handoverV1';
const absent=name=>({status:404,body:{error:{code:404,status:'NOT_FOUND',message:'Document "' + name + '" not found.'}}});

function fixture(t) {
  const root=mkdtempSync(join(tmpdir(),'dev-drill-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const cloud=recoveryFixture();
  const f={cloud,requests:[],writes:[],now:100,operator:digest(owner),pilotBusy:false,
    bucket:{mode:'inherited',metageneration:'3',digest:digest('config')}};
  const send=async(method,url,body,kind)=>{
    f.requests.push({method,url});
    if (method!=='GET') f.writes.push(kind);
    if (url.endsWith(pilot)) {
      assert.equal(method,'GET');
      return f.pilotBusy ? {status:403} : absent(url.split('/v1/')[1]);
    }
    if (f.fail===kind) {
      f.deferred=()=>send(method,url,body,kind);
      throw Error('disconnected');
    }
    if (kind==='delete') {
      cloud.document=null;
      return {status:200,body:{}};
    }
    if (kind==='object-delete' || kind==='object-metadata') {
      const name=decodeURIComponent(new URL(url).pathname.split('/o/')[1]);
      if (kind==='object-delete') {
        cloud.objects.delete(name);
        return {status:204,body:null};
      }
      if (!cloud.objects.has(name)) return {status:404,body:{error:{code:404,
        message:'No such object: '+target.project+'.firebasestorage.app/'+name}}};
    }
    if (kind==='read' && !cloud.document) return absent(url.split('/v1/')[1]);
    // Reuse the stateful in-memory CAS double. The caller must exclusively
    // use the drill document even for read-after-write verification.
    if (kind==='read' || kind==='write') assert(url.includes('/documents/'+drill));
    const reply=await cloud.send(method,url.replace(drill,pilot),body,kind);
    if (kind==='write') f.last=structuredClone(reply.body);
    return reply;
  };
  const handles={root,clock:()=>f.now,verify:()=>({requiredChecks:23}),
    open:async mode=>{f.mode=mode; return {operator:f.operator,verifyOperator:async()=>f.operator,send};},
    inspect:async()=>structuredClone(f.bucket),
    enforce:async()=>{
      f.writes.push('policy');
      f.bucket={...f.bucket,mode:'enforced',metageneration:'4'};
      if (f.timeout) throw Error('interrupted');
      return structuredClone(f.bucket);
    }};
  const run=(action,...extra)=>runDrill([action,...source,...(action==='plan'?[]:['--plan='+f.plan]),
    ...(['prepare','enforce','cleanup'].includes(action)?['--apply']:[]),...extra],handles);
  f.planRun=async()=>{f.plan=(await run('plan')).plan;};
  f.protect=async()=>{await f.planRun(); await run('enforce'); f.now+=600000;};
  return Object.assign(f,{handles,run});
}

// Execute the actual generated phone block with fake gcloud and Firestore.
async function phone(f,script,options={}) {
  const lines=script.split('\n');
  assert.equal(lines.shift(),"node --input-type=commonjs <<'SHOUTOUT_CHECK'");
  assert.equal(lines.pop(),'SHOUTOUT_CHECK');
  assert(!script.includes(owner));
  let output,gets=0,files=0;
  function exec(program,args) {
    assert.equal(program,'gcloud');
    if (args[1]==='list') return options.wrongAccount?'stranger':owner;
    if (args[1]==='print-access-token') return 'synthetic-only';
    assert.equal(args.slice(0,2).join(' '),'storage cat');
    const [path,g]=args[2].split('#');
    assert(path.startsWith('gs://'+target.project+'.firebasestorage.app/registrationNativeDrill/v1/'));
    const o=f.cloud.objects.get(path.split('.app/')[1]);
    assert.equal(o.metadata.generation,g);
    files++;
    return options.corrupt?'stale':o.bytes.toString();
  }
  async function fetch(url,init) {
    assert.equal(url,'https://firestore.googleapis.com/v1/'+f.cloud.document.name);
    assert.equal(init.redirect,'error');
    assert.equal(init.method,undefined);
    assert.equal(init.headers.Authorization,'Bearer synthetic-only');
    gets++;
    const doc=structuredClone(f.cloud.document);
    if (options.stale && gets===1) doc.fields.sequence.integerValue='1';
    if (options.race && gets===2) doc.updateTime='2027-01-01T00:00:00Z';
    return {status:200,json:async()=>doc};
  }
  await runInNewContext(lines.join('\n'),{require:name=>name==='node:crypto'?{createHash}:{execFileSync:exec},
    console:{log:s=>output=s},fetch,AbortSignal});
  return {output,gets,files};
}

test('two pinned generations, fresh device, changed receipt, restart and idempotent cleanup',async t=>{
  const f=fixture(t);
  await f.protect();
  const result=await f.run('prepare');
  assert.equal(result.sequence,2);
  assert.equal(f.cloud.objects.size,2);
  assert.equal(f.cloud.writes,2);
  assert.equal((await f.run('phone')).phone,result.phone);
  assert.equal(f.mode,'check');
  assert.deepEqual(await phone(f,result.phone),{output:'HANDOVER_OK',gets:2,files:2});
  for (const key of ['wrongAccount','corrupt','stale','race']) {
    assert.equal((await phone(f,result.phone,{[key]:true})).output,'HANDOVER_CHECK');
  }
  await assert.rejects(f.run('prepare'),/already-used/);
  assert.equal((await f.run('cleanup')).phase,'clean');
  assert.equal((await f.run('cleanup')).filesRemaining,0);
  assert.equal(f.cloud.objects.size,0);
  assert.equal(f.cloud.document,null);
  assert.deepEqual(f.writes,['policy','object-create','write','object-create','write','delete','object-delete','object-delete']);
  await assert.rejects(f.run('prepare'),/already-used/);
  await assert.rejects(f.run('plan'),/slot-occupied/);
});

test('wrong commands, missing consent, project, commit and incomplete CI cannot open a transport',async t=>{
  const f=fixture(t);
  for(const args of [['prepare',...source,'--plan='+digest('x')],['cleanup',...source,'--apply'],
    ['check',project,'--apply'],['plan',...source,'--project=other'],['start',...source],
    ['enforce',...source,'--plan='+digest('x'),'--recover','--apply'],['plan',project,'--source-commit=abc','--ci-run=123']]){
    await assert.rejects(runDrill(args,f.handles),/native-drill-/);
  }
  const workflow=readFileSync(new URL('../.github/workflows/flutter.yml',import.meta.url),'utf8');
  function exec(_,args) {
    if(args[0]==='rev-parse') return sha;
    if(args[0]==='status') return '';
    if(args[0]==='show') return workflow;
    return '{}';
  }
  f.handles.verify=input=>verifyDrillSource({...input,exec});
  await assert.rejects(f.run('plan'),/complete-exact-ci/);
  assert.equal(f.mode,undefined);
});

test('generation, operator, pilot, approval and propagation checks precede any synthetic writes',async t=>{
  const f=fixture(t);
  await f.planRun();
  assert.equal((await f.run('plan')).plan,f.plan);
  const old=f.plan;
  f.plan=digest('other');
  await assert.rejects(f.run('enforce'),/receipt/);
  f.plan=old;
  f.operator=digest('other');
  await assert.rejects(f.run('enforce'),/binding/);
  f.operator=digest(owner);
  f.pilotBusy=true;
  await assert.rejects(f.run('enforce'),/unproven/);
  f.pilotBusy=false;
  f.bucket.metageneration='5';
  await assert.rejects(f.run('enforce'),/drift/);
  f.bucket.metageneration='3';
  await f.run('enforce');
  f.now+=599999;
  await assert.rejects(f.run('prepare'),/propagating/);
  f.now++;
  f.bucket.digest=digest('different');
  await assert.rejects(f.run('prepare'),/drift/);
  assert.deepEqual(f.writes,['policy']);
});

test('lost policy ACK reconciles using reads only and keeps original receipt',async t=>{
  const f=fixture(t);
  await f.planRun();
  f.timeout=true;
  await assert.rejects(f.run('enforce'),/interrupted/);
  await assert.rejects(f.run('enforce'),/drift/);
  f.bucket.metageneration='6';
  await assert.rejects(f.run('confirm'),/drift/);
  f.bucket.metageneration='4';
  await f.run('confirm');
  assert.equal(f.mode,'check');
  assert.deepEqual(f.writes,['policy']);
});

test('a late first receipt remains cleanable after an inconclusive cleanup',async t=>{
  const f=fixture(t);
  await f.protect();
  f.fail='write';
  await assert.rejects(f.run('prepare'),/unconfirmed/);
  delete f.fail;
  await assert.rejects(f.run('prepare'),/already-used/);
  assert.equal(f.cloud.objects.size,1);
  await assert.rejects(f.run('cleanup'),/late-write-unresolved/);
  assert.equal(f.cloud.objects.size,0);
  await f.deferred();
  assert.equal((await f.run('cleanup')).filesRemaining,0);
  assert.equal(f.cloud.document,null);
  assert.equal(f.writes.filter(k=>k==='object-create').length,1);
});

test('a late upload may only be removed after rediscovering its exact payload',async t=>{
  const f=fixture(t);
  await f.protect();
  f.fail='object-create';
  await assert.rejects(f.run('prepare'),/create-unconfirmed/);
  delete f.fail;
  await assert.rejects(f.run('cleanup'),/late-write-unresolved/);
  await f.deferred();
  assert.equal(f.cloud.objects.size,1);
  await f.run('cleanup');
  assert.equal(f.cloud.objects.size,0);
  assert.equal(f.cloud.writes,0);
});

test('a replaced receipt blocks cleanup and a partial delete resumes without republishing',async t=>{
  const f=fixture(t);
  await f.protect();
  await f.run('prepare');
  f.cloud.document.updateTime=new Date(5000).toISOString();
  await assert.rejects(f.run('phone'),/stale/);
  await assert.rejects(f.run('cleanup'),/foreign-receipt/);
  assert.equal(f.cloud.objects.size,2);
  f.cloud.document=f.last;
  f.fail='object-delete';
  await assert.rejects(f.run('cleanup'),/delete-unconfirmed/);
  assert.equal(f.cloud.document,null);
  delete f.fail;
  await f.run('cleanup');
  assert.equal(f.cloud.objects.size,0);
  assert.equal(f.cloud.writes,2);
});
