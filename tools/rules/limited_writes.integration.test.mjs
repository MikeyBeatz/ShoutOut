import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {before,after,beforeEach,test} from 'node:test';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {collection,doc,setDoc,getDoc,getDocs,getDocFromServer,deleteDoc,limit,query,where,writeBatch,runTransaction,serverTimestamp,Timestamp,updateDoc} from 'firebase/firestore';
import {branchPremiumRulesCandidate} from './business_branch_premium_candidate.mjs';
import {nicknameRulesCandidate} from './nickname_candidate.mjs';

assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
let env;
before(async () => {
  const config = JSON.parse(readFileSync(new URL('../../config/dev.json', import.meta.url)));
  const template = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  const rules = nicknameRulesCandidate(branchPremiumRulesCandidate(config, template), true);
  env = await initializeTestEnvironment({
    projectId: 'shoutout-rules-test', firestore: { host: '127.0.0.1', port: 8080, rules },
  });
});
after(async()=>{if(env){await env.clearFirestore();await env.cleanup();}});
const db=(uid='writer',verified=true)=>env.authenticatedContext(uid,{email:`${uid}@example.test`,email_verified:verified}).firestore();
const seed=rows=>env.withSecurityRulesDisabled(async c=>{for(const [path,data]of rows)await setDoc(doc(c.firestore(),path),data);});
const get=async path=>{let value;await env.withSecurityRulesDisabled(async c=>{value=(await getDoc(doc(c.firestore(),path))).data();});return value;};
const oldRate=(count=1,{last=120000,start=180000}={})=>({lastAt:Timestamp.fromMillis(Date.now()-last),windowStartedAt:Timestamp.fromMillis(Date.now()-start),lastEventId:'earlier',count});
const report=(target='target',uid='writer')=>({reporterId:uid,targetUserId:target,reason:'Synthetic report',status:'open',createdAt:serverTimestamp()});
const log=(uid='writer')=>({userId:uid,action:'publish_shout',code:'resource-exhausted',message:'',createdAt:serverTimestamp(),expiresAt:Timestamp.fromMillis(Date.now()+60*86400000)});
beforeEach(async()=>{await env.clearFirestore();await seed([
  ['users/writer',{nickname:'Writer'}],['publicProfiles/writer',{nickname:'Writer'}],['users/writer/legal/acceptance_2026_11_27',{}],
  ['users/target',{nickname:'Target'}],['publicProfiles/target',{nickname:'Target'}],['publicProfiles/other-target',{nickname:'Other'}],
  ['feedIndexControl/current',{schemaVersion:2,mode:'active',revision:1,readGenerationId:'feed-v3',cardReadGenerationId:'feed-v3',cardWriteGenerationIds:['feed-v3'],writeGenerationIds:['feed-v3']}],
]);});
async function writeReport({target='target',store=db(),uid='writer',reserve=true,event=null,payload=null}={}){
  const id=`${uid}_${target}`;
  return runTransaction(store,async tx=>{
    const ref=doc(store,`rateLimits/${uid}/actions/report`), prior=await tx.get(ref);
    if(reserve)tx.set(ref,{lastAt:serverTimestamp(),lastEventId:event??`account_${id}`,windowStartedAt:prior.exists()?prior.data().windowStartedAt:serverTimestamp(),count:(prior.data()?.count??0)+1});
    tx.set(doc(store,`accountReports/${id}`),payload??report(target,uid));
  });
}
// Keep the writer and both readers in sync with the deployed schema candidate.
// No source from the client or Rules is evaluated as JavaScript.
test('diagnostic codes and actions match the app and the audited reader', () => {
  const values = (source, pattern) => {
    const block = source.match(pattern)?.[1];
    assert.ok(block, 'missing diagnostic allowlist');
    return [...block.matchAll(/'([^']+)'/g)].map(match => match[1]).sort();
  };
  const app = readFileSync(new URL('../../lib/technical_log_policy.dart', import.meta.url), 'utf8');
  const server = readFileSync(new URL('../../functions/technical_logs.js', import.meta.url), 'utf8');
  const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8')
    .split('function validTechnicalLog(data)')[1].split('allow create:')[0];
  const codes = [...values(server, /const codes = new Set\(\[([^\]]+)\]/), 'unknown'].sort();
  const actions = ['publish_shout', 'unknown'];
  assert.deepEqual(values(app, /technicalLogCodes\s*=\s*(?:<String>)?\{([^}]+)\}/), codes);
  assert.deepEqual(values(app, /technicalLogActions\s*=\s*(?:<String>)?\{([^}]+)\}/), actions);
  assert.deepEqual(values(rules, /data\.code in \[([^\]]+)\]/), codes);
  assert.deepEqual(values(rules, /data\.action in \[([^\]]+)\]/), actions);
});

const logOne = 'XyZ12AbCdEfGhIjKlM01';
const logTwo = 'XyZ12AbCdEfGhIjKlM02';

test('free text in a diagnostic is rejected without spending a quota slot', async () => {
  for (const patch of [
    {message: 'synthetic@example.test'},
    {code: 'alias-not-on-list'},
    {action: 'unlisted_action'},
    {code: ['internal']},
    {message: null},
    {debug: 'private-marker'},
    {createdAt: Timestamp.fromMillis(0)},
  ]) {
    await assertFails(writeLog({payload: {...log(), ...patch}}));
    assert.equal(await get('rateLimits/writer/actions/clientError'), undefined);
    assert.equal(await get('clientErrorLogs/' + logOne), undefined);
  }
  const {message, ...missing} = log();
  await assertFails(writeLog({payload: missing}));
  await assertFails(writeLog({id: 'synthetic@example.test'}));
  await assertFails(writeLog({id: 'x'.repeat(21)}));
  assert.equal(await get('rateLimits/writer/actions/clientError'), undefined);
  await assertSucceeds(writeLog({payload: {...log(), action: 'unknown', code: 'unknown'}}));
  const stored = await get('clientErrorLogs/' + logOne);
  assert.deepEqual([stored.action, stored.code, stored.message], ['unknown', 'unknown', '']);
  assert.equal((await get('rateLimits/writer/actions/clientError')).count, 1);
});

async function writeLog({id=logOne,store=db(),uid='writer',reserve=true,event=null,payload=null,reset=false}={}){
  return runTransaction(store,async tx=>{
    const ref=doc(store,`rateLimits/${uid}/actions/clientError`),prior=await tx.get(ref);
    if(reserve)tx.set(ref,{lastAt:serverTimestamp(),lastEventId:event??id,windowStartedAt:!prior.exists()||reset?serverTimestamp():prior.data().windowStartedAt,count:reset?1:(prior.data()?.count??0)+1});
    tx.set(doc(store,`clientErrorLogs/${id}`),payload??log(uid));
  });
}

test('valid existing account and matching report reservation commit atomically',async()=>{
  await assertSucceeds(writeReport());assert.equal((await get('rateLimits/writer/actions/report')).count,1);
  assert.equal((await get('accountReports/writer_target')).targetUserId,'target');
});
for(const state of ['missing','deleted','pending','self','spoof','wrong-event','no-rate'])test(`account report rejects ${state} without spending quota`,async()=>{
  if(state==='deleted')await seed([['publicProfiles/target',{accountStatus:'deleted'}]]);
  if(state==='pending')await seed([['accountDeletionRequests/target',{status:'pending'}]]);
  await assertFails(writeReport({target:state==='missing'?'missing':state==='self'?'writer':'target',
    reserve:state!=='no-rate',event:state==='wrong-event'?'fake':null,payload:state==='spoof'?report('target','other'):null}));
  assert.equal(await get('rateLimits/writer/actions/report'),undefined);
});
for(const action of ['report','log'])for(const state of ['anonymous','unverified','banned','pending'])test(`${action} rejects ${state} actor`,async()=>{
  if(state==='banned')await seed([['bans/writer',{expiresAt:null}]]);
  if(state==='pending')await seed([['accountDeletionRequests/writer',{status:'pending'}]]);
  const store=state==='anonymous'?env.unauthenticatedContext().firestore():db('writer',state!=='unverified');
  await assertFails(action==='report'?writeReport({store}):writeLog({store}));
});
test('report shares 20/day and minute cooldown with content and bug reports',async()=>{
  for(const old of [oldRate(20),oldRate(1,{last:30000})]){
    await seed([['rateLimits/writer/actions/report',old]]);await assertFails(writeReport());
    assert.equal((await get('rateLimits/writer/actions/report')).count,old.count);
    assert.equal(await get('accountReports/writer_target'),undefined);
  }
});
test('20th report is allowed after cooldown; request 21 is denied',async()=>{
  await seed([['rateLimits/writer/actions/report',oldRate(19)]]);await assertSucceeds(writeReport());
  await assertFails(writeReport({target:'other-target'}));assert.equal((await get('rateLimits/writer/actions/report')).count,20);
});
test('two competing report transactions cannot both consume a slot in the same minute',async()=>{
  const results=await Promise.allSettled([writeReport(),writeReport({target:'other-target'})]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal((await get('rateLimits/writer/actions/report')).count,1);
});
test('lost report acknowledgement retried after cooldown cannot overwrite or consume another slot',async()=>{
  await writeReport();await seed([['rateLimits/writer/actions/report',oldRate(1)]]);
  await assertFails(writeReport({payload:{...report(),reason:'Changed retry'}}));
  assert.equal((await get('accountReports/writer_target')).reason,'Synthetic report');assert.equal((await get('rateLimits/writer/actions/report')).count,1);
});
test('log requires its own reservation and exact event, not a report reservation',async()=>{
  await assertFails(writeLog({reserve:false}));await assertFails(writeLog({event:'different-log'}));
  const store=db(),batch=writeBatch(store);batch.set(doc(store,'rateLimits/writer/actions/report'),{...oldRate(),lastAt:serverTimestamp(),windowStartedAt:serverTimestamp(),count:1,lastEventId:logOne});
  batch.set(doc(store,'clientErrorLogs/' + logOne),log());await assertFails(batch.commit());
});
test('last log slot succeeds, 121st is denied and report quota is independent',async()=>{
  await seed([['rateLimits/writer/actions/clientError',oldRate(119)],['rateLimits/writer/actions/report',oldRate(20)]]);
  await assertSucceeds(writeLog());await assertFails(writeLog({id:logTwo}));
  assert.equal((await get('rateLimits/writer/actions/clientError')).count,120);assert.equal((await get('rateLimits/writer/actions/report')).count,20);
});
test('log cooldown denies a second transaction and rollback removes its document',async()=>{
  await writeLog();await assertFails(writeLog({id:logTwo}));assert.equal(await get('clientErrorLogs/' + logTwo),undefined);
  assert.equal((await get('rateLimits/writer/actions/clientError')).count,1);
});
test('log hour resets on server time, not an arbitrary early client reset',async()=>{
  await seed([['rateLimits/writer/actions/clientError',oldRate(120)]]);await assertFails(writeLog({reset:true}));
  await seed([['rateLimits/writer/actions/clientError',oldRate(120,{start:3601000})]]);await assertSucceeds(writeLog({reset:true}));
  assert.equal((await get('rateLimits/writer/actions/clientError')).count,1);
});
for(const patch of [{userId:'other'},{message:'x'.repeat(501)},{expiresAt:Timestamp.fromMillis(Date.now()+62*86400000)},{action:''}])test(`malformed log ${Object.keys(patch)} rolls back its quota`,async()=>{
  await assertFails(writeLog({payload:{...log(),...patch}}));assert.equal(await get('rateLimits/writer/actions/clientError'),undefined);
});
test('no clientError quota reset, removal, or foreign write; other self settings remain usable',async()=>{
  await writeLog();await assertFails(setDoc(doc(db(),'rateLimits/foreign/actions/clientError'),oldRate()));
  await assertFails(updateDoc(doc(db(),'rateLimits/writer/actions/clientError'),{count:0}));
  await assertSucceeds(updateDoc(doc(db(),'users/writer'),{language:'en'}));
});

// Active DEV rules, including the current legal acceptance and managed feed.
const auditPath = 'technicalLogAccessAudits';
const daysFromNow = days => Timestamp.fromMillis(Date.now() + days * 86400000);
const auditData = (role = 'administrator') => ({
  userId: 'writer', role, action: 'view_client_error_logs',
  createdAt: daysFromNow(-1), expiresAt: daysFromNow(59),
});
// Keep the test query inside the allowed window even with client/server clock skew.
const auditWindow = () => [
  where('createdAt', '>', daysFromNow(-59)),
  where('createdAt', '<=', daysFromNow(-0.5)),
  where('expiresAt', '>', daysFromNow(1)),
];
const auditPage = store => query(collection(store, auditPath), ...auditWindow(), limit(100));

test('no client role can read errors directly or write a technical access audit', async () => {
  await assertSucceeds(writeLog());
  await seed([[`${auditPath}/access`, auditData()]]);
  for (const [level, role] of [[0, 'anonymous'], [1, 'user'], [2, 'business'], [3, 'moderator'],
    [4, 'seniorModerator'], [5, 'administrator'], [6, 'owner'], [7, 'owner']]) {
    if (level) await seed([['accountRoles/writer', { level, role }]]);
    const store = level ? db() : env.unauthenticatedContext().firestore();
    const error = doc(store, 'clientErrorLogs/' + logOne);
    await assertFails(getDocFromServer(error));
    await assertFails(getDocs(query(collection(store, 'clientErrorLogs'),
      where('createdAt', '>=', daysFromNow(-1)), limit(25))));
    await assertFails(updateDoc(error, { message: 'Changed' }));
    await assertFails(deleteDoc(error));
    const audit = doc(store, auditPath, 'access');
    await assertFails(setDoc(doc(store, auditPath, 'new'), {
      ...auditData(role), createdAt: serverTimestamp(), expiresAt: daysFromNow(60),
    }));
    await assertFails(updateDoc(audit, { role: 'owner' }));
    await assertFails(deleteDoc(audit));
    if (level === 5 || level === 6) {
      await assertSucceeds(getDocFromServer(audit));
      assert.equal((await assertSucceeds(getDocs(auditPage(store)))).size, 1);
    } else {
      await assertFails(getDocFromServer(audit));
      await assertFails(getDocs(auditPage(store)));
    }
  }
});

test('technical audit reads check both timestamps and bound every list', async () => {
  const store = db(), audits = collection(store, auditPath);
  const invalid = {
    stale: { createdAt: daysFromNow(-61) },
    future: { createdAt: daysFromNow(1) },
    invalidDate: { createdAt: 'yesterday' },
    expired: { expiresAt: daysFromNow(-0.5) },
    malformed: { expiresAt: 'tomorrow' },
    noExpiry: { expiresAt: null },
  };
  await seed([
    ['accountRoles/writer', { level: 5, role: 'administrator' }],
    [`${auditPath}/current`, auditData()],
    ...Object.entries(invalid).map(([id, patch]) => [`${auditPath}/${id}`, { ...auditData(), ...patch }]),
  ]);
  for (const id of Object.keys(invalid)) await assertFails(getDocFromServer(doc(audits, id)));
  await assertFails(getDocs(query(audits, limit(100))));
  const [after, before, live] = auditWindow();
  for (const filters of [[after, before], [before, live], [after, live]]) {
    await assertFails(getDocs(query(audits, ...filters, limit(100))));
  }
  await assertFails(getDocs(query(audits, after, before, live)));
  await assertFails(getDocs(query(audits, after, before, live, limit(101))));
  const page = await assertSucceeds(getDocs(auditPage(store)));
  assert.deepEqual(page.docs.map(row => row.id), ['current']);
});

test('technical audit access ends on role loss, ban, deletion or missing eligibility', async () => {
  const admin = { level: 5, role: 'administrator' };
  const store = db();
  await seed([['accountRoles/writer', admin], [`${auditPath}/access`, auditData()]]);
  await assertSucceeds(getDocFromServer(doc(store, auditPath, 'access')));
  await assertFails(getDocFromServer(doc(db('writer', false), auditPath, 'access')));
  for (const [path, data, restore] of [
    ['accountRoles/writer', { level: 4, role: 'seniorModerator' }, admin],
    ['accountRoles/writer', { level: 5, role: 'user' }, admin],
    ['accountRoles/writer', { level: 6, role: 'administrator' }, admin],
    ['accountRoles/writer', { ...admin, accountStatus: 'deleted' }, admin],
    ['publicProfiles/writer', { accountStatus: 'deleted' }, { nickname: 'Writer' }],
    ['bans/writer', { expiresAt: null }, null],
    ['accountDeletionRequests/writer', { status: 'pending' }, null],
    ['users/writer/legal/acceptance_2026_11_27', null, {}],
    ['users/writer', { accountStatus: 'deleted' }, { nickname: 'Writer' }],
    ['users/writer', null, { nickname: 'Writer' }],
  ]) {
    const replace = value => value === null
      ? env.withSecurityRulesDisabled(c => deleteDoc(doc(c.firestore(), path)))
      : seed([[path, value]]);
    await replace(data);
    await assertFails(getDocFromServer(doc(store, auditPath, 'access')));
    await assertFails(getDocs(auditPage(store)));
    await replace(restore);
    await assertSucceeds(getDocFromServer(doc(store, auditPath, 'access')));
  }
});

const controlPath = 'feedIndexControl/current';
const ratePath = action => 'rateLimits/writer/actions/' + action;
const reservation = (id, prior) => ({
  lastAt: serverTimestamp(), lastEventId: id,
  windowStartedAt: prior?.windowStartedAt ?? serverTimestamp(),
  count: (prior?.count ?? 0) + 1,
});
const contentEvents = [
  ['shout', 'publication'], ['comment', 'comment-one'], ['privateReply', 'reply-one'],
  ['interaction', 'save_parent'], ['interaction', 'shoutReaction_parent'],
  ['interaction', 'commentReaction_parent_one'], ['delete', 'comment-one'],
];

for (const mode of ['building', 'active', 'paused']) {
  test('managed cards keep content quotas server-owned in ' + mode, async () => {
    await seed([[controlPath, { ...(await get(controlPath)), mode }]]);
    const client = db();
    for (const [action, id] of contentEvents) {
      const path = ratePath(action), ref = doc(client, path);
      await assertFails(setDoc(ref, reservation(id)));
      const prior = oldRate(2, { last: 150000 });
      await seed([[path, prior]]);
      await assertFails(updateDoc(ref, reservation(id, prior)));
      await assertFails(deleteDoc(ref));
      const current = (await assertSucceeds(getDocFromServer(ref))).data();
      assert.equal(current.count, prior.count);
      assert.equal(current.lastEventId, prior.lastEventId);
      assert.ok(current.lastAt.isEqual(prior.lastAt));
      // Reactions and saves share a path. Test each event from an empty ledger.
      if (action === 'interaction') {
        await env.withSecurityRulesDisabled(c => deleteDoc(doc(c.firestore(), path)));
      }
    }
    await assertFails(getDocFromServer(doc(db('target'), ratePath('comment'))));
  });
}

test('pre-card feed retains comment, deletion and save reservations only', async () => {
  const client = db();
  await seed([[controlPath, {schemaVersion: 1, mode: 'active', readGenerationId: 'v1'}]]);
  for (const [action, id] of [['shout','post'], ['privateReply','reply'], ['interaction','shoutReaction_post']]) {
    await assertFails(setDoc(doc(client, ratePath(action)), reservation(id)));
  }
  for (const [action, id] of [['comment','one'], ['delete','two'], ['interaction','save_post']]) {
    await assertSucceeds(setDoc(doc(client, ratePath(action)), reservation(id)));
  }
  await env.withSecurityRulesDisabled(c => deleteDoc(doc(c.firestore(), controlPath)));
  await assertSucceeds(setDoc(doc(client, ratePath('shout')), reservation('post')));
});

for (const [action, id, path, owner] of [
  ['report', 'account_writer_target', 'accountReports/writer_target', 'reporterId'],
  ['report', 'bug_case_1', 'bugReports/case_1', 'userId'],
  ['clientError', logOne, 'clientErrorLogs/' + logOne, 'userId'],
]) {
  test('reservation requires the corresponding new document for ' + id, async () => {
    const ref = doc(db(), ratePath(action)), prior = oldRate(2);
    await assertFails(setDoc(ref, reservation(id)));
    await seed([[ratePath(action), prior]]);
    await assertFails(updateDoc(ref, reservation(id, prior)));
    await seed([[path, { [owner]: 'writer', createdAt: prior.lastAt }]]);
    await assertFails(updateDoc(ref, reservation(id, prior)));
    assert.equal((await get(ratePath(action))).count, 2);
  });
}

async function writeBug({id = 'case_1', event = 'bug_' + id, uid = 'writer', prior} = {}) {
  const client = db(), batch = writeBatch(client);
  batch.set(doc(client, ratePath('report')), reservation(event, prior));
  batch.set(doc(client, 'bugReports/' + id), {
    userId: uid, description: 'Synthetic issue', createdAt: serverTimestamp(), status: 'open',
    expiresAt: Timestamp.fromMillis(Date.now() + 60 * 86400000),
    screenshotPath: null, screenshotContentType: null, screenshotSize: null,
  });
  return batch.commit();
}

test('a bug consumes one shared report slot and replay cannot charge another', async () => {
  await assertSucceeds(writeBug());
  await assertFails(writeReport());
  const prior = oldRate(1);
  await seed([[ratePath('report'), prior]]);
  await assertFails(writeBug({prior}));
  assert.equal((await get(ratePath('report'))).count, 1);
  await assertSucceeds(writeBug({id:'another_case', prior}));
  assert.equal((await get(ratePath('report'))).count, 2);
});

test('wrong report category, document or owner rolls back the complete batch', async () => {
  for (const event of ['account_writer_target', 'bug_other', 'bug_', 'bug_a/b', 'other']) {
    await assertFails(writeBug({event}));
  }
  await assertFails(writeBug({uid:'target'}));
  assert.equal(await get('bugReports/case_1'), undefined);
  assert.equal(await get(ratePath('report')), undefined);
});

test('competing bug and account reports share one quota while diagnostics stay independent', async () => {
  const results = await Promise.allSettled([writeBug(), writeReport()]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  const [bug, account] = await Promise.all([get('bugReports/case_1'), get('accountReports/writer_target')]);
  assert.equal([bug, account].filter(Boolean).length, 1);
  assert.equal((await get(ratePath('report'))).lastEventId, bug ? 'bug_case_1' : 'account_writer_target');
  await assertSucceeds(writeLog());
});

test('paired writes still fit the Rules read budget for an expired ban and a new window', async () => {
  await seed([
    ['bans/writer', {expiresAt: Timestamp.fromMillis(Date.now() - 60000)}],
    [ratePath('report'), oldRate(20, {start: 86460000})],
    [ratePath('clientError'), oldRate(120, {start: 3660000})],
  ]);
  const client = db(), batch = writeBatch(client);
  batch.set(doc(client, ratePath('report')), reservation('account_writer_target'));
  batch.set(doc(client, 'accountReports/writer_target'), report());
  await assertSucceeds(batch.commit());
  await assertSucceeds(writeLog({reset:true}));
  assert.equal((await get(ratePath('report'))).count, 1);
  assert.equal((await get(ratePath('clientError'))).count, 1);
});
