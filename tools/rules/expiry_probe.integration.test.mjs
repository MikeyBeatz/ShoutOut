import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import * as firestore from 'firebase/firestore';
import { buildExpiryProbe } from '../expiry_client_probe.mjs';
import { branchPremiumRulesCandidate } from './business_branch_premium_candidate.mjs';
import { nicknameRulesCandidate } from './nickname_candidate.mjs';

test('generated expiry console probe reads the open fixture and checks expired targets on a fresh SDK client', async () => {
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
  const source = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  const config = JSON.parse(readFileSync(new URL('../../config/dev.json', import.meta.url), 'utf8'));
  const rules = nicknameRulesCandidate(branchPremiumRulesCandidate(config, source), true);
  const env = await initializeTestEnvironment({
    projectId: 'shoutout-rules-test', firestore: { host: '127.0.0.1', port: 8080, rules },
  });
  const id = () => randomBytes(32).toString('hex');
  const plan = { readerId: id(), authorId: id(), shoutA: id(), shoutB: id(), commentId: id(), replyId: id() };
  const { readerId, authorId, shoutA, shoutB, commentId, replyId } = plan;
  const paths = new Set();
  const seed = rows => env.withSecurityRulesDisabled(async context => {
    const db = context.firestore(), batch = firestore.writeBatch(db);
    for (const [path, data] of rows) {
      paths.add(path);
      batch.set(firestore.doc(db, path), data);
    }
    await batch.commit();
  });
  const roots = end => [shoutA, shoutB].map(key => {
    const deadline = firestore.Timestamp.fromMillis(end);
    return ['shouts/' + key, { authorId, status: 'active', publicUntil: deadline, expiresAt: deadline,
      historyUntil: firestore.Timestamp.fromMillis(end + 7 * 86400000), text: 'Synthetic root' }];
  });

  // Only the browser shell is simulated. All listeners, queries, cache reads and
  // transactions run through the modular SDK on a new authenticated emulator client.
  async function run(phase, expiresAtMs) {
    const db = env.authenticatedContext(readerId, { email: 'reader@example.test', email_verified: true }).firestore();
    const { projectId, appId } = config.firebase;
    const user = { uid: readerId, emailVerified: true }, window = new EventTarget(), logs = [];
    await runInNewContext(buildExpiryProbe({ ...plan, expiresAtMs, phase }), {
      window, document: Object.assign(new EventTarget(), { visibilityState: 'visible' }),
      navigator: { onLine: true }, location: { origin: 'https://shoutout-dev-46c81.web.app' },
      performance: { now: () => performance.now(), timeOrigin: Date.now(), getEntriesByType: () => [{ type: 'reload' }] },
      setTimeout, clearTimeout,
      firebase_core: { getApps: () => [{ name: '[DEFAULT]', options: { projectId, appId } }] },
      firebase_auth: {
        getAuth: () => ({ currentUser: user }),
        onAuthStateChanged(_auth, next) { next(user); return () => {}; },
      },
      firebase_firestore: { ...firestore, getFirestore: () => db },
      console: { log(line) {
        logs.push(line);
        // The natural transition is covered by content_lifecycle.integration.
        // End this page immediately after its real pre-expiry checks finish.
        if (line.startsWith('EXPIRY_PROBE_READY ')) window.dispatchEvent(new Event('pagehide'));
      } },
    });
    return logs;
  }
  try {
    const open = Date.now() + 120000;
    await seed([
      ...[readerId, authorId].flatMap(uid => [
        ['users/' + uid, { nickname: 'Synthetic actor' }],
        ['users/' + uid + '/legal/acceptance_2026_11_27', {}],
        ['accountRoles/' + uid, { level: uid === readerId ? 1 : 2 }],
      ]),
      ...roots(open),
      ['shouts/' + shoutA + '/comments/' + commentId, { authorId: readerId, text: 'Synthetic comment', createdAt: firestore.Timestamp.now() }],
      ['shouts/' + shoutA + '/privateReplies/' + replyId, { authorId: readerId, recipientId: authorId,
        participants: [readerId, authorId], text: 'Synthetic reply', createdAt: firestore.Timestamp.now() }],
    ]);
    const first = await run('open', open);
    assert.match(first[0], /^EXPIRY_PROBE_READY /);
    assert.match(first[1], /^EXPIRY_PROBE_FAILED .*"reason":"interrupted"/);

    const expired = Date.now() - 60000;
    await seed(roots(expired));
    const fresh = await run('fresh', expired);
    assert.equal(fresh.length, 1);
    assert.match(fresh[0], /^EXPIRY_PROBE_RESULT /);
    const result = JSON.parse(fresh[0].slice('EXPIRY_PROBE_RESULT '.length));
    for (const key of ['a', 'b', 'comment', 'page', 'txA', 'txComment']) assert.equal(result[key], 'denied', key);
    assert.equal(result.cacheB, 'miss');
    assert.equal(result.txParticipant, 'server');
    assert.equal(result.outcome, 'public-denied');
  } finally {
    try {
      await env.withSecurityRulesDisabled(async context => {
        const db = context.firestore(), batch = firestore.writeBatch(db);
        for (const path of paths) batch.delete(firestore.doc(db, path));
        await batch.commit();
      });
    } finally { await env.cleanup(); }
  }
});
