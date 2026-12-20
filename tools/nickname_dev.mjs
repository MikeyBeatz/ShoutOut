// The approved DEV population fits in one page per collection. Do not persist UID
// cursors. A lost response can reread the entire page without renewing receipts.
import {createHash} from 'node:crypto';
import {initialNicknameNamespaceTransition, nicknameNamespaceCheckpoint} from '../functions/nickname_namespace_epoch.js';
import {nicknameNormalizationVersion} from '../functions/nickname_normalization.js';
import {readRetainedEvidence} from '../functions/nickname_retained_fixture.js';
import {prepareNicknameNamespaceRow} from '../functions/nickname_namespace_rows.js';
import {validateNicknameNamespaceTransitionState} from '../functions/nickname_namespace_transition.js';

export const project = 'shoutout-dev-46c81';
const collections = Object.freeze(['users', 'publicProfiles', 'nicknames']);
export const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const reviewed = Object.freeze({
  users: '50d1c092b57d4cb13ae55f50e6a4bfb8814116129a20df12e6d3b3f40945f31b',
  publicProfiles: 'a348835f654095af68f4f29a069e5294db8ae18dc5a63d1af3669c5f6d4a9559',
  nicknames: '91431ee9a9706be0dfd0e59bcace8377362b8f72f8385f103a21e20bea04e25b',
  active: 9, held: 16,
  fixture: '610be7c5c82ca818c215be6e2d3b7f3e2cc6209b9893fe6967f30391bbd6ed8c',
  history: 'ae2efc03644047a2d04e53d2d0bc1d6242ce4943f93e7ddb697556adefbed9f8',
});
export function requireCheck(ok, key) {
  if (!ok) throw Error('nickname-dev-' + key);
}
export function membership(docs) {
  return digest(docs.map(s => [s.ref.path, s.createTime.seconds, s.createTime.nanoseconds,
    s.get('nickname') ?? null, s.get('nicknameLower') ?? null, s.get('uid') ?? null, s.get('accountStatus') ?? null]));
}

function marker(plan, now, revision, phase) {
  const transition = initialNicknameNamespaceTransition(plan.digest, revision);
  transition.phase = phase;
  const ready = phase === 'ready';
  if (ready) {
    for (const c of collections) {
      transition.counts[c] = plan.scope.active + plan.scope.held;
      transition.done[c] = true;
    }
    transition.kinds.current = 3 * plan.scope.active;
    transition.kinds.retained = 3 * plan.scope.held;
  }
  transition.checkpoint = nicknameNamespaceCheckpoint(transition);
  const control = {schemaVersion: 1, registrationCancellationVersion: 1, normalizationVersion: nicknameNormalizationVersion,
    mode: ready ? 'ready' : 'paused', coverageAudited: ready, namespaceRevision: revision, transition, updatedAt: now};
  validateNicknameNamespaceTransitionState(control, plan);
  return control;
}

// Injected by the DEV command only after checking the project, CI, revisions,
// historical proof and live configuration. Tests provide only a localhost DB.
async function transitionPageSet(db, plan, action, confirm, onPage = () => {}) {
  const local = db.projectId === 'shoutout-rules-test' && process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
  requireCheck(plan.projectId === db.projectId && (local || db.projectId === project &&
    !process.env.FIRESTORE_EMULATOR_HOST && !process.env.FIREBASE_AUTH_EMULATOR_HOST && plan.scope === reviewed &&
    plan.retainedFixture?.proofDigest === reviewed.fixture), 'target');
  requireCheck(['inspect','adopt','activate','pause','verify'].includes(action) &&
    plan.scope.active + plan.scope.held < 50 && typeof confirm === 'function', 'scope');
  const ref = db.doc('nicknameAuthorityControl/current');
  const stateOf = snap => snap.exists ? validateNicknameNamespaceTransitionState(snap.data(), plan) : null;
  await confirm();
  const base = await ref.get(), state = stateOf(base);
  if (action === 'pause') {
    requireCheck(state, 'missing');
    return db.runTransaction(async tx => {
      const current = await tx.get(ref), prior = stateOf(current);
      requireCheck(prior && current.updateTime.isEqual(base.updateTime), 'changed');
      if (prior.phase !== 'paused') {
        const paused = {...current.data(), mode:'paused', coverageAudited:false, updatedAt:current.readTime};
        const t = {...prior, phase:'paused', epoch:prior.epoch + 1, lastStep:null, previousCheckpoint:null};
        t.checkpoint = nicknameNamespaceCheckpoint(t);
        paused.transition=t; paused.namespaceRevision=t.epoch;
        validateNicknameNamespaceTransitionState(paused,plan);
        tx.update(ref, paused);
      }
      return {phase:'paused'};
    });
  }
  if (action === 'inspect') requireCheck(!state,'unexpected-control');
  if (action === 'adopt') requireCheck(!state || state.phase === 'building','cannot-adopt');
  if (action === 'activate' || action === 'verify') requireCheck(state && (state.phase === 'ready' ||
    action === 'activate' && state.phase === 'building'), 'not-prepared');
  const adopt = action === 'adopt' && !state;
  const before = !state;
  // Validate both other collections before the sole adoption commit. After
  // adoption a second complete scan in a stable epoch is mandatory for activation.
  const order = adopt ? ['publicProfiles','nicknames','users'] : collections;
  const unchanged = snap => requireCheck(base.exists === snap.exists &&
    (!snap.exists || snap.updateTime.isEqual(base.updateTime)), 'revision-changed');
  const results = [];
  for (const collection of order) {
    await confirm();
    const write = adopt && collection === 'users';
    const result = await db.runTransaction(async tx => {
      const control = await tx.get(ref);
      unchanged(control);
      const now = control.readTime;
      const held = await readRetainedEvidence(tx, db, plan, now);
      const page = await tx.get(db.collection(collection).orderBy('__name__').limit(50));
      requireCheck(page.size === plan.scope.active + plan.scope.held &&
        membership(page.docs) === plan.scope[collection], 'population');
      const rows = [];
      let retained = 0, special = 0;
      for (const source of page.docs) {
        if (held.includes(source.ref.path)) { special++; retained++; continue; }
        const row = await prepareNicknameNamespaceRow(tx, db, {collection, source, planDigest: plan.digest,
          operationKey: plan.operationKey, now});
        if (row.kind === 'retained' && row.writes === 0) { retained++; continue; }
        requireCheck(row.kind === (before ? 'adopt' : 'current') && row.writes === (before ? 3 : 0),
          'classification-' + (row.reason ?? row.kind));
        rows.push(row);
      }
      const writes = write ? rows.reduce((n,r) => n + r.writes, 1) : 0;
      requireCheck(special === 1 && retained === plan.scope.held && rows.length === plan.scope.active && writes <= 450,'coverage');
      if (write) {
        for (const row of rows) row.apply();
        tx.create(ref, {...marker(plan, now, 0, 'building'), createdAt:now});
      }
      return {collection, retained, active:rows.length, writes};
    }, write ? {maxAttempts:1} : {readOnly:true});
    results.push(result);
    await onPage(result);
  }
  if (action === 'activate' && state.phase !== 'ready') {
    await confirm();
    await db.runTransaction(async tx => {
      const current = await tx.get(ref);
      unchanged(current);
      await readRetainedEvidence(tx, db, plan, current.readTime);
      tx.update(ref, marker(plan, current.readTime, state.epoch + 1, 'ready'));
    }, {maxAttempts:1});
  } else if (!adopt) unchanged(await ref.get());
  return {phase:action === 'activate' ? 'ready' : adopt ? 'building' : state?.phase ?? 'absent', results};
}

export function rehearseNicknameDev(db, plan, action, confirm, onPage) {
  requireCheck(db.projectId === 'shoutout-rules-test' && process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080', 'local-only');
  return transitionPageSet(db, plan, action, confirm, onPage);
}

import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {feedAdminDatabase} from './feed_admin_database.mjs';
import {checkSource, cloudReader, releaseEvidence} from './nickname_dev_release.mjs';

export function verifyHistory(directory) {
  function load(name) {
    const data=readFileSync(resolve(directory,name+'.json'));
    return JSON.parse(data.toString(data[0]===255?'utf16le':'utf8').replace(/^\uFEFF/,''));
  }
  const {digest: commitment,...old}=load('first-fixture-completion-plan');
  const proof=load('first-fixture-completed');
  const legal=load('legal-final-verified').rows.find(row=>row.uid===old.uid);
  const worker=load('worker-completion-progress').rows.find(row=>row.uid===old.uid);
  requireCheck(digest(old)===reviewed.history && commitment===reviewed.history && proof.planDigest===commitment &&
    proof.uid===old.uid && proof.nicknameReservationCompleted===true && proof.sameIdentityStageRescheduled===true &&
    proof.retentionUnchanged===true && proof.legalUntouched===true && proof.cloudWrites===3 &&
    legal?.authAbsent && worker?.complete && legal.retainUntil===old.originalRetainUntil &&
    worker.retainUntil===old.originalRetainUntil,'provenance');
  return old.uid;
}
async function main([action,target,ci,approval,operator,...extra]) {
  requireCheck(['prepare','check','drain','adopt','activate','verify','pause'].includes(action) &&
    target===project && !extra.length && (action==='prepare' ? !approval : /^[0-9a-f]{64}$/.test(approval)) &&
    (['adopt','activate'].includes(action) ? operator==='--legacy-writers-stopped' : !operator),'arguments');
  const {source,clean}=checkSource(ci);
  const directory=resolve(import.meta.dirname,'../../reviews/content-lifecycle-0421/build/archive-readiness/manual-pilot');
  const uid=verifyHistory(directory);
  const req=createRequire(import.meta.url);
  const cli=req('firebase-tools/lib/auth.js');
  const admin=createRequire(new URL('../functions/package.json',import.meta.url));
  const {initializeApp,deleteApp}=admin('firebase-admin/app');
  const credential={async getAccessToken(){
    const token=await cli.getAccessToken(cli.getGlobalDefaultAccount().tokens.refresh_token,['https://www.googleapis.com/auth/cloud-platform']);
    return {access_token:token.access_token,expires_in:3500};
  }};
  const get=await cloudReader(), db=await feedAdminDatabase(project);
  const app=initializeApp({projectId:project,credential},'nickname-inventory-'+randomUUID());
  try {
    const auth=admin('firebase-admin/auth').getAuth(app);
    const evidence=await releaseEvidence({source,clean,get,db,action,ci,approval,scope:reviewed});
    const plan={projectId:project,sourceCommit:source,sourceLimit:50,writeLimit:450,operationKey:evidence.operationKey,
      digest:evidence.commitment,scope:reviewed,retainedFixture:{uid,proofDigest:reviewed.fixture}};
    console.log(JSON.stringify({action,source,ci,commitment:evidence.commitment}));
    const confirm=async()=>{
      await evidence.confirm();
      if(action==='pause') return;
      requireCheck(verifyHistory(directory)===uid,'prior-plan');
      const result=await auth.getUsers([{uid}]);
      requireCheck(!result.users.length && result.notFound.length===1 && result.notFound[0].uid===uid,'auth');
    };
    const mode=['prepare','check','drain'].includes(action)?'inspect':action;
    const result=await transitionPageSet(db,plan,mode,confirm);
    clean();
    console.log(JSON.stringify({project,mode,...result}));
  } finally {await db.terminate();await deleteApp(app);}
}
if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  main(process.argv.slice(2)).catch(error=>{
    const reason=/^(?:nickname-|registration-|b4-drain-)[a-zA-Z0-9.-]+$/.test(error.message)?error.message:'check-failed';
    const where=error.stack?.match(/(nickname_dev(?:_release)?\.mjs:\d+)/)?.[1];
    console.error(JSON.stringify({reason,where,code:Number.isInteger(error.code)?error.code:undefined}));
    process.exitCode=1;
  });
}
