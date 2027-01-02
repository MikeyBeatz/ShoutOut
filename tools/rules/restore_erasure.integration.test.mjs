// Synthetic drill only. No CLI, export files, cloud accounts or deployable importer.
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {assertFails, initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {collection, doc, getDocFromServer, getDocsFromServer, runTransaction,
  setDoc, writeBatch} from 'firebase/firestore';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Fixture format deliberately supports JSON fields only. An independent
// manifest pins the backup and the complete set of later decisions.
// Everything remains in a denied namespace until one atomic publication.
async function reconcile(db, root, manifest, {interrupt = false} = {}) {
  const snapshot = doc(root, 'staging/snapshot');
  const decisions = doc(root, 'staging/decisions');
  return runTransaction(db, async tx => {
    const backup = (await tx.get(snapshot)).data()?.copy;
    const journal = (await tx.get(decisions)).data()?.copy;
    assert(backup && digest(backup) === manifest.backup, 'backup mismatch');
    assert(journal && digest(journal) === manifest.journal, 'incomplete decisions');
    const {profiles, sequence} = JSON.parse(backup);
    const events = JSON.parse(journal);
    const allowed = new Map(profiles.map(p => [p.uid, p]));
    assert.equal(allowed.size, profiles.length, 'duplicate identity');
    let cursor = sequence;
    for (const event of events) {
      assert.equal(event.sequence, ++cursor, 'gap');
      const p = allowed.get(event.uid);
      assert(p && p.incarnation === event.incarnation, 'identity mismatch');
      switch (event.kind) {
        case 'erase':
        case 'restrict':
          allowed.delete(event.uid);
          break;
        case 'correct':
          p.nickname = event.nickname;
          break;
        default: throw Error('unsupported decision');
      }
    }
    assert.equal(cursor, manifest.through, 'stale journal');
    const receipt = doc(root, 'staging/receipt');
    const prior = (await tx.get(receipt)).data();
    const writes = [];
    for (const {uid} of profiles) {
      const ref = doc(db, 'publicProfiles', uid);
      const current = await tx.get(ref);
      const p = allowed.get(uid);
      const visible = p && {userId:uid, nickname:p.nickname};
      if (prior) {
        assert.deepEqual(prior, manifest, 'different restore');
        assert.deepEqual(current.data(), visible, 'target changed');
      } else {
        assert(!current.exists(), 'occupied destination');
        if (p) writes.push([ref, visible]);
      }
    }
    if (prior) return 'already verified';
    for (const [ref, data] of writes) tx.set(ref, data);
    if (interrupt) throw Error('simulated stop');
    tx.set(receipt, manifest);
    return 'restored';
  });
}

test('quarantined Firestore restore replays later erasure, restriction and correction before publication', async t => {
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
  const env = await initializeTestEnvironment({
    projectId: 'shoutout-rules-test',
    firestore: {host:'127.0.0.1', port:8080, rules:readFileSync(new URL('../../firestore.rules', import.meta.url),'utf8')},
  });
  t.after(() => env.cleanup());
  const run = randomUUID();
  const ids = ['erased','restricted','corrected','other'].map(key => run + '-' + key);
  const viewer = 'reader-' + run;
  const client = env.authenticatedContext(viewer, {email_verified:true, email:'reader@example.invalid'}).firestore();
  const rootPath = 'restoreDrills/' + run;
  const read = path => getDocFromServer(doc(client, path));
  const result = () => Promise.all(ids.map(async id => (await read('publicProfiles/' + id)).data()));
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const root = doc(db, rootPath);
    const source = collection(root, 'source');
    const paths = ['users/' + viewer, 'users/' + viewer + '/legal/acceptance_2026_07_25',
      ...ids.map(id => 'publicProfiles/' + id), ...ids.map(id => rootPath + '/source/' + id),
      ...['snapshot','decisions','receipt'].map(id => rootPath + '/staging/' + id)];
    const stage = (key, copy) => setDoc(doc(root, 'staging/' + key), {copy});
    try {
      const seed = writeBatch(db);
      seed.set(doc(db,paths[0]), {nickname:'Reader'});
      seed.set(doc(db,paths[1]), {accepted:true});
      // Two identities share a synthetic address. Email is never a replay key.
      ids.forEach((uid,i) => seed.set(doc(source,uid), {
        uid, incarnation:i+1, nickname:'Old' + i, email:'same@example.invalid',
        privateReply:'never public', internalNote:'retained separately',
      }));
      await seed.commit();
      const profiles = (await getDocsFromServer(source)).docs.map(d=>d.data());
      assert.equal(profiles.length, ids.length);
      const backup = JSON.stringify({profiles,sequence:10});
      const events = [
        {sequence:11,uid:ids[0],incarnation:1,kind:'erase'},
        {sequence:12,uid:ids[1],incarnation:2,kind:'restrict'},
        {sequence:13,uid:ids[2],incarnation:3,kind:'correct',nickname:'Corrected'},
      ];
      const journal = JSON.stringify(events);
      const manifest = {backup:digest(backup),journal:digest(journal),through:13};
      const loss = writeBatch(db);
      ids.forEach(id => loss.delete(doc(source,id)));
      await loss.commit();
      assert.equal((await getDocsFromServer(source)).size, 0);
      await stage('snapshot', backup);
      await assertFails(read(rootPath + '/staging/snapshot'));
      await assert.rejects(reconcile(db,root,manifest), /incomplete decisions/);
      await stage('decisions', JSON.stringify(events.slice(0,2)));
      await assert.rejects(reconcile(db,root,manifest), /incomplete decisions/);
      for (const [broken,error] of [[events.slice(1), /gap/],
        [[{...events[0],incarnation:4}, ...events.slice(1)], /identity mismatch/]]) {
        const copy = JSON.stringify(broken);
        await stage('decisions', copy);
        await assert.rejects(reconcile(db,root,{...manifest,journal:digest(copy)}),error);
      }
      await stage('decisions',journal);
      await assertFails(read(rootPath + '/staging/decisions'));
      await assert.rejects(reconcile(db,root,{...manifest,through:14}), /stale journal/);
      await assert.rejects(reconcile(db,root,{...manifest,backup:digest('damaged')}), /backup mismatch/);
      await assert.rejects(reconcile(db,root,manifest,{interrupt:true}), /simulated stop/);
      assert.deepEqual(await result(), Array(4).fill(undefined));
      assert.equal(await reconcile(db,root,manifest),'restored');
      assert.equal(await reconcile(db,root,manifest),'already verified');
      assert.deepEqual(await result(), [undefined,undefined,
        {userId:ids[2],nickname:'Corrected'}, {userId:ids[3],nickname:'Old3'}]);
      await setDoc(doc(db,'publicProfiles',ids[3]),{nickname:'Newer'});
      await assert.rejects(reconcile(db,root,manifest), /target changed/);
      assert.deepEqual((await result())[3], {nickname:'Newer'});
    } finally {
      const cleanup = writeBatch(db);
      for (const path of paths) cleanup.delete(doc(db,path));
      await cleanup.commit();
      for (const path of paths) assert.equal((await getDocFromServer(doc(db,path))).exists(),false);
    }
  });
});
