import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDocFromCache, getDocFromServer, deleteDoc, collection, query, where, limit, limitToLast, orderBy, getDocs, getDocsFromServer, onSnapshot, Timestamp, serverTimestamp, disableNetwork, enableNetwork, runTransaction, writeBatch } from 'firebase/firestore';
import { archiveLegalRulesCandidate } from './archive_legal_candidate.mjs';
import { archiveReleaseConfiguration } from '../archive_dev_release.mjs';
import { branchPremiumRulesCandidate } from './business_branch_premium_candidate.mjs';
import { nicknameRulesCandidate } from './nickname_candidate.mjs';

for (const phase of ['active', 'rollback', 'capture']) {
  test(`public source visibility follows parent ownership and deletion fence (${phase})`, async () => {
    assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
    const source = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
    const config = JSON.parse(readFileSync(new URL('../../config/dev.json', import.meta.url), 'utf8'));
    const { rules, profile } = archiveReleaseConfiguration(config, source, phase);
    const env = await initializeTestEnvironment({ projectId: 'shoutout-rules-test', firestore: { host: '127.0.0.1', port: 8080, rules } });
    const nonce = randomUUID(), owner = `source-owner-${nonce}`, reader = `source-reader-${nonce}`, admin = `source-admin-${nonce}`;
    const root = `shouts/${nonce}`, paths = new Set(), now = Date.now();
    const body = { authorId: owner, status: 'active', publicUntil: Timestamp.fromMillis(now + 86400000),
      expiresAt: Timestamp.fromMillis(now + 86400000), historyUntil: Timestamp.fromMillis(now + 8 * 86400000) };
    const add = async (path, data) => {
      paths.add(path); await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), path), data));
    };
    const remove = path => env.withSecurityRulesDisabled(c => deleteDoc(doc(c.firestore(), path)));
    const client = uid => env.authenticatedContext(uid, { email: 'synthetic@example.test', email_verified: true }).firestore();
    const publicReads = db => [
      () => getDocFromServer(doc(db, root)),
      () => getDocFromServer(doc(db, `${root}/comments/c00`)),
      // The detail's actual first/focused and last-page query shapes.
      () => getDocs(query(collection(db, `${root}/comments`), orderBy('createdAt'), limit(50))),
      () => getDocs(query(collection(db, `${root}/comments`), orderBy('createdAt'), limitToLast(50))),
    ];
    const checkPublic = async (db, allowed) => {
      for (const [index, read] of publicReads(db).entries()) {
        try { await (allowed ? assertSucceeds(read()) : assertFails(read())); }
        catch (error) { throw new Error(`Public read ${index}, expected allowed=${allowed}`, { cause: error }); }
      }
    };
    try {
      for (const [uid, level] of [[owner, 1], [reader, 1], [admin, 5]]) {
        await add(`users/${uid}`, { nickname: 'Synthetic actor' });
        await add(`users/${uid}/legal/acceptance_2026_11_27`, {});
        await add(`accountRoles/${uid}`, { level });
      }
      await add(root, body);
      for (let i = 0; i < 50; i++) await add(`${root}/comments/c${String(i).padStart(2, '0')}`, {
        authorId: i === 0 ? reader : `comment-author-${i}-${nonce}`, text: 'Synthetic public comment', createdAt: Timestamp.fromMillis(now + i),
      });
      await add(`${root}/privateReplies/reply`, { authorId: reader, recipientId: owner, text: 'Participant-only reply' });
      const r = client(reader), o = client(owner), a = client(admin), anon = env.unauthenticatedContext().firestore();
      await checkPublic(r, true);
      assert.equal((await getDocs(query(collection(r, `${root}/comments`), orderBy('createdAt'), limitToLast(50)))).size, 50);
      await checkPublic(anon, false);
      await assertFails(getDocs(query(collection(r, `${root}/comments`), limit(51))));
      await assertFails(setDoc(doc(r, root), { ...body, authorId: reader }));
      await assertFails(setDoc(doc(r, `${root}/comments/c00`), { authorId: reader, text: 'Hijack' }));
      if (profile.reader) {
        const fromNotification = () => runTransaction(r, async tx => {
          const parent = await tx.get(doc(r, root));
          const comment = await tx.get(doc(r, `${root}/comments/c00`));
          return parent.exists() && comment.exists();
        }, { maxAttempts: 1 });
        assert.equal(await assertSucceeds(fromNotification()), true);
        // The server clock can cross publicUntil before status is changed.
        // A public comment is governed by the parent even if its own author is the reader.
        const ended = Timestamp.fromMillis(now - 86400000);
        for (const status of ['active', 'expired']) {
          await add(root, { ...body, status, publicUntil: ended, expiresAt: ended,
            historyUntil: Timestamp.fromMillis(now + 6 * 86400000) });
          await checkPublic(r, false);
          await checkPublic(a, false);
          await checkPublic(o, true);
          await assertSucceeds(getDocFromServer(doc(r, `${root}/privateReplies/reply`)));
          await assertFails(getDocFromServer(doc(a, `${root}/privateReplies/reply`)));
        }
        // A new connection and a reconnected client must both reject a
        // deadline equal to the last commit. Emulator 1.22 keeps request.time
        // fixed for a previously opened Listen RPC (MVP-21, local-fix).
        await add(root, { ...body, publicUntil: serverTimestamp() });
        // Same connected SDK instance, before any reconnect. A transaction
        // evaluates a new request rather than reusing the old Listen time.
        await assertFails(fromNotification());
        await assertFails(runTransaction(r, tx => tx.get(doc(r, `${root}/comments/c00`)), { maxAttempts: 1 }));
        await checkPublic(client(reader), false);
        await disableNetwork(r);
        await enableNetwork(r);
        await checkPublic(r, false);
        await checkPublic(o, true);
        // A shorter public lifetime, an invalid timestamp or an inconsistent status
        // must never grant the longer author history to other readers.
        const { publicUntil, ...withoutEnd } = body;
        for (const [label, row] of Object.entries({
          missing: withoutEnd, malformed: { ...body, publicUntil: 'invalid' },
          elapsedPublic: { ...body, publicUntil: ended }, elapsedExpiry: { ...body, expiresAt: ended },
          expired: { ...body, status: 'expired' }, invalid: { ...body, status: 'invalid' },
          purged: { ...body, publicUntil, contentPurged: true },
        })) {
          await add(root, row);
          for (const path of [root, `${root}/comments/c00`]) {
            try { await assertFails(getDocFromServer(doc(r, path))); }
            catch (error) { throw new Error(`Expected denial for ${label} on ${path}`, { cause: error }); }
          }
        }
      }
      await add(root, { ...body, status: 'deleted' });
      await checkPublic(r, !profile.reader);
      await checkPublic(a, !profile.reader); // Staff uses the audited archive API, not a public-source bypass.
      await checkPublic(o, true); // Own seven-day read-only history remains available.
      await assertSucceeds(getDocFromServer(doc(r, `${root}/privateReplies/reply`)));
      await assertSucceeds(getDocs(query(collection(r, `${root}/privateReplies`), where('authorId', '==', reader), limit(50))));
      await assertFails(getDocFromServer(doc(a, `${root}/privateReplies/reply`)));
      for (const status of ['active', 'expired', 'deleted']) {
        await add(root, { ...body, status });
        await add(`accountDeletionRequests/${owner}`, { userId: owner, status: 'pending' });
        await checkPublic(r, !profile.reader);
        // A pending parent author does not revoke an existing private participant.
        await assertSucceeds(getDocFromServer(doc(r, `${root}/privateReplies/reply`)));
        await remove(`accountDeletionRequests/${owner}`);
        await add(`publicProfiles/${owner}`, { accountStatus: 'deleted' });
        await checkPublic(r, !profile.reader);
        await remove(`publicProfiles/${owner}`);
      }
      await add(root, body);
      await add(`publicProfiles/${owner}`, { accountStatus: 'active' });
      await checkPublic(r, true);
      await remove(`publicProfiles/${owner}`); // Missing legacy public profile is still permitted.
      await checkPublic(r, true);
      for (const historyUntil of [Timestamp.fromMillis(1), Timestamp.fromMillis(Date.now()), 'invalid']) {
        await add(root, { ...body, historyUntil });
        await checkPublic(client(owner), !profile.reader);
        const privateRead = getDocFromServer(doc(client(reader), `${root}/privateReplies/reply`));
        await (profile.reader ? assertFails(privateRead) : assertSucceeds(privateRead));
      }
      await remove(root);
      for (const read of publicReads(r).slice(1)) await (profile.reader ? assertFails(read()) : assertSucceeds(read()));
      if (profile.reader) await assertFails(getDocs(query(collection(r, 'shouts'), where('authorId', '==', owner), limit(50))));
      for (const archive of [`contentLifecycleArchive/${nonce}`, `contentLifecycleThreads/${nonce}`]) {
        await assertFails(getDocFromServer(doc(a, archive)));
        await assertFails(setDoc(doc(a, archive), { forbidden: true }));
      }
    } finally {
      await env.withSecurityRulesDisabled(async c => { for (const path of [...paths].reverse()) await deleteDoc(doc(c.firestore(), path)); });
      await env.cleanup();
    }
  });
}

test('natural expiry of an open detail separates cache, server reads and participant access', async t => {
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
  const source = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  const config = JSON.parse(readFileSync(new URL('../../config/dev.json', import.meta.url), 'utf8'));
  const rules = nicknameRulesCandidate(branchPremiumRulesCandidate(config, source), true);
  const env = await initializeTestEnvironment({ projectId: 'shoutout-rules-test', firestore: { host: '127.0.0.1', port: 8080, rules } });
  const id = randomUUID(), root = `shouts/${id}`, comment = `${root}/comments/c`, reply = `${root}/privateReplies/p`;
  const unseen = `shouts/unseen-${id}`;
  const owner = `owner-${id}`, reader = `reader-${id}`, outsider = `outsider-${id}`;
  const client = uid => env.authenticatedContext(uid, { email: 'synthetic@example.test', email_verified: true }).firestore();
  const paths = [];
  const seed = rows => env.withSecurityRulesDisabled(async context => {
    const db = context.firestore(), batch = writeBatch(db);
    for (const [path, data] of rows) {
      paths.push(path);
      batch.set(doc(db, path), data);
    }
    await batch.commit();
  });
  const denied = { shout: false, comment: false, page: false };
  const readable = { shout: true, comment: true, page: true };
  async function canRead(request, text) {
    try {
      const snap = await request;
      assert.equal(snap.metadata.fromCache, false);
      assert.equal((snap.docs ? snap.docs[0] : snap).get('text'), text);
      return true;
    } catch (error) {
      if (error.code !== 'permission-denied') throw error;
      return false;
    }
  }
  // Keep the detail's last page open, but probe different targets. Attaching
  // another observer to an existing query could reuse its previous snapshot.
  const publicReads = async db => ({
    shout: await canRead(getDocFromServer(doc(db, root)), 'Public body'),
    comment: await canRead(getDocFromServer(doc(db, comment)), 'Public comment'),
    page: await canRead(getDocsFromServer(query(collection(db, `${root}/comments`), orderBy('createdAt'), limit(50))), 'Public comment'),
  });
  const transaction = (db, path) => runTransaction(db, tx => tx.get(doc(db, path)), { maxAttempts: 1 });
  let stop;
  try {
    await seed([owner, reader, outsider].flatMap(uid => [
      [`users/${uid}`, { nickname: 'Synthetic account' }],
      [`users/${uid}/legal/acceptance_2026_11_27`, {}],
      [`accountRoles/${uid}`, { level: 1 }],
    ]));
    const open = client(reader);
    // Warm up the rules before starting the short, real-time window.
    await getDocFromServer(doc(open, `users/${reader}`));
    const end = Date.now() + 5000, deadline = Timestamp.fromMillis(end);
    await seed([
      [root, { authorId: owner, status: 'active', text: 'Public body', publicUntil: deadline, expiresAt: deadline,
        historyUntil: Timestamp.fromMillis(end + 7 * 86400000) }],
      [unseen, { authorId: owner, status: 'active', text: 'Not previously requested', publicUntil: deadline,
        expiresAt: deadline, historyUntil: Timestamp.fromMillis(end + 7 * 86400000) }],
      [comment, { authorId: reader, text: 'Public comment', createdAt: Timestamp.now() }],
      [reply, { authorId: reader, recipientId: owner, text: 'Private reply' }],
    ]);
    // No writes from here until teardown. Silence on a listener proves neither
    // permission nor denial, so all checks below request explicit reads.
    const first = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Initial detail snapshot timed out')), 10000);
      stop = onSnapshot(query(collection(open, `${root}/comments`), orderBy('createdAt'), limitToLast(50)),
        { includeMetadataChanges: true }, snap => {
          if (snap.metadata.fromCache) return;
          clearTimeout(timer);
          resolve(snap);
        }, error => { clearTimeout(timer); reject(error); });
    });
    assert.equal(first.docs[0].get('text'), 'Public comment');
    assert.deepEqual(await publicReads(open), readable);
    assert.equal(await canRead(transaction(open, root), 'Public body'), true);
    assert.ok(Date.now() < end, 'All pre-expiry reads must complete before the deadline');
    await new Promise(resolve => setTimeout(resolve, end - Date.now() + 100));
    const cached = await getDocFromCache(doc(open, comment));
    assert.equal(cached.metadata.fromCache, true);
    assert.equal(cached.get('text'), 'Public comment');
    // An untouched second document distinguishes reuse of a connection from
    // reuse of the first document's cached response. No prior reader lookup.
    await assert.rejects(getDocFromCache(doc(open, unseen)), { code: 'unavailable' });
    const original = await publicReads(open);
    const firstLookup = await canRead(getDocFromServer(doc(open, unseen)), 'Not previously requested');
    assert.deepEqual(original, firstLookup ? readable : denied, 'Mixed result on the original Listen connection');
    t.diagnostic(firstLookup
      ? 'MVP-21 OPEN: original Listen returned 3/3 expired texts and an uncached Shout. Verify separately in DEV.'
      : 'Original Listen denied all expired reads in the emulator. Verify separately in DEV.');

    // Mandatory checks are independent of the original Listen observation.
    assert.equal(await canRead(transaction(open, root), 'Public body'), false);
    assert.equal(await canRead(transaction(open, comment), 'Public comment'), false);
    const fresh = client(reader);
    assert.deepEqual(await publicReads(fresh), denied);
    assert.equal(await canRead(getDocFromServer(doc(fresh, unseen)), 'Not previously requested'), false);
    stop();
    stop = undefined;
    await disableNetwork(open);
    await enableNetwork(open);
    assert.deepEqual(await publicReads(open), denied);
    const author = client(owner);
    assert.deepEqual(await publicReads(author), readable);
    for (const db of [author, open]) assert.equal(await canRead(getDocFromServer(doc(db, reply)), 'Private reply'), true);
    assert.equal(await canRead(getDocFromServer(doc(client(outsider), reply)), 'Private reply'), false);
  } finally {
    stop?.();
    await env.withSecurityRulesDisabled(async context => {
      const db = context.firestore(), batch = writeBatch(db);
      for (const path of paths) batch.delete(doc(db, path));
      await batch.commit();
    });
    await env.cleanup();
  }
});

for (const transition of ['account deletion', 'expiry']) {
  test(`an open detail denies subsequent source events after ${transition}`, () => checkOpenDetail(transition));
}

async function checkOpenDetail(transition) {
  const source = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  const config = JSON.parse(readFileSync(new URL('../../config/dev.json', import.meta.url), 'utf8'));
  const env = await initializeTestEnvironment({ projectId: 'shoutout-rules-test', firestore: {
    host: '127.0.0.1', port: 8080, rules: archiveReleaseConfiguration(config, source, 'active').rules,
  } });
  const nonce = randomUUID(), uid = `listener-${nonce}`, owner = `author-${nonce}`, root = `shouts/${nonce}`, paths = [];
  const add = async (path, data) => { paths.push(path); await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), path), data)); };
  let stop;
  try {
    await add(`users/${uid}`, { nickname: 'Synthetic' });
    await add(`users/${uid}/legal/acceptance_2026_11_27`, {});
    const body = { authorId: owner, status: 'active', publicUntil: Timestamp.fromMillis(Date.now() + 3600000),
      expiresAt: Timestamp.fromMillis(Date.now() + 3600000), historyUntil: Timestamp.fromMillis(Date.now() + 86400000) };
    await add(root, body);
    await add(`${root}/comments/comment`, { authorId: owner, text: 'Synthetic', createdAt: Timestamp.now() });
    const db = env.authenticatedContext(uid, { email: 'synthetic@example.test', email_verified: true }).firestore();
    let first;
    const loaded = new Promise(resolve => { first = resolve; });
    let fail;
    const denied = new Promise(resolve => { fail = resolve; });
    stop = onSnapshot(query(collection(db, `${root}/comments`), orderBy('createdAt'), limitToLast(50)),
      snapshot => { if (!snapshot.metadata.fromCache) first(snapshot.size); }, error => fail(error.code));
    const within = promise => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Listener transition timed out')), 10000);
      promise.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
    });
    assert.equal(await within(loaded), 1);
    if (transition === 'expiry') await add(root, { ...body, publicUntil: Timestamp.fromMillis(body.publicUntil.toMillis() - 7200000) });
    else await add(`accountDeletionRequests/${owner}`, { userId: owner, status: 'pending' });
    // Trigger a real source event too: the emulator does not reliably
    // re-evaluate active targets on a dependent document's change alone.
    await add(`${root}/comments/comment`, { authorId: owner, text: 'Unavailable update', createdAt: Timestamp.now() });
    assert.equal(await within(denied), 'permission-denied');
  } finally {
    stop?.();
    await env.withSecurityRulesDisabled(async c => { for (const path of paths.reverse()) await deleteDoc(doc(c.firestore(), path)); });
    await env.cleanup();
  }
}

test('inactive lifecycle preserves reads; the candidate gate denies every expired source and all direct archive access', async () => {
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
  const source = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  const needle = 'return false; // content-lifecycle-gate: local preparation only';
  assert(source.includes(needle));
  for (const [active, disclosed] of [[false, false], [true, false], [false, true], [true, true]]) {
    const config = JSON.parse(readFileSync(new URL('../../config/dev.json', import.meta.url), 'utf8'));
    const candidate = disclosed ? archiveReleaseConfiguration(config, source, active ? 'active' : 'capture').rules :
      active ? source.replace(needle, 'return true; // local candidate') : source;
    const env = await initializeTestEnvironment({ projectId: 'shoutout-rules-test', firestore: {
      host: '127.0.0.1', port: 8080, rules: candidate,
    } });
    const nonce = randomUUID(), uid = `life-${nonce}`, root = `shouts/${nonce}`, paths = [];
    const add = async (path, data) => {
      paths.push(path); await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), path), data));
    };
    try {
      await add(`users/${uid}`, { nickname: 'Synthetic rules actor' });
      await add(`users/${uid}/legal/${disclosed ? 'acceptance_2026_11_27' : 'acceptance_2026_07_25'}`, {});
      await add(`accountRoles/${uid}`, { level: 6, role: 'owner' });
      await add(root, { authorId: uid, status: 'deleted', text: 'Synthetic retained source', historyUntil: Timestamp.fromMillis(Date.now() + 3600000) });
      await add(`${root}/comments/comment`, { authorId: uid, text: 'Synthetic comment' });
      await add(`${root}/privateReplies/private`, { authorId: 'foreign', recipientId: uid, text: 'Synthetic private reply' });
      const client = env.authenticatedContext(uid, { email: 'synthetic@example.test', email_verified: true }).firestore();
      const reads = [root, `${root}/comments/comment`, `${root}/privateReplies/private`];
      if (!active) assert.equal((await getDocFromServer(doc(client, `shouts/missing-${nonce}`))).exists(), false);
      for (const path of reads) await assertSucceeds(getDocFromServer(doc(client, path)));
      await assertSucceeds(getDocs(query(collection(client, `${root}/comments`), limit(50))));
      await assertSucceeds(getDocs(query(collection(client, `${root}/privateReplies`), where('recipientId', '==', uid), limit(50))));
      if (active) {
        await assertFails(getDocs(query(collection(client, 'shouts'), where('authorId', '==', uid), limit(50))));
        await assertFails(getDocs(query(collection(client, 'shouts'), where('authorId', '==', uid), where('historyUntil', '>', Timestamp.fromMillis(Date.now() + 60000)), limit(50))));
        await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), root), { authorId: 'foreign', status: 'deleted', historyUntil: Timestamp.fromMillis(Date.now() + 3600000) }));
        await assertFails(getDocFromServer(doc(client, root)));
        await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), root), { authorId: 'foreign', status: 'active',
          publicUntil: Timestamp.fromMillis(Date.now() + 60000), expiresAt: Timestamp.fromMillis(Date.now() + 60000),
          historyUntil: Timestamp.fromMillis(Date.now() + 3600000) }));
        await assertSucceeds(getDocFromServer(doc(client, root)));
      }
      await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), root), { authorId: uid, historyUntil: Timestamp.fromMillis(1) }));
      for (const path of reads) {
        const operation = getDocFromServer(doc(client, path));
        if (active) await assertFails(operation).catch(error => { throw new Error(`Expired source was readable: ${path}`, { cause: error }); });
        else await assertSucceeds(operation);
      }
      const comments = getDocs(query(collection(client, `${root}/comments`), limit(50)));
      if (active) await assertFails(comments); else await assertSucceeds(comments);
      for (const archive of [`contentLifecycleArchive/${nonce}`, `contentLifecycleThreads/${nonce}`,
        'contentLifecycleControl/current', `contentLifecycleJobs/${nonce}`, `contentLifecycleArchive/${nonce}/accessAudits/audit`]) {
        await assertFails(getDocFromServer(doc(client, archive)));
        await assertFails(setDoc(doc(client, archive), { forbidden: true }));
      }
    } finally {
      await env.withSecurityRulesDisabled(async c => { for (const path of paths.reverse()) await deleteDoc(doc(c.firestore(), path)); });
      await env.cleanup();
    }
  }
});

test('independent legal version candidate preserves ownership and immutable acceptance without activating archive reads', async () => {
  const source = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  assert.equal(archiveLegalRulesCandidate(source, {}), source);
  assert.throws(() => archiveLegalRulesCandidate(source, { archiveDisclosureEnabled: true, version: '2099-02-31' }));
  assert.throws(() => archiveLegalRulesCandidate(source + "\n// '2026-07-25'", { archiveDisclosureEnabled: true, version: '2099-01-01' }));
  for (const prepared of [false, true]) {
    const version = prepared ? '2099-01-01' : '2026-07-25', acceptance = 'acceptance_' + version.replaceAll('-', '_');
    const rules = archiveLegalRulesCandidate(source, prepared ? { archiveDisclosureEnabled: true, version } : {});
    const env = await initializeTestEnvironment({ projectId: 'shoutout-rules-test', firestore: { host: '127.0.0.1', port: 8080, rules } });
    const uid = 'legal-' + randomUUID(), userPath = `users/${uid}`, legalPath = `${userPath}/legal/${acceptance}`;
    try {
      await env.withSecurityRulesDisabled(async c => { await setDoc(doc(c.firestore(), userPath), { nickname: 'Synthetic' }); });
      const client = env.authenticatedContext(uid, { email: 'synthetic@example.cz', email_verified: true }).firestore();
      const other = env.authenticatedContext('other-' + uid, { email: 'other@example.cz', email_verified: true }).firestore();
      const body = { termsVersion: version, privacyVersion: version, communityRulesVersion: version, ageConfirmed: true, acceptedAt: serverTimestamp(), acceptedLanguage: 'cs' };
      await assertFails(getDocFromServer(doc(client, `rateLimits/${uid}/actions/shout`)));
      const missing = { ...body }; delete missing.ageConfirmed;
      for (const bad of [missing, { ...body, ageConfirmed: false }, { ...body, extra: 'role escalation' }, { ...body, privacyVersion: 'invalid' },
        { ...body, acceptedAt: Timestamp.fromMillis(1) }, { ...body, acceptedLanguage: 'xx' }]) await assertFails(setDoc(doc(client, legalPath), bad));
      await assertFails(setDoc(doc(other, legalPath), body));
      await assertSucceeds(setDoc(doc(client, legalPath), body));
      await assertSucceeds(getDocFromServer(doc(client, `rateLimits/${uid}/actions/shout`)));
      await assertFails(setDoc(doc(client, legalPath), { ...body, acceptedLanguage: 'en' }));
      await assertFails(deleteDoc(doc(client, legalPath)));
      await assertFails(getDocFromServer(doc(other, legalPath)));
      await assertFails(setDoc(doc(client, `accountRoles/${uid}`), { level: 6 }));
      await assertFails(getDocFromServer(doc(client, 'archiveIdentityAccounts/private')));
      if (prepared) await assertFails(setDoc(doc(client, `${userPath}/legal/acceptance_2026_07_25`), { ...body, termsVersion: '2026-07-25', privacyVersion: '2026-07-25', communityRulesVersion: '2026-07-25' }));
    } finally {
      await env.withSecurityRulesDisabled(async c => { for (const path of [legalPath, userPath]) await deleteDoc(doc(c.firestore(), path)); });
      await env.cleanup();
    }
  }
});

test('contact bindings and archive access audits deny direct SDK reads, queries and writes for levels 1 through 6', async () => {
  const env = await initializeTestEnvironment({ projectId: 'shoutout-rules-test', firestore: {
    host: '127.0.0.1', port: 8080, rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'),
  } });
  const uid = 'identity-rules-' + randomUUID(), roots = [];
  try {
    for (const level of [1, 2, 3, 4, 5, 6]) {
      await env.withSecurityRulesDisabled(async c => {
        await setDoc(doc(c.firestore(), `users/${uid}`), { nickname: 'Synthetic' });
        await setDoc(doc(c.firestore(), `accountRoles/${uid}`), { level });
        await setDoc(doc(c.firestore(), `users/${uid}/legal/acceptance_2026_07_25`), {});
      });
      const client = env.authenticatedContext(uid, { email: 'synthetic@example.cz', email_verified: true }).firestore();
      for (const path of [`archiveIdentityAccounts/${uid}`, `archiveIdentityBindings/${uid}`, `archiveIdentityCurrent/${uid}`, `archiveIdentityAccess/${uid}/accessAudits/request`]) {
        roots.push(path);
        await assertFails(getDocFromServer(doc(client, path)));
        await assertFails(setDoc(doc(client, path), { userId: uid }));
        await assertFails(deleteDoc(doc(client, path)));
      }
      for (const name of ['archiveIdentityAccounts', 'archiveIdentityBindings']) await assertFails(getDocs(query(collection(client, name), limit(50))));
    }
  } finally {
    await env.withSecurityRulesDisabled(async c => {
      for (const path of [...new Set([...roots, `users/${uid}/legal/acceptance_2026_07_25`, `users/${uid}`, `accountRoles/${uid}`])]) await deleteDoc(doc(c.firestore(), path));
    });
    await env.cleanup();
  }
});
