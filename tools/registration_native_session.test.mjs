import assert from 'node:assert/strict';
import test from 'node:test';
import childProcess, {execFileSync} from 'node:child_process';
import {createRequire, syncBuiltinESMExports} from 'node:module';
import {target} from './registration_protection_state.mjs';
import {openNativeSession} from './registration_protection_cloud.mjs';
import {cloudShellOperator} from './registration_native_session.mjs';
import {recoveryCommand} from './registration_native_recovery_cli.mjs';
import {rehearseHandover} from './registration_native_rehearsal.mjs';

const user = 'fixture@example.invalid';
const scope = 'https://www.googleapis.com/auth/cloud-platform';
const project = '--project='+target.project;
const proof = ['--apply','--exclusive','--original-stopped','--run-id='+'b'.repeat(32),'--checksum='+'c'.repeat(64)];

test('the real CLI factory forwards both final checks, with no credential or network fallback', async t => {
  const cli = createRequire(new URL('./package.json', import.meta.url));
  const sdk = createRequire(new URL('../functions/package.json', import.meta.url));
  const login = {getGlobalDefaultAccount:()=>({user:{email:user},tokens:{refresh_token:'mock-refresh'}}),
    setActiveAccount:()=>{},getAccessToken:async()=>({access_token:'mock-access'})};
  class Fixture {async getTokenInfo(){return {email:user,email_verified:true,scopes:[scope]};}}
  // Exercise the real session entry point without opening SDKs or global credentials.
  for (const [source,id,stub] of [[cli,'firebase-tools/lib/auth.js',login],
    [sdk,'google-auth-library',{OAuth2Client:Fixture}]]) {
    const path = source.resolve(id), prior = source.cache[path];
    t.after(()=>{ if (prior) source.cache[path] = prior; else delete source.cache[path]; });
    source.cache[path] = {id:path,filename:path,loaded:true,exports:stub};
    assert.equal(source(id),stub);
  }
  const events=[];
  t.mock.method(globalThis,'fetch',async (url,{method,headers,body})=>{
    assert.equal(headers.Authorization,'Bearer mock-access');
    assert.equal(new Headers(headers).has('x-goog-user-project'),false);
    const resource='projects/'+target.number+'/services/firestore.googleapis.com';
    let obj;
    if (method==='POST' && url.endsWith('getIamPolicy')) {
      obj={etag:'ok',bindings:[{role:'roles/owner',members:['user:'+user]}]};
    } else if (method==='GET' && url.endsWith(resource)) {
      obj={name:resource,enforcementMode:'UNENFORCED'};
    } else {
      events.push('dispatch');
      assert.equal(method,'PATCH');
      assert.equal(url,'https://firebaseappcheck.googleapis.com/v1/'+resource+'?updateMask=enforcementMode');
      assert.deepEqual(JSON.parse(body),{name:resource,enforcementMode:'OFF'});
      obj={};
    }
    return new Response(JSON.stringify(obj),{status:200,headers:{date:new Date().toUTCString()}});
  });
  for (const recovery of [undefined,{mode:'restore',runId:'a'.repeat(32),rehearsal:false,shell:false}]) {
    for (const deny of ['intent','version','authority','none']) {
      const check=name=>{events.push(name);return name!==deny;};
      events.length=0;
      const {modes}=await openNativeSession({recoveryOnly:true,recovery,
        confirmIntent:async()=>check('intent'),confirmVersion:async()=>check('version'),
        authorizeChange:()=>check('authority')});
      await assert.rejects(modes.change('firestore','UNENFORCED'),/not-sent/);
      if (deny==='none') await modes.change('firestore','OFF');
      else await assert.rejects(modes.change('firestore','OFF'),/not-sent/);
      const full = ['intent','version','authority','dispatch'];
      assert.deepEqual(events,full.slice(0,deny==='none'?4:full.indexOf(deny)+1));
    }
  }
  await assert.rejects(openNativeSession({authorizeChange:()=>true,confirmVersion:()=>true}),/authorization/);
  await assert.rejects(openNativeSession({authorizeChange:()=>true,recoveryOnly:false,recovery:{shell:true}}),/authorization/);
});

function shellFixture() {
  const f={account:user,number:target.number,now:100,token:'mock-access',calls:0,
    info:{email:user,email_verified:'true',scope,expires_in:400}};
  f.args={
    clock:()=>f.now,
    exec(cmd,args,options) {
      assert.equal(cmd,'gcloud');
      assert.deepEqual(options.stdio,['ignore','pipe','ignore']);
      if (args[1]==='list') return f.account;
      assert.ok(args.includes('--account='+user));
      if (args[1]==='describe') {assert.equal(args[2],target.project);return f.number;}
      assert.deepEqual(args,['auth','print-access-token','--account='+user]);
      return f.token;
    },
    async request(url,options) {
      assert.equal(url,'https://oauth2.googleapis.com/tokeninfo');
      assert.equal(options.method,'POST');
      assert.equal(options.redirect,'error');
      assert.equal(options.headers.authorization,'Bearer '+f.token);
      f.calls++;
      return Response.json(f.info);
    },
  };
  return f;
}

test('Cloud Shell pins project, identity, scope and refresh even in a fresh session',async()=>{
  const f=shellFixture();
  const {email,bearer}=await cloudShellOperator(f.args);
  assert.equal(email,user);
  assert.equal(await bearer(),f.token);
  assert.equal(f.calls,1);
  f.now+=300001;
  f.info.email='other@example.invalid';
  await assert.rejects(bearer(),/unproven/);
  assert.equal(f.calls,2);
  for (const change of [f=>{f.number='123';},f=>{f.account='';},f=>{f.token='a b';},
    f=>{f.info.email_verified=false;},f=>{f.info.scope='';},f=>{f.info.expires_in=11;},
    f=>{f.account+='\nother@example.invalid';},f=>{f.args.request=async()=>new Response('x',{status:401});}]) {
    const invalid=shellFixture();
    change(invalid);
    await assert.rejects(cloudShellOperator(invalid.args),/unproven/);
  }
});

function mockShell(t) {
  const f=shellFixture();
  const exec=t.mock.method(childProcess,'execFileSync',f.args.exec);
  t.after(()=>{exec.mock.restore();syncBuiltinESMExports();});
  syncBuiltinESMExports();
  assert.equal(execFileSync,exec);
  return f;
}

test('Cloud Shell assigns DEV quota to settings reads and never retries a refused mode',async t=>{
  const f=mockShell(t);
  const config='projects/'+target.number+'/config';
  const service=id=>'projects/'+target.number+'/services/'+id+'.googleapis.com';
  const resources=new Map([
    ['https://identitytoolkit.googleapis.com/admin/v2/projects/'+target.project+'/config',
      {name:config,subtype:'IDENTITY_PLATFORM',recaptchaConfig:{recaptchaKeys:[]}}],
    ...['identitytoolkit','firestore'].map(id=>['https://firebaseappcheck.googleapis.com/v1/'+service(id),{name:service(id)}]),
  ]);
  const calls=[];
  let deny=false;
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    const {method,headers}=options;
    const quota=new Headers(headers).get('x-goog-user-project');
    if(url==='https://oauth2.googleapis.com/tokeninfo'){
      assert.equal(quota,null);
      return f.args.request(url,options);
    }
    assert.equal(headers.Authorization,'Bearer '+f.token);
    const reply=(obj,status=200)=>Response.json(obj,{status,headers:{date:new Date().toUTCString()}});
    if(method==='POST' && url.endsWith(':getIamPolicy')){
      calls.push(['owner',quota]);
      return reply({etag:'ok',bindings:[{role:'roles/owner',members:['user:'+user]}]});
    }
    assert.equal(method,'GET');
    const pin='projects/'+target.project+'/databases/(default)/documents/registrationNativeRecovery/pilotV1';
    if(url==='https://firestore.googleapis.com/v1/'+pin){
      assert.equal(quota,null);
      return reply({error:{code:404,status:'NOT_FOUND',message:pin}},404);
    }
    const resource=resources.get(url);
    assert.ok(resource);
    calls.push([resource.name,quota]);
    if(deny || quota!==target.project)return reply({error:{code:403,status:'PERMISSION_DENIED',
      details:[{reason:'SERVICE_DISABLED',metadata:{consumer:'projects/other'}}]}},403);
    return reply(resource);
  });
  const {modes}=await openNativeSession({authorizeChange:()=>false,
    recovery:{mode:'inspect',rehearsal:true,shell:true}});
  const states=await Promise.all(['email','auth','firestore'].map(k=>modes.read(k).catch(e=>e.message)));
  assert.deepEqual(states,['OFF','OFF','OFF']);
  const expected=['owner',config,service('identitytoolkit'),service('firestore')];
  assert.deepEqual(calls,expected.map(name=>[name,target.project]));
  deny=true;
  await assert.rejects(modes.read('auth'),e=>e.message==='native-mode-unproven');
  assert.deepEqual(calls.slice(expected.length),[[service('identitytoolkit'),target.project]]);
});

test('Cloud Shell recovery sends only approved OFF patches with DEV quota and never retries a 403',async t=>{
  const f=mockShell(t);
  const service=id=>'projects/'+target.number+'/services/'+id+'.googleapis.com';
  const app=name=>'https://firebaseappcheck.googleapis.com/v1/'+name;
  const email='https://identitytoolkit.googleapis.com/admin/v2/projects/'+target.project+'/config';
  const auth=service('identitytoolkit'), firestore=service('firestore');
  const resources=new Map([
    [email,{name:'projects/'+target.number+'/config',subtype:'IDENTITY_PLATFORM',
      recaptchaConfig:{recaptchaKeys:[],emailPasswordEnforcementState:'AUDIT'}}],
    [app(auth),{name:auth,enforcementMode:'UNENFORCED'}],
    [app(firestore),{name:firestore,enforcementMode:'UNENFORCED'}],
  ]);
  const patches=[], events=[];
  let deny;
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    const {method,headers,body,redirect}=options;
    const quota=new Headers(headers).get('x-goog-user-project');
    if(url==='https://oauth2.googleapis.com/tokeninfo'){
      assert.equal(quota,null);
      return f.args.request(url,options);
    }
    const reply=(obj,status=200)=>Response.json(obj,{status,headers:{date:new Date().toUTCString()}});
    if(method==='PATCH'){
      events.push('dispatch');
      patches.push({url,quota,body:JSON.parse(body),credential:headers.Authorization,redirect});
      if(deny==='quota'||quota!==target.project)return reply({error:{code:403,status:'PERMISSION_DENIED'}},403);
      return reply({});
    }
    assert.equal(quota,target.project);
    if(method==='POST' && url.endsWith(':getIamPolicy')){
      return reply({etag:'ok',bindings:[{role:'roles/owner',members:['user:'+user]}]});
    }
    assert.equal(method,'GET');
    assert.ok(resources.has(url));
    return reply(resources.get(url));
  });
  const {modes}=await openNativeSession({
    recovery:{mode:'restore',runId:'a'.repeat(32),rehearsal:false,shell:true},
    confirmIntent:async()=>deny!=='intent',
    confirmVersion:async()=>deny!=='version',
    authorizeChange:()=>{
      if(deny==='authority')return false;
      events.push('authorized');
      queueMicrotask(()=>events.push('next-turn'));
      return true;
    },
  });
  for(const missing of ['intent','version','authority']){
    deny=missing;
    await assert.rejects(modes.change('firestore','OFF'),/native-change-not-sent/);
  }
  deny=null;
  resources.get(app(auth)).enforcementMode='OFF';
  await assert.rejects(modes.change('auth','UNENFORCED'),/native-change-not-sent/);
  resources.get(app(auth)).enforcementMode='UNENFORCED';
  assert.deepEqual(patches,[]);
  const fields=['firestore','auth','email'];
  for(const field of fields)await modes.change(field,'OFF');
  deny='quota';
  for(const field of fields){
    await assert.rejects(modes.change(field,'OFF'),e=>e.message==='native-write-unconfirmed');
  }
  const patch=(url,body)=>({url,body,quota:target.project,credential:'Bearer '+f.token,redirect:'error'});
  const appPatch=name=>patch(app(name)+'?updateMask=enforcementMode',{name,enforcementMode:'OFF'});
  const expected=[appPatch(firestore),appPatch(auth),
    patch(email+'?updateMask=recaptchaConfig.emailPasswordEnforcementState',
      {recaptchaConfig:{emailPasswordEnforcementState:'OFF'}})];
  assert.deepEqual(patches,[...expected,...expected]);
  assert.deepEqual(events,patches.flatMap(()=>['authorized','dispatch','next-turn']));
  assert.equal(f.calls,1);
});

test('portable entry refuses activation, extra fields, wrong project and incomplete acknowledgements before login',async()=>{
  const openCloud=()=>assert.fail('unexpected login');
  for(const action of ['restore','cleanup']) {
    const args=[action,project,...proof];
    for(const field of args) {
      await assert.rejects(recoveryCommand(args.filter(a=>a!==field),{openCloud}),/arguments/);
    }
    for(const extra of [project,'--apply','--allow','--run-id='+'e'.repeat(32),'--private-recovery','--backup-root=/tmp/test']) {
      await assert.rejects(recoveryCommand([...args,extra],{openCloud}),/arguments/);
    }
  }
  for(const args of [['inspect',project,'--apply'],['start',project,...proof],['inspect','--project=bad'],
    ['inspect',project,'--cloud-shell','--cloud-shell'], ['preflight',project], ['preflight',project,'--rehearsal','--apply'],
    ['preflight',project,'--pilot','--rehearsal'], ['preflight',project,'--pilot','--apply'],
    ['inspect',project,'--pilot'], ['restore',project,...proof,'--pilot'],
    ['preflight',project,'--rehearsal','--quota-project=other']]) {
    await assert.rejects(recoveryCommand(args,{openCloud}),/arguments/);
  }
  const args=[project,'--source-commit='+'a'.repeat(40),'--ci-run=500','--apply','--exclusive','--preflight='+'b'.repeat(64)];
  for(const field of args) {
    await assert.rejects(rehearseHandover(args.filter(a=>a!==field),{verify:openCloud,open:openCloud}),/arguments/);
  }
  await assert.rejects(rehearseHandover(args,{verify:()=>({}),open:openCloud}),/source-mismatch/);
});
