import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocFromServer, getDocs, getDocsFromServer, setDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp, where, query, limit, orderBy } from 'firebase/firestore';
import { moderationAuthorityCandidate } from './moderation_authority_candidate.mjs';
import { legacyModerationRules } from './business_authority_candidate.mjs';
import { branchPremiumRulesCandidate } from './business_branch_premium_candidate.mjs';
import { nicknameRulesCandidate } from './nickname_candidate.mjs';
import { createContentLifecycleDatabase } from '../../functions/content_lifecycle.js';
import { getLifecycleReportEvidenceOperation } from '../../functions/content_lifecycle_evidence.js';
import { createModerationQueueDatabase } from '../../functions/moderation_queue.js';
import { createModerationQueueHandlers } from '../../functions/moderation_queue_runtime.js';
import { createContentReportOperation } from '../../functions/create_content_report.js';
import { sanctionContentOperation, revokeSanctionOperation, managedModerationAuthorityEnabled } from '../../functions/moderation_sanctions.js';
import { decideContentReportsOperation } from '../../functions/decide_content_reports.js';
import { removeReportedPublicContentOperation } from '../../functions/remove_reported_public_content.js';
import { removeReportedPrivateReplyOperation } from '../../functions/remove_reported_private_reply.js';
import { deleteShoutOperation } from '../../functions/delete_shout.js';
import { deleteCommentOperation } from '../../functions/delete_comment.js';
import { operationTestKey } from '../../functions/test_helpers.js';
const sdk = createRequire(new URL('../../functions/package.json', import.meta.url));
const { initializeApp, deleteApp } = sdk('firebase-admin/app'), { getFirestore, Timestamp } = sdk('firebase-admin/firestore');
const source = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
const token = { email: 'fixture@example.test', email_verified: true }, roles = { author: 1, reporter: 1, other: 1, business: 2, mod: 3, senior: 4, admin: 5, owner: 6 };
let env, baseline, app, db;
const client = (uid, environment = env) => environment.authenticatedContext(uid, token).firestore();
const future = days => new Date(Date.now() + days * 86400000);
async function seed(environment) {
  await environment.withSecurityRulesDisabled(async c => {
    const f = c.firestore();
    for (const [uid, level] of Object.entries({ ...roles, legacy: 3 })) {
      await setDoc(doc(f, `users/${uid}`), { nickname: uid });
      await setDoc(doc(f, `users/${uid}/legal/acceptance_2026_07_25`), {});
      // The local callable fixture and the composed DEV Rules use distinct policy versions.
      if (environment === env) await setDoc(doc(f, `users/${uid}/legal/acceptance_2026_11_27`), {});
      await setDoc(doc(f, `${uid === 'legacy' ? 'moderators' : 'accountRoles'}/${uid}`), { level, moderationScope: { global: true, countries: [], subdivisions: [] } });
    }
    await setDoc(doc(f, 'feedIndexControl/current'), { schemaVersion: 1, revision: 1, mode: 'active', readGenerationId: 'feed-test', writeGenerationIds: ['feed-test'] });
    await setDoc(doc(f, 'shouts/parent'), { authorId: 'author', title: 'Synthetic authority', text: 'Public body', status: 'active', createdAt: new Date(), expiresAt: future(1),
      likesCount: 1, dislikesCount: 0, savesCount: 0, commentsCount: 1, geography: { schemaVersion: 1, countryCode: 'CZ' } });
    await setDoc(doc(f, 'shouts/parent/comments/child'), { authorId: 'author', text: 'Public child', createdAt: new Date() });
    await setDoc(doc(f, 'shouts/parent/privateReplies/private'), { authorId: 'author', recipientId: 'reporter', participants: ['author', 'reporter'], text: 'Private child', createdAt: new Date() });
    for (const [cname, child] of [['reports', null], ['commentReports', 'child'], ['privateReplyReports', 'private']]) {
      await setDoc(doc(f, `${cname}/reporter_parent${child ? `_${child}` : ''}`), { reporterId: 'reporter', shoutId: 'parent', status: 'open', reason: 'Synthetic report', createdAt: new Date(),
        ...(cname === 'commentReports' ? { commentId: child } : cname === 'privateReplyReports' ? { privateReplyId: child, authorId: 'author', text: 'Private child' } : {}) });
    }
  });
}
before(async () => {
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
  baseline = await initializeTestEnvironment({ projectId: 'shoutout-rules-test-before', firestore: { host: '127.0.0.1', port: 8080, rules: legacyModerationRules(source) } });
  const config = JSON.parse(readFileSync(new URL('../../config/dev.json', import.meta.url), 'utf8'));
  const rules = nicknameRulesCandidate(branchPremiumRulesCandidate(config, moderationAuthorityCandidate(source)), true);
  env = await initializeTestEnvironment({ projectId: 'shoutout-rules-test', firestore: { host: '127.0.0.1', port: 8080, rules } });
  app = initializeApp({ projectId: 'shoutout-rules-test' }, 'moderation-authority-rules'); db = getFirestore(app);
});
beforeEach(async () => { await env.clearFirestore(); await seed(env); });
after(async () => { if (db) await db.terminate(); if (app) await deleteApp(app); if (env) await env.cleanup(); if (baseline) await baseline.cleanup(); });

function warningBatch(f, uid, key = 'warning', type = 'warning') {
  const batch = writeBatch(f);
  const expiresAt = type === 'warning' ? null : future(1);
  batch.set(doc(f, `sanctions/${key}`), { userId: 'author', type, reason: 'Synthetic observation', createdAt: serverTimestamp(), expiresAt,
    permanent: false, moderatorId: uid, status: 'active', sourceReportId: '', previousSanctionsCount: 0, purgeAt: future(type === 'warning' ? 180 : type === 'accountBan' ? 731 : 366),
    sourceType: 'moderatorObservation', sourceContentType: 'shout', sourceContentId: 'parent', contentSnapshot: { shoutId: 'parent', text: 'Public body' } });
  batch.set(doc(f, type === 'warning' ? `warnings/${key}` : `${type === 'accountBan' ? 'bans' : 'contentRestrictions'}/author`), {
    userId: 'author', reason: 'Synthetic observation', createdAt: serverTimestamp(), moderatorId: uid, sanctionId: key, ...(type === 'warning' ? {} : { expiresAt }) });
  return batch;
}
function approvalBatch(f, uid) {
  const batch = writeBatch(f);
  batch.set(doc(f, 'moderationClearances/shout_parent'), { targetType: 'shout', shoutId: 'parent', contentId: 'parent', moderatorId: uid,
    createdAt: serverTimestamp(), reason: 'Synthetic checked approval', sourceReportIds: ['reporter_parent'] });
  batch.update(doc(f, 'reports/reporter_parent'), { status: 'resolved', resolution: 'contentApproved', resolvedAt: serverTimestamp() });
  return batch;
}
async function seedRevocation(environment) {
  const purgeAt = future(10);
  await environment.withSecurityRulesDisabled(async c => {
    await setDoc(doc(c.firestore(), 'sanctions/temporary'), { userId: 'author', type: 'accountBan', permanent: false, moderatorId: 'mod', purgeAt });
    await setDoc(doc(c.firestore(), 'bans/author'), { userId: 'author', moderatorId: 'mod', reason: 'Temporary ban', createdAt: new Date(), expiresAt: future(1), sanctionId: 'temporary' });
  });
  return purgeAt;
}
function revocationBatch(f, uid, purgeAt) {
  const batch = writeBatch(f);
  batch.set(doc(f, 'sanctionRevocations/temporary'), { userId: 'author', sanctionId: 'temporary', originalType: 'accountBan', reason: 'Synthetic correction',
    createdAt: serverTimestamp(), revokedBy: uid, purgeAt });
  batch.delete(doc(f, 'bans/author')); return batch;
}
const request = (uid, data, label) => ({ auth: { uid, token }, app: { appId: 'test' }, data: { expectedUserId: uid, idempotencyKey: operationTestKey(label, new Date()), ...data } });

test('static prototype is off, compiles in both modes, is idempotent and rejects source drift', async () => {
  assert.equal(managedModerationAuthorityEnabled, true); assert(source.includes('return true; // moderation-authority-gate'));
  assert.equal(moderationAuthorityCandidate(moderationAuthorityCandidate(source)), moderationAuthorityCandidate(source));
  assert.throws(() => moderationAuthorityCandidate('unrelated'), /source-drift/); assert.throws(() => moderationAuthorityCandidate(source + source), /source-drift/);
  await baseline.clearFirestore(); await seed(baseline);
  for (const type of ['warning', 'accountBan', 'contentRestriction']) await assertSucceeds(warningBatch(client('mod', baseline), 'mod', `baseline-${type}`, type).commit());
  await assertSucceeds(approvalBatch(client('mod', baseline), 'mod').commit());
  await assertSucceeds(updateDoc(doc(client('mod', baseline), 'commentReports/reporter_parent_child'), { status: 'resolved', resolution: 'noAction', resolvedAt: serverTimestamp() }));
  const purgeAt = await seedRevocation(baseline); await assertSucceeds(revocationBatch(client('mod', baseline), 'mod', purgeAt).commit());
  assert.equal(readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'), source);
});
test('enabled gate denies direct sanction batches and every protected write for roles 1-6, legacy and anonymous', async () => {
  for (const uid of [...Object.keys(roles), 'legacy', null]) {
    const f = uid ? client(uid) : env.unauthenticatedContext().firestore();
    for (const type of ['warning', 'accountBan', 'contentRestriction']) await assertFails(warningBatch(f, uid ?? 'anonymous', `${type}-${uid}`, type).commit());
    for (const path of ['sanctions/forged', 'warnings/forged', 'sanctionRevocations/forged', 'bans/author', 'contentRestrictions/author', 'moderationClearances/shout_parent']) {
      await assertFails(setDoc(doc(f, path), { userId: 'author', reason: 'forged', moderatorId: uid }));
      await assertFails(updateDoc(doc(f, path), { reason: 'x'.repeat(10000), userId: uid, createdAt: serverTimestamp() }));
      await assertFails(deleteDoc(doc(f, path)));
      await assertFails(setDoc(doc(f, `${path}/nested/child`), { level: 6 }));
    }
  }
  assert.equal((await db.collection('sanctions').get()).size, 0); assert.equal((await db.collection('warnings').get()).size, 0);
});
test('report resolve/escalate/approve and forged audits cannot bypass the gate, even in a mixed batch', async () => {
  for (const uid of ['mod', 'senior', 'admin', 'owner', 'legacy']) {
    const f = client(uid);
    await assertFails(approvalBatch(f, uid).commit());
    for (const path of ['reports/reporter_parent', 'commentReports/reporter_parent_child', 'privateReplyReports/reporter_parent_private']) {
      for (const change of [{ status: 'resolved', resolution: 'noAction', resolvedAt: serverTimestamp() },
        { status: 'escalated', assignedRole: 'seniorModerator', escalatedBy: uid, escalatedAt: serverTimestamp() },
        { status: 'resolved', resolution: 'sanctioned', resolvedBy: uid, decisionOperationId: 'forged', resolvedAt: serverTimestamp() },
        { reporterId: uid, reason: 42, text: 'x'.repeat(10000) }]) await assertFails(updateDoc(doc(f, path), change));
      const batch = warningBatch(f, uid, `mixed-${uid}`);
      batch.update(doc(f, path), { status: 'resolved', resolution: 'sanctioned', resolvedAt: serverTimestamp() });
      await assertFails(batch.commit());
    }
  }
  for (const c of ['reports', 'commentReports', 'privateReplyReports']) assert.equal((await db.collection(c).get()).docs[0].get('status'), 'open');
});
test('valid legacy revocation batches cannot delete an active binding through the enabled gate', async () => {
  const purgeAt = await seedRevocation(env);
  for (const uid of ['mod', 'senior', 'admin', 'owner']) await assertFails(revocationBatch(client(uid), uid, purgeAt).commit());
  assert((await db.doc('bans/author').get()).exists); assert.equal((await db.doc('sanctionRevocations/temporary').get()).exists, false);
});
test('removing or pausing feed control cannot restore moderation authority', async () => {
  for (const mode of ['active', 'building', 'paused', 'off', null]) {
    if (mode) await db.doc('feedIndexControl/current').set({ mode }); else await db.doc('feedIndexControl/current').delete();
    await assertFails(warningBatch(client('owner'), 'owner', `mode-${mode}`).commit());
    await assertFails(updateDoc(doc(client('owner'), 'reports/reporter_parent'), { status: 'resolved', resolution: 'noAction', resolvedAt: serverTimestamp() }));
  }
});
test('own warnings and staff history/queues stay queryable while unrelated and anonymous users cannot read them', async () => {
  await db.doc('warnings/sample').set({ userId: 'author', reason: 'Own warning', createdAt: new Date() });
  await db.doc('sanctions/sample').set({ userId: 'author', moderatorId: 'mod', createdAt: new Date() });
  await db.doc('bans/author').set({ userId: 'author', expiresAt: future(1) });
  await assertSucceeds(getDoc(doc(client('author'), 'bans/author')));
  await assertSucceeds(getDocs(query(collection(client('author'), 'warnings'), where('userId', '==', 'author'), limit(50))));
  await assertSucceeds(getDocs(query(collection(client('mod'), 'sanctions'), orderBy('createdAt', 'desc'), limit(50))));
  for (const c of ['sanctions', 'sanctionRevocations']) await assertSucceeds(getDocs(query(collection(client('mod'), c), where('userId', '==', 'author'), limit(50))));
  for (const c of ['reports', 'commentReports', 'privateReplyReports']) await assertSucceeds(getDocs(query(collection(client('mod'), c), where('status', '==', 'open'), limit(50))));
  for (const f of [client('other'), env.unauthenticatedContext().firestore()]) {
    await assertFails(getDoc(doc(f, 'warnings/sample'))); await assertFails(getDoc(doc(f, 'sanctions/sample')));
    await assertFails(getDocs(query(collection(f, 'reports'), limit(50))));
  }
  await assertFails(getDoc(doc(client('mod'), 'shouts/parent/privateReplies/private')));
  await assertFails(getDoc(doc(client('other'), 'users/author')));
});
for (const [decision, notice] of [['warning', 'warnings'], ['restrict1d', 'contentRestrictions'], ['ban1d', 'bans']]) {
  test(`the target receives the ${decision} reason but not the reporter or evidence`, async () => {
    const reportId = 'reporter_parent', note = 'Synthetic checked reason';
    const payload = request('mod', { expectedTargetUserId: 'author', mode: 'report', targetType: 'shout', shoutId: 'parent',
      reportIds: [reportId], sourceReportId: reportId, decision, note }, decision);
    const result = await sanctionContentOperation(payload, db);
    assert.deepEqual(await sanctionContentOperation(payload, db), result);
    const id = result.sanctionId, audit = `sanctions/${id}`, target = client('author');
    const own = (await assertSucceeds(getDocFromServer(doc(target, notice, decision === 'warning' ? id : 'author')))).data();
    assert.equal(own.reason, note);
    assert.equal(own.sanctionId, id);
    assert.equal(JSON.stringify(own).includes('reporter'), false);
    for (const field of ['sourceReportId', 'sourceReportIds', 'contentSnapshot']) assert.equal(Object.hasOwn(own, field), false);
    const internal = await assertSucceeds(getDocFromServer(doc(client('mod'), audit)));
    assert.equal(internal.get('sourceReportId'), reportId);
    await assertFails(getDocFromServer(doc(target, audit)));
    await assertFails(getDocs(query(collection(target, 'sanctions'), where('userId', '==', 'author'), limit(50))));
    await assertFails(getDocFromServer(doc(target, 'reports', reportId)));
    await assertFails(getDocFromServer(doc(client('reporter'), audit)));
    if (decision !== 'warning') {
      await revokeSanctionOperation(request('mod', { sanctionId: id, note: 'Synthetic reviewed revocation' }, 'revoke'), db);
      await assertFails(getDocFromServer(doc(target, audit)));
      await assertSucceeds(getDocFromServer(doc(client('senior'), audit)));
    }
  });
}
async function reportedShoutFixture(countryCode = 'CZ', subdivisionCode = 'CZ-42') {
  const shoutId = 'queue-source', reason = 'Synthetic confidential report', note = 'Synthetic explanation for the author';
  const control = { schemaVersion: 1, mode: 'active', revision: 1 };
  await db.doc('contentLifecycleControl/current').set(control);
  await db.doc('moderationQueueControl/current').set({ ...control, incarnation: 'a'.repeat(64) });
  const managed = createContentLifecycleDatabase(createModerationQueueDatabase(db, { enabled: true }), { enabled: true });
  const queue = createModerationQueueHandlers(managed, { enabled: true });
  const sourceRef = db.doc(`shouts/${shoutId}`);
  await managed.runTransaction(tx => tx.create(sourceRef, {
    authorId: 'author', title: 'Synthetic title', text: 'Synthetic archived source', status: 'active',
    geography: { schemaVersion: 1, countryCode, subdivisionCode }, createdAt: Timestamp.now(), expiresAt: Timestamp.fromDate(future(2)),
  }));
  const { reportId } = await createContentReportOperation(request('reporter',
    { targetType: 'shout', shoutId, reason }, 'queue-report'), managed);
  const call = (uid, data) => ({ auth: { uid, token }, app: { appId: 'test' }, data: { expectedUserId: uid, ...data } });
  const page = (uid, area = { kind: 'all', value: '' }) => queue.page(call(uid, { category: 'shout', order: 'newest', area }));
  return { sourceRef, reportId, reason, note, managed, queue, call, page };
}
test('CZ + CZ-42 can see foreign queue metadata but cannot open evidence or lock a DE case', async () => {
  const { sourceRef, reportId, managed, queue, call, page, note } = await reportedShoutFixture('DE', 'DE-SN');
  const evidence = uid => getLifecycleReportEvidenceOperation(call(uid, { targetType: 'shout', reportId }), managed);
  const archive = db.doc('contentLifecycleArchive/' + (await sourceRef.get()).get('contentArchiveKey'));
  const { items } = await page('admin', { kind: 'country', value: 'DE' });
  assert.equal(items.length, 1);
  const { caseId, incarnation, revision } = items[0];
  const input = { caseId, expectedIncarnation: incarnation, expectedRevision: revision, decision: 'resolve', note };
  const caseRef = db.doc('moderationCases/' + caseId);
  const original = await caseRef.get();
  for (const uid of ['mod', 'senior']) {
    await db.doc('accountRoles/' + uid).update({ moderationScope: { global: false, countries: ['CZ'], subdivisions: ['CZ-42'] } });
    assert.deepEqual((await page(uid, { kind: 'country', value: 'DE' })).items, items);
    await assert.rejects(evidence(uid), { code: 'permission-denied' });
    await assert.rejects(queue.start(request(uid, input, 'foreign-case')), { code: 'permission-denied' });
  }
  assert.ok(original.updateTime.isEqual((await caseRef.get()).updateTime));
  assert.equal((await archive.collection('accessAudits').get()).size, 0);
  assert.equal((await db.collection('moderationCaseDecisions').get()).size, 0);
  assert.equal((await evidence('admin')).targetData.text, 'Synthetic archived source');
  const { jobId } = await queue.start(request('admin', input, 'resolve-foreign'));
  const step = () => queue.step(call('admin', { jobId }));
  assert.equal((await step()).effectComplete, true);
  assert.equal((await step()).status, 'complete');
  assert.equal((await db.doc('reports/' + reportId).get()).get('resolution'), 'noAction');
});

test('a region filter grants no authority and losing scope stops a pending warning and its replay', async () => {
  const { sourceRef, reportId, managed, queue, call, page, note } = await reportedShoutFixture();
  // This account has the same role as mod, but is assigned only to DE.
  const foreign = 'outside';
  await db.doc('users/' + foreign).set({ nickname: foreign });
  await db.doc('users/' + foreign + '/legal/acceptance_2026_07_25').set({});
  await db.doc('users/' + foreign + '/legal/acceptance_2026_11_27').set({});
  await db.doc('accountRoles/' + foreign).set({ level: 3, moderationScope: { global: false, countries: ['DE'], subdivisions: [] } });
  const role = db.doc('accountRoles/mod');
  const setRegion = (countries, subdivisions) => role.update({ moderationScope: { global: false, countries, subdivisions } });
  const evidence = uid => getLifecycleReportEvidenceOperation(call(uid, { targetType: 'shout', reportId }), managed);
  const archive = db.doc('contentLifecycleArchive/' + (await sourceRef.get()).get('contentArchiveKey'));
  const audits = archive.collection('accessAudits');
  const denied = { code: 'permission-denied' };
  await setRegion([], ['CZ-42']);
  const { items } = await page(foreign, { kind: 'country', value: 'CZ' });
  assert.equal(items.length, 1);
  assert.deepEqual((await page('mod')).items, items);
  assert.equal(items[0].representativeReport.id, reportId);
  const { caseId, incarnation, revision } = items[0];
  const input = { caseId, expectedIncarnation: incarnation, expectedRevision: revision, decision: 'warning', note };
  const decision = request('mod', input, 'regional-warning');
  const caseRef = db.doc('moderationCases/' + caseId);
  const original = await caseRef.get();
  await assert.rejects(evidence(foreign), denied);
  await assert.rejects(queue.start(request(foreign, input, 'outside-warning')), denied);
  assert.ok(original.updateTime.isEqual((await caseRef.get()).updateTime));
  assert.equal((await db.collection('moderationCaseDecisions').get()).size, 0);
  assert.equal((await audits.get()).size, 0);

  // The evidence belongs to CZ-42. A neighbouring region alone must not match.
  await setRegion([], ['CZ-41']);
  await assert.rejects(evidence('mod'), denied);
  await setRegion([], ['CZ-42']);
  const view = await evidence('mod');
  assert.equal(view.targetData.text, 'Synthetic archived source');
  const reads = await audits.get();
  assert.equal(reads.size, 1);
  assert.equal(reads.docs[0].get('actorId'), 'mod');
  assert.equal(reads.docs[0].get('reportId'), reportId);
  const { jobId } = await queue.start(decision);
  const step = () => queue.step(call('mod', { jobId }));
  await assert.rejects(queue.step(call(foreign, { jobId })), denied);
  await setRegion(['DE'], []);
  await assert.rejects(step(), denied);
  await assert.rejects(queue.start(decision), denied);
  assert.equal((await db.doc('reports/' + reportId).get()).get('status'), 'open');
  for (const name of ['sanctions', 'warnings']) assert.equal((await db.collection(name).get()).size, 0);

  // Only the same authorized request may resume. No second effect after a lost response.
  await setRegion(['CZ'], []);
  assert.equal((await queue.start(decision)).jobId, jobId);
  assert.equal((await step()).effectComplete, true);
  await assert.rejects(queue.step(call(foreign, { jobId })), denied);
  const done = await step();
  assert.deepEqual(done, { status: 'complete', caseId, decision: 'warning', count: 1 });
  await setRegion([], ['CZ-41']);
  await assert.rejects(step(), denied);
  await assert.rejects(queue.start(decision), denied);
  await setRegion([], ['CZ-42']);
  assert.deepEqual(await step(), done);
  for (const name of ['sanctions', 'warnings']) assert.equal((await db.collection(name).get()).size, 1);
});
test('managed queue delivers one warning while the report and archived evidence stay internal under DEV Rules', async () => {
  const { sourceRef, reportId, reason, note, queue, call, page } = await reportedShoutFixture();
  await db.doc('accountRoles/mod').update({ moderationScope: { global: false, countries: ['CZ'], subdivisions: [] } });
  await assert.rejects(page('author'), { code: 'permission-denied' });
  const { items } = await page('mod');
  assert.equal(items.length, 1);
  const { caseId, incarnation, revision, representativeReport } = items[0];
  assert.deepEqual(representativeReport, { collection: 'reports', id: reportId, reason });
  const decision = request('mod', { caseId, expectedIncarnation: incarnation, expectedRevision: revision,
    decision: 'warning', note }, 'queue-warning');
  await assert.rejects(queue.start({ ...decision, auth: { uid: 'author', token } }), { code: 'unauthenticated' });
  const { jobId } = await queue.start(decision);
  const continuation = call('mod', { jobId });
  const effect = await queue.step(continuation);
  assert.equal(effect.effectComplete, true);
  const done = await queue.step(continuation);
  assert.deepEqual(done, { status: 'complete', caseId, decision: 'warning', count: 1 });
  assert.deepEqual(await queue.step(continuation), done);
  assert.deepEqual(await queue.start(decision), done);

  const author = client('author'), moderator = client('mod');
  const listForAuthor = (f, name) => getDocsFromServer(query(collection(f, name), where('userId', '==', 'author'), limit(50)));
  const detail = (f, path) => getDocFromServer(doc(f, path));
  const reportPath = `reports/${reportId}`;
  const report = await assertSucceeds(detail(moderator, reportPath));
  assert.equal(report.get('reporterId'), 'reporter');
  assert.equal(report.get('reason'), reason);
  assert.equal(report.get('resolution'), 'sanctioned');
  assert.equal(report.get('moderatorNote'), note);
  const archiveKey = report.get('contentArchiveKey');
  assert.equal(archiveKey, (await sourceRef.get()).get('contentArchiveKey'));
  const archivePath = `contentLifecycleArchive/${archiveKey}`;
  assert.equal((await db.doc(archivePath).get()).get('content.text'), 'Synthetic archived source');

  // Match the "My warnings" query and compare the entire payload to a fresh point read.
  const notices = await assertSucceeds(listForAuthor(author, 'warnings'));
  assert.equal(notices.size, 1);
  const id = notices.docs[0].id, warning = `warnings/${id}`, sanction = `sanctions/${id}`;
  const own = (await assertSucceeds(detail(author, warning))).data();
  assert.deepEqual(notices.docs[0].data(), own);
  assert.deepEqual(own, { userId: 'author', moderatorId: 'mod', reason: note, sanctionId: id, createdAt: own.createdAt });
  const internal = await assertSucceeds(detail(moderator, sanction));
  assert.equal(internal.get('sourceReportId'), reportId);
  assert.equal(internal.get('contentSnapshot.contentArchiveKey'), archiveKey);
  assert.equal(internal.get('reason'), note);
  assert.equal(internal.get('purgeAt').toMillis() - internal.get('createdAt').toMillis(), 180 * 86400000);
  assert.equal((await db.doc('bans/author').get()).exists, false);
  assert.equal((await db.doc('contentRestrictions/author').get()).exists, false);
  assert.equal(internal.get('createdAt').toMillis(), own.createdAt.toMillis());
  assert.deepEqual((await assertSucceeds(listForAuthor(moderator, 'sanctions'))).docs.map(d => d.id), [id]);
  assert.deepEqual((await assertSucceeds(detail(moderator, warning))).data(), own);
  await assertFails(detail(moderator, archivePath));
  for (const other of [client('reporter'), client('other')]) {
    await assertFails(detail(other, warning));
    await assertFails(listForAuthor(other, 'warnings'));
  }
  for (const f of [author, client('reporter'), client('other')]) {
    await assertFails(detail(f, sanction));
    await assertFails(listForAuthor(f, 'sanctions'));
    await assertFails(detail(f, reportPath));
    await assertFails(getDocsFromServer(query(collection(f, 'reports'), where('shoutId', '==', sourceRef.id), limit(50))));
    await assertFails(detail(f, archivePath));
  }
});
test('pre-existing sanction snapshots remain internal even without the managed writer', async () => {
  await baseline.clearFirestore();
  await seed(baseline);
  const path = 'sanctions/legacy';
  await baseline.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), path),
    { userId: 'author', sourceReportId: 'reporter_parent', contentSnapshot: { text: 'internal' } }));
  await assertFails(getDocFromServer(doc(client('author', baseline), path)));
  await assertSucceeds(getDocFromServer(doc(client('mod', baseline), path)));
});
test('trusted server sanctions and revocation still commit audit atomically; clients cannot forge receipts', async () => {
  const createdAt = (await db.doc('shouts/parent').get()).get('createdAt').toMillis();
  for (const decision of ['warning', 'ban1d', 'restrict1d']) {
    const result = await sanctionContentOperation(request('mod', { expectedTargetUserId: 'author', mode: 'observation', targetType: 'shout', shoutId: 'parent', expectedCreatedAt: createdAt, decision, note: 'Synthetic checked reason' }, decision), db);
    assert.equal((await db.doc(`sanctions/${result.sanctionId}`).get()).get('moderatorId'), 'mod');
    await assertFails(getDocFromServer(doc(client('author'), 'sanctions', result.sanctionId)));
    if (decision !== 'warning') await revokeSanctionOperation(request('mod', { sanctionId: result.sanctionId, note: 'Synthetic reviewed revocation' }, `revoke-${decision}`), db);
  }
  for (const uid of ['mod', 'owner', 'author']) {
    await assertFails(setDoc(doc(client(uid), 'serverOperations/forged'), { userId: uid }));
    await assertFails(getDoc(doc(client(uid), 'serverOperations/forged')));
  }
});
test('trusted decisions and both removal cores work while direct client report updates are closed', async () => {
  await decideContentReportsOperation(request('mod', { targetType: 'shout', shoutId: 'parent', reportIds: ['reporter_parent'], decision: 'approve' }, 'approve'), db);
  assert.equal((await db.doc('reports/reporter_parent').get()).get('resolvedBy'), 'mod');
  await removeReportedPublicContentOperation(request('mod', { targetType: 'comment', shoutId: 'parent', targetId: 'child', reportIds: ['reporter_parent_child'], decision: 'remove' }, 'remove-public'), db);
  assert.equal((await db.doc('shouts/parent').get()).get('commentsCount'), 0);
  await removeReportedPrivateReplyOperation(request('mod', { reportId: 'reporter_parent_private' }, 'remove-private'), db);
  assert.equal((await db.doc('shouts/parent/privateReplies/private').get()).exists, false);
});
test('author-only generic deletion preserves ordinary owner actions and rejects foreign moderator bypass', async () => {
  await assert.rejects(deleteShoutOperation(request('owner', { shoutId: 'parent' }, 'foreign-shout'), db, () => new Date(), { authorOnly: true }), e => e.code === 'permission-denied');
  await assert.rejects(deleteCommentOperation(request('owner', { shoutId: 'parent', commentId: 'child' }, 'foreign-comment'), db, () => new Date(), { authorOnly: true }), e => e.code === 'permission-denied');
  await deleteCommentOperation(request('author', { shoutId: 'parent', commentId: 'child' }, 'own-comment'), db, () => new Date(), { authorOnly: true });
  await deleteShoutOperation(request('author', { shoutId: 'parent' }, 'own-shout'), db, () => new Date(), { authorOnly: true });
  assert.equal((await db.doc('shouts/parent').get()).get('status'), 'deleted');
});
