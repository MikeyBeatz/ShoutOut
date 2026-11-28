import { test } from 'node:test';
import assert from 'node:assert/strict';
import { logoHash } from './business_logo_dev_release.mjs';
import { logoServerSource, logoServerPlan } from './business_logo_read_dev.mjs';
import { validateReconciliation, assertPreservedBaseline, verifyReconciledSnapshot,
  validateReconciledState, transitionReconciledMode, approvedReconciliation, main } from './business_logo_pilot_reconcile.mjs';
import { fixture, object, receipt } from './business_logo_pilot_reconcile_test_fixture.mjs';
const project='shoutout-dev-46c81';
const clone=value=>structuredClone(value);
const avatar=avatarId=>({avatarId,avatarBackgroundStart:'teal',avatarBackgroundEnd:'navy',avatarGradientDirection:'diagonal'});
const path=n=>`businessLogos/fixture/logo-${n}.png`;
test('only a digest-bound five-operation sequence with the same A content is accepted; originals remain intact', () => {
  const { original, proposal } = fixture(), before = JSON.stringify(original);
  validateReconciliation(proposal, proposal.digest);
  const result = verifyReconciledSnapshot(proposal, original, proposal.observation, 'first');
  assert.deepEqual(result.finalAvatar, avatar('owl')); assert.notDeepEqual(result.finalAvatar, original.originalAvatar);
  assert.equal(result.receipts.length, 5); assert.equal(JSON.stringify(original), before);
  for (const mutate of [p => p.projectId = 'production', p => p.observation.receipts[0].expiresAt++, p => p.observation.receipts[1].result.status = 'pending',
    p => p.observation.receipts.reverse(), p => p.observation.objects[0].generation = 'not-a-generation',
    p => p.observation.receipts[4].id = p.observation.receipts[0].id, p => p.observation.receipts[2].result.path = path(1)]) {
    const p = clone(proposal); mutate(p); const { digest: _, ...body } = p; p.digest = logoHash(body);
    assert.throws(() => validateReconciliation(p, p.digest));
  }
  const wrongImage = clone(original); wrongImage.A.digest = 'c'.repeat(64);
  assert.throws(() => verifyReconciledSnapshot(proposal, wrongImage, proposal.observation, 'first'), /original-state/);
});
test('every preserved ID, timestamp, result and expiry is exact; no extra operation or generation silently rebases the pilot', () => {
  const { original, proposal, second } = fixture();
  for (const mutate of [s => s.receipts[0].id = 'unknown', s => s.receipts[0].createdAt++, s => s.receipts[0].expiresAt++,
    s => s.receipts[0].result.path = path(99), s => s.receipts.shift(), s => s.receipts.push(receipt(7))]) {
    const s = clone(second); mutate(s); assert.throws(() => verifyReconciledSnapshot(proposal, original, s, 'second'));
  }
  assert.throws(() => assertPreservedBaseline(proposal, proposal.observation.receipts, ['operation-1']), /baseline-overlap/);
  const s = clone(proposal.observation); s.objects[0].generation = '999';
  assert.throws(() => verifyReconciledSnapshot(proposal, original, s, 'first'), /A-drift/);
});
test('B binds a new path, receipt and incarnation and cannot change the selected owl avatar', () => {
  const { original, proposal, state, second } = fixture();
  assert.equal(verifyReconciledSnapshot(proposal, original, second, 'second', state).receipts.length, 6);
  state.B = object(6); state.BReceipt = receipt(6);
  for (const mutate of [s => s.profile.avatarId = 'otter', s => s.profile.businessLogoVersion++, s => s.objects[0].generation++,
    s => s.receipts[5].id = 'replacement-other-receipt', s => s.objects.push(object(5))]) {
    const s = clone(second); mutate(s); assert.throws(() => verifyReconciledSnapshot(proposal, original, s, 'second', state));
  }
  validateReconciledState(state, proposal, original, state.operatorSource);
  for (const mutate of [s => s.operatorSource = 'b'.repeat(40), s => s.finalAvatar.avatarId = 'fox',
    s => s.original.priorReceiptIds.push('operation-1'), s => s.A.generation = '0', s => s.preservedReceipts.pop()]) {
    const s = clone(state); mutate(s); assert.throws(() => validateReconciledState(s, proposal, original, state.operatorSource), /state-source/);
  }
});
test('finish requires both mode transitions, the exact B receipt, seven original-lived receipts and the new chosen avatar', () => {
  const { original, proposal, state } = fixture();
  Object.assign(state, { B: object(6), BReceipt: receipt(6), phase: 'resumed', conditionalCreateRejected: true, pause: { revision: 3 }, resume: { revision: 4 } });
  const end = { profile: avatar('owl'), objects: [], receipts: [...proposal.observation.receipts, receipt(6), receipt(7, true)] };
  assert.equal(verifyReconciledSnapshot(proposal, original, end, 'finished', state).receipts.length, 7);
  state.phase = 'finished'; verifyReconciledSnapshot(proposal, original, end, 'finished', state);
  for (const mutate of [s => s.profile.avatarId = 'otter', s => s.objects.push(object(6)), s => s.receipts[6].result.path = path(7), s => s.receipts[5].id = 'wrong-B']) {
    const s = clone(end); mutate(s); assert.throws(() => verifyReconciledSnapshot(proposal, original, s, 'finished', state));
  }
  for (const mutate of [s => s.conditionalCreateRejected = false, s => s.phase = 'probe', s => s.resume.revision = 3]) {
    const s = clone(state); mutate(s); assert.throws(() => verifyReconciledSnapshot(proposal, original, end, 'finished', s));
  }
});
function transactionFixture() {
  const f = fixture(); Object.assign(f.state, { phase: 'probe', conditionalCreateRejected: true, B: object(6), BReceipt: receipt(6) });
  const control = { schemaVersion: 1, planDigest: logoServerPlan, sourceCommit: logoServerSource, mode: 'active', revision: 2 };
  const writes = [], profile = clone(f.second.profile), receipts = clone(f.second.receipts);
  const snap = data => ({ exists: true, get: k => data[k] });
  const rows = () => ({ size: receipts.length, docs: receipts.map(r => ({ id: r.id, get: k => ({ action: 'updateBusinessLogo', keyVersion: 1,
    result: r.result, createdAt: { toMillis: () => r.createdAt }, expiresAt: { toMillis: () => r.expiresAt } })[k] })) });
  const query = { kind: 'query', where() { return this; }, limit() { return this; } };
  const db = { projectId: project, doc: path => ({ path }), collection: () => query, runTransaction: async work => work({
    get: async ref => ref.kind === 'query' ? rows() : snap(ref.path === 'businessLogoMaintenance/current' ? control : profile),
    update: (ref, change) => { assert.equal(ref.path, 'businessLogoMaintenance/current'); writes.push(change); Object.assign(control, change); },
  }) };
  return { ...f, db, control, writes, profile, receipts };
}
test('pause/resume guard original source, references and receipts inside one transaction; lost replies replay without another write', async () => {
  const f = transactionFixture(), run = action => transitionReconciledMode(f.db, f.proposal, f.original, f.state, f.second.objects, action);
  assert.deepEqual(await run('pause'), { mode: 'paused', revision: 3, changed: true });
  assert.equal((await run('pause')).changed, false);
  f.state.phase = 'paused'; assert.deepEqual(await run('resume'), { mode: 'active', revision: 4, changed: true });
  assert.equal((await run('resume')).changed, false); assert.equal(f.writes.length, 2);
  assert.deepEqual(f.writes, [{ mode: 'paused', revision: 3 }, { mode: 'active', revision: 4 }]);
});
test('changed control, changed profile, pending publication or new receipt refuses mode writes before any partial mutation', async () => {
  for (const mutate of [f => f.control.revision++, f => f.control.planDigest = 'foreign', f => f.control.sourceCommit = 'foreign',
    f => f.profile.businessLogoPath = path(7), f => f.receipts.push(receipt(7)), f => f.receipts[5].result.status = 'pending']) {
    const f = transactionFixture(); mutate(f);
    await assert.rejects(transitionReconciledMode(f.db, f.proposal, f.original, f.state, f.second.objects, 'pause'));
    assert.equal(f.writes.length, 0);
  }
});
test('CLI refuses a different project/digest or incomplete exact CI before reading private files or opening credentials', async () => {
  const deps = { inspectRelease: () => ({ dirty: 'dirty' }), openDatabase: () => assert.fail('credentials'), connect: () => assert.fail('credentials') };
  await assert.rejects(main(['accept','--project','production','--confirm-project','production','--approved-digest',approvedReconciliation], deps), /explicit-approved-dev/);
  await assert.rejects(main(['accept','--project',project,'--confirm-project',project,'--approved-digest','a'.repeat(64)], deps), /explicit-approved-dev/);
  await assert.rejects(main(['accept','--project',project,'--confirm-project',project,'--approved-digest',approvedReconciliation], deps), /clean-exact-full-ci/);
});
