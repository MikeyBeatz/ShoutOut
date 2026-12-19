import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { Timestamp } from 'firebase-admin/firestore';
import { prepareNicknameNamespaceRow } from './nickname_namespace_rows.js';
import { nicknameNormalizationVersion } from './nickname_normalization.js';
import { accountDeletionJobRef } from './account_deletion_job.js';
import { accountPurgeJobRef, accountRetentionMillis } from './account_purge_guard.js';

const avatar = {avatarId: 'fox', avatarBackgroundStart: 'teal', avatarBackgroundEnd: 'navy', avatarGradientDirection: 'diagonal'};
const base = Timestamp.fromDate(new Date('2026-12-19T12:00:00Z')), day = 86400000;
const planDigest = 'a'.repeat(64), operationKey = `op1_${Math.floor(base.toMillis() / 1000)}_${'b'.repeat(32)}`;
function fixture(uid = 'namespace_owner') {
  const rows = new Map(), writes = [], reads = [];let writing = false;
  const db = {projectId: 'shoutout-rules-test'};
  const ref = path => ({path, id: path.split('/').at(-1), firestore: db});
  const snapshot = path => {
    const row = rows.get(path);
    return {ref: ref(path), id: path.split('/').at(-1), exists: Boolean(row), createTime: row?.createTime, updateTime: row?.updateTime,
      data: () => row?.data, get: field => field.split('.').reduce((value, key) => value?.[key], row?.data)};
  };
  const query = (collection, group = false, filters = [], maximum = Infinity) => ({collection, group, filters, maximum,
    where: (field, operator, value) => query(collection, group, [...filters, [field, operator, value]], maximum),
    limit: limit => query(collection, group, filters, limit)});
  db.doc = ref;db.collection = name => query(name);db.collectionGroup = name => query(name, true);
  const read = selection => {
    assert.equal(writing, false, 'all page reads must precede apply');
    if (selection.path) {reads.push(selection.path);return snapshot(selection.path);}
    reads.push(selection.collection + ':query');
    const docs = [...rows.keys()].filter(path => selection.group ? path.split('/').at(-2) === selection.collection :
      path.split('/').length === 2 && path.split('/')[0] === selection.collection).map(snapshot)
      .filter(row => selection.filters.every(([field, operator, value]) => operator === 'array-contains' ? row.get(field)?.includes(value) : row.get(field) === value))
      .slice(0, selection.maximum);
    return {docs, size: docs.length, empty: docs.length === 0};
  };
  const tx = {get: async selection => read(selection), getAll: async (...refs) => refs.map(read),
    update: (reference, patch) => {writing = true;writes.push({kind: 'update', path: reference.path, patch});},
    create: (reference, patch) => {writing = true;writes.push({kind: 'create', path: reference.path, patch});}};
  const put = (path, data, time = Timestamp.fromMillis(base.toMillis() - day)) => rows.set(path, {data, createTime: time, updateTime: time});
  const name = uid === 'namespace_owner' ? 'NamespaceReader' : 'Reader_' + uid;
  const key = name.toLowerCase();
  put(`users/${uid}`, {nickname: name, nicknameLower: key, createdAt: Timestamp.fromMillis(base.toMillis() - day), nicknameChangeCount: 0, ...avatar});
  put(`publicProfiles/${uid}`, {nickname: name, ...avatar});
  put(`nicknames/${key}`, {uid, nickname: name, nicknameLower: key, createdAt: Timestamp.fromMillis(base.toMillis() - day)});
  return {db, tx, uid, name, key, writes, reads, put, rows, snapshot, data: path => rows.get(path)?.data,
    prepare: (collection = 'users', extra = {}) => prepareNicknameNamespaceRow(tx, db, {collection,
      source: snapshot(`${collection}/${collection === 'nicknames' ? key : uid}`), planDigest, operationKey, now: base, ...extra}),
    commit: () => {for (const write of writes) {if (write.kind === 'create') assert(!rows.has(write.path));
      put(write.path, {...(rows.get(write.path)?.data ?? {}), ...write.patch}, rows.get(write.path)?.createTime ?? base);
      rows.get(write.path).updateTime = base;}writes.length = 0;writing = false;}};
}
function retained(f, {jobs = true, userAbsent = false, pastDue = false} = {}) {
  const requested = Timestamp.fromMillis(base.toMillis() - (pastDue ? accountRetentionMillis + day : 3600000));
  const older = Timestamp.fromMillis(requested.toMillis() - day);
  for (const path of [`users/${f.uid}`, `nicknames/${f.key}`]) {
    const row = f.rows.get(path);row.createTime = older;row.updateTime = older;row.data.createdAt = older;
  }
  f.put(`accountDeletionRequests/${f.uid}`, {userId: f.uid, status: 'pending'}, requested);
  f.put(`publicProfiles/${f.uid}`, {schemaVersion: 1, accountStatus: 'deleted'});
  const identity = {projectId: f.db.projectId, userId: f.uid, requestCreateTime: requested};
  const common = {userId: f.uid, requestCreateTime: requested, retainUntil: Timestamp.fromMillis(requested.toMillis() + accountRetentionMillis),
    createdAt: requested, updatedAt: requested};
  const mainRef = accountDeletionJobRef(f.db, identity), purgeRef = accountPurgeJobRef(f.db, identity);
  if (jobs) {
    f.put(mainRef.path, {...common, schemaVersion: 5, phase: 'content-archived', reservationKey: f.key});
    f.put(purgeRef.path, {...common, schemaVersion: 1, phase: 'scheduled', reservationKey: null});
  }
  if (userAbsent) f.rows.delete(`users/${f.uid}`);
  return {identity, common, mainRef, purgeRef};
}

test('all three scans prepare one exact adoption without writes until apply and preserve original identity fields', async () => {
  for (const collection of ['users', 'publicProfiles', 'nicknames']) {
    const f = fixture(), user = {...f.data(`users/${f.uid}`)}, pub = {...f.data(`publicProfiles/${f.uid}`)}, claim = {...f.data(`nicknames/${f.key}`)};
    const row = await f.prepare(collection);assert.equal(row.kind, 'adopt');assert.equal(row.writes, 3);assert.equal(f.writes.length, 0);
    assert(f.reads.includes(`accountDeletionRequests/${f.uid}`));assert(f.reads.includes('nicknames:query'));assert(f.reads.some(path => path.startsWith('serverOperations/')));
    row.apply();assert.equal(f.writes.length, 3);assert.throws(row.apply, /already-applied/);
    assert.deepEqual(f.writes[0], {kind: 'update', path: `users/${f.uid}`, patch: {nicknameNormalizationVersion}});
    assert.deepEqual(f.writes[1], {kind: 'update', path: `nicknames/${f.key}`, patch: {normalizationVersion: nicknameNormalizationVersion}});
    const receipt = f.writes[2];assert.equal(receipt.kind, 'create');assert.equal(receipt.patch.action, 'adoptNicknameNamespace');
    assert.equal(receipt.patch.userId, f.uid);assert.equal(receipt.patch.planDigest, planDigest);assert(receipt.patch.profileCreateTime.isEqual(f.snapshot(`users/${f.uid}`).createTime));
    assert.equal(receipt.patch.keyVersion, 1);assert.equal(receipt.patch.expiresAt.toMillis(), base.toMillis() + 7 * day);
    assert.deepEqual(f.data(`users/${f.uid}`), user);assert.deepEqual(f.data(`publicProfiles/${f.uid}`), pub);assert.deepEqual(f.data(`nicknames/${f.key}`), claim);
    f.commit();assert.deepEqual(f.data(`users/${f.uid}`), {...user, nicknameNormalizationVersion});
    assert.deepEqual(f.data(`publicProfiles/${f.uid}`), pub);assert.deepEqual(f.data(`nicknames/${f.key}`), {...claim, normalizationVersion: nicknameNormalizationVersion});
    const again = await f.prepare(collection);assert.equal(again.kind, 'current');assert.equal(again.writes, 0);again.apply();assert.equal(f.writes.length, 0);
  }
});

test('the whole page can read before any apply; current rows require no receipt and never renew one', async () => {
  const f = fixture();const first = await f.prepare('users'), second = await f.prepare('publicProfiles');
  assert.equal(first.kind, 'adopt');assert.equal(second.kind, 'adopt');assert.equal(f.writes.length, 0);
  first.apply();f.commit();const receipt = [...f.rows.entries()].find(([path]) => path.startsWith('serverOperations/'));
  const original = receipt[1];const row = await f.prepare('users', {now: Timestamp.fromMillis(base.toMillis() + 8 * day)});
  assert.equal(row.kind, 'current');row.apply();assert.equal(f.writes.length, 0);assert.equal(f.rows.get(receipt[0]), original);
});

test('canonical mismatch, profile/avatar corruption, mixed versions and foreign/extra claims stop without repair', async () => {
  const changes = [f => {f.data(`users/${f.uid}`).nicknameLower = 'different';},
    f => {f.data(`publicProfiles/${f.uid}`).nickname = 'OtherReader';}, f => {f.data(`users/${f.uid}`).avatarId = 42;},
    f => {f.data(`publicProfiles/${f.uid}`).avatarBackgroundStart = 'gold';}, f => {f.data(`users/${f.uid}`).createdAt = 'invalid';},
    f => {f.data(`users/${f.uid}`).nicknameChangeCount = -1;}, f => {f.data(`users/${f.uid}`).nicknameNormalizationVersion = 'unknown';},
    f => {f.data(`users/${f.uid}`).nicknameNormalizationVersion = nicknameNormalizationVersion;},
    f => {f.data(`nicknames/${f.key}`).normalizationVersion = nicknameNormalizationVersion;},
    f => {f.data(`nicknames/${f.key}`).uid = 'foreign';}, f => {f.data(`nicknames/${f.key}`).nickname = 'OtherReader';},
    f => {f.data(`nicknames/${f.key}`).createdAt = null;}, f => {f.data(`nicknames/${f.key}`).extra = 'unknown';},
    f => f.rows.delete(`nicknames/${f.key}`), f => f.rows.delete(`publicProfiles/${f.uid}`),
    f => f.put('nicknames/extra', {uid: f.uid, nickname: 'Extra', nicknameLower: 'extra', createdAt: base})];
  for (const change of changes) {
    const f = fixture();change(f);const row = await f.prepare();assert.equal(row.kind, 'issue');assert.equal(row.writes, 0);
    assert.throws(row.apply, /row-issue/);assert.equal(f.writes.length, 0);
  }
});

test('expired operation keys, stale source and pre-existing receipt never restore a legacy namespace', async () => {
  const f = fixture();
  let row = await f.prepare('users', {operationKey: 'legacy'});assert.equal(row.kind, 'issue');
  row = await f.prepare('users', {now: Timestamp.fromMillis(base.toMillis() + 7 * day)});assert.equal(row.kind, 'issue');
  const source = f.snapshot(`users/${f.uid}`);f.rows.get(source.ref.path).updateTime = base;
  row = await f.prepare('users', {source});assert.equal(row.reason, 'source-changed');
  const stamp = f.snapshot(`users/${f.uid}`).createTime;
  const id = createHash('sha256').update(JSON.stringify(['adoptNicknameNamespace', planDigest, f.uid, stamp.seconds, stamp.nanoseconds])).digest('hex');
  f.put(`serverOperations/${id}`, {action: 'adoptNicknameNamespace', createdAt: base, keyVersion: 1, expiresAt: Timestamp.fromMillis(base.toMillis() + 7 * day)});
  row = await f.prepare();assert.equal(row.reason, 'receipt-with-legacy-state');assert.equal(f.writes.length, 0);
});

test('pending deletion retains an exact original trio before jobs exist and after masking, without adopting versions', async () => {
  for (const jobs of [false, true]) for (const masked of [false, true]) {
    const f = fixture();retained(f, {jobs});if (!masked) f.put(`publicProfiles/${f.uid}`, {nickname: f.name, ...avatar});
    for (const collection of ['users', 'publicProfiles', 'nicknames']) {
      const row = await f.prepare(collection);assert.equal(row.kind, 'retained');assert.equal(row.writes, 0);row.apply();
    }
    assert.equal(f.writes.length, 0);
  }
});

test('held claim survives a passed deadline and missing private profile with its exact retained checkpoint', async () => {
  const f = fixture();const {common, mainRef, purgeRef} = retained(f, {userAbsent: true, pastDue: true});
  for (const collection of ['publicProfiles', 'nicknames']) assert.equal((await f.prepare(collection)).kind, 'retained');
  f.rows.delete(mainRef.path);assert.equal((await f.prepare('nicknames')).kind, 'issue');
  f.put(purgeRef.path, {...common, schemaVersion: 1, phase: 'purging', reservationKey: f.key});
  assert.equal((await f.prepare('nicknames')).kind, 'retained');assert.equal(f.writes.length, 0);
});

test('changed retention, request incarnation, checkpoints, versions and orphan ownership fail closed', async () => {
  const changes = [f => {f.data(`accountDeletionRequests/${f.uid}`).userId = 'foreign';},
    (f, r) => {f.data(r.mainRef.path).retainUntil = Timestamp.fromMillis(r.common.retainUntil.toMillis() + day);},
    (f, r) => {f.data(r.mainRef.path).reservationKey = 'different';},
    (f, r) => {f.data(r.mainRef.path).reservationNormalizationVersion = nicknameNormalizationVersion;},
    (f, r) => {f.data(r.mainRef.path).phase = 'unknown';},
    (f, r) => {f.data(r.purgeRef.path).requestCreateTime = base;},
    (f, r) => {f.data(r.purgeRef.path).reservationNormalizationVersion = nicknameNormalizationVersion;},
    f => f.rows.delete(`accountDeletionRequests/${f.uid}`), f => {f.data(`publicProfiles/${f.uid}`).nickname = f.name;}];
  for (const change of changes) {
    const f = fixture(), r = retained(f, {userAbsent: true});change(f, r);
    const row = await f.prepare('nicknames');assert.equal(row.kind, 'issue');assert.equal(f.writes.length, 0);
  }
});

test('final anonymous purge markers are empty without deleted request/jobs and unknown extras are not identities', async () => {
  for (const privateMarker of [false, true]) {
    const f = fixture();f.rows.delete(`nicknames/${f.key}`);f.rows.delete(`users/${f.uid}`);
    if (privateMarker) f.put(`users/${f.uid}`, {schemaVersion: 1, accountStatus: 'deleted'});
    f.put(`publicProfiles/${f.uid}`, {schemaVersion: 1, accountStatus: 'deleted'});
    assert.equal((await f.prepare('publicProfiles')).kind, 'empty');
    if (privateMarker) assert.equal((await f.prepare('users')).kind, 'empty');
    f.data(`publicProfiles/${f.uid}`).nickname = 'UnknownReader';assert.equal((await f.prepare('publicProfiles')).kind, 'issue');assert.equal(f.writes.length, 0);
  }
});

test('incomplete cancellation markers require the original matching proof and absence of owned identity/content', async () => {
  const f = fixture(), r = retained(f, {userAbsent: true});f.rows.delete(`nicknames/${f.key}`);
  const proof = {schemaVersion: 1, profileAbsent: true, authCreatedAtMillis: r.identity.requestCreateTime.toMillis() - day};
  f.data(`accountDeletionRequests/${f.uid}`).registrationCancellation = proof;
  f.put(r.mainRef.path, {...r.common, schemaVersion: 6, phase: 'registration-closed', registrationCancellation: proof,
    attempts: 1, privateDeletedCount: 0, privatePreferencesDisabled: true, registrationClosedAt: r.common.createdAt,
    leaseToken: null, leaseUntil: null, nextAttemptAt: null, retentionPurgeEnabled: true});
  f.data(r.purgeRef.path).registrationCancellation = proof;
  assert.equal((await f.prepare('publicProfiles')).kind, 'empty');
  f.put(`shouts/forbidden`, {authorId: f.uid});assert.equal((await f.prepare('publicProfiles')).kind, 'issue');f.rows.delete('shouts/forbidden');
  f.data(r.purgeRef.path).registrationCancellation = {...proof, authCreatedAtMillis: proof.authCreatedAtMillis + 1};
  assert.equal((await f.prepare('publicProfiles')).kind, 'issue');assert.equal(f.writes.length, 0);
});

test('invalid selectors and cross-project snapshots cannot prepare any mutation', async () => {
  const f = fixture();
  for (const extra of [{collection: 'other'}, {planDigest: 'not-a-digest'}, {now: new Date()},
    {source: {...f.snapshot(`users/${f.uid}`), ref: {...f.snapshot(`users/${f.uid}`).ref, firestore: {projectId: 'foreign'}}}}]) {
    await assert.rejects(f.prepare('users', extra), /row-options/);
  }
  assert.equal(f.reads.length, 0);assert.equal(f.writes.length, 0);
});
