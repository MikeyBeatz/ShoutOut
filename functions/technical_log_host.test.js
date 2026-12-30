import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { Timestamp } from 'firebase-admin/firestore';
import { test } from 'node:test';
import { getTechnicalLogPage } from './content.js';
import { secureCallableOptions } from './callable_security.js';
import { serveTechnicalLogPage, technicalLogHostEnabled } from './technical_log_host.js';

const dev = 'shoutout-dev-46c81';
test('DEV discovery binds only the feed cursor secret and the active legal policy', () => {
  // Discover the real export in a fresh process. No secret value or credentials
  // are required and no authenticated request is made.
  const script = `
    import { getTechnicalLogPage } from './content.js';
    import { legalAcceptanceId } from './callable_security.js';
    const ep = getTechnicalLogPage.__endpoint;
    const code = await getTechnicalLogPage.run({ data: {} }).catch(e => e.code);
    console.log(JSON.stringify({ policy: legalAcceptanceId, secrets: ep.secretEnvironmentVariables, code }));
  `;
  const result = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: new URL('.', import.meta.url), encoding: 'utf8', windowsHide: true,
    env: { GCLOUD_PROJECT: dev, GOOGLE_CLOUD_PROJECT: dev, METADATA_SERVER_DETECTION: 'none' },
  });
  assert.deepEqual(JSON.parse(result.trim().split('\n').at(-1)), { policy: 'acceptance_2026_11_27',
    secrets: [{ key: 'SHOUTOUT_FEED_CURSOR_KEY' }], code: 'unauthenticated' });
});

test('technical oversight stays disabled outside the approved DEV runtime and on rollback', async () => {
  const endpoint = getTechnicalLogPage.__endpoint;
  assert.equal(secureCallableOptions.enforceAppCheck, true);
  assert.deepEqual(endpoint.region, ['europe-west3']);
  assert.equal(endpoint.secretEnvironmentVariables?.length ?? 0, 0);
  assert.equal(endpoint.minInstances, 0);
  assert.equal(endpoint.maxInstances, 1);
  assert.equal(endpoint.concurrency, 1);
  assert.equal(endpoint.availableMemoryMb, 256);
  assert.equal(endpoint.timeoutSeconds, 15);
  await assert.rejects(getTechnicalLogPage.run({ data: { active: true } }), e => e.code === 'failed-precondition');
  assert.equal(technicalLogHostEnabled({ GCLOUD_PROJECT: dev }, false), false);
  assert.equal(technicalLogHostEnabled({ GCLOUD_PROJECT: dev }), true);
  for (const env of [{}, { GCLOUD_PROJECT: 'other' }, { GCLOUD_PROJECT: dev, GOOGLE_CLOUD_PROJECT: 'other' },
    { GOOGLE_CLOUD_PROJECT: dev, FIRESTORE_EMULATOR_HOST: 'localhost:8080' },
    { GCLOUD_PROJECT: dev, FUNCTIONS_EMULATOR: 'true' },
    { GCLOUD_PROJECT: dev, FIREBASE_AUTH_EMULATOR_HOST: 'localhost:9099' }]) {
    assert.equal(technicalLogHostEnabled(env, true), false);
  }
});

test('technical oversight validates identity, database and key before any query', async () => {
  const noIO = () => assert.fail('unexpected access');
  const request = { auth: { uid: 'actor', token: { email_verified: true, email: 'admin@example.test' } }, app: { appId: 'fixture' } };
  const inactive = { enabled: false, database: noIO, cursorKey: noIO };
  await assert.rejects(serveTechnicalLogPage(request, inactive), e => e.code === 'failed-precondition');
  const active = { ...inactive, enabled: true };
  await assert.rejects(serveTechnicalLogPage({ auth: request.auth }, active), e => e.code === 'unauthenticated');
  await assert.rejects(serveTechnicalLogPage(request, { ...active, database: () => ({ projectId: 'other' }) }),
    e => e.code === 'failed-precondition');
  await assert.rejects(serveTechnicalLogPage(request, { ...active, database: () => ({ projectId: dev }), cursorKey: () => 'invalid' }),
    /invalid-technical-log-cursor-key/);
});

test('enabled adapter forwards only the confirmed projection from a synthetic store', async () => {
  const request = {
    auth: { uid: 'actor', token: { email_verified: true, email: 'admin@example.test' } },
    app: { appId: 'fixture' }, data: { expectedUserId: 'actor', requestId: 'c'.repeat(32) },
  };
  const now = Date.now(), time = Timestamp.fromMillis(now - 1000);
  const records = new Map([
    ['accountRoles/actor', { role: 'administrator', level: 5 }],
    ['users/actor', {}],
  ]);
  const log = { createdAt: time, expiresAt: Timestamp.fromMillis(now + 60000),
    action: 'publish_shout', code: 'internal', message: 'not-for-client' };
  const query = {
    where() { return this; }, orderBy() { return this; },
    select(...fields) { assert.deepEqual(fields, ['createdAt', 'expiresAt', 'action', 'code']); return this; },
    limit(count) { assert.equal(count, 25); return this; },
  };
  const audits = [];
  const db = {
    projectId: dev, doc: path => path,
    collection(path) { assert.equal(path, 'clientErrorLogs'); return query; },
    runTransaction: work => work({
      getAll: async (...paths) => paths.map(path => {
        const data = path.startsWith('users/actor/legal/') ? {} : records.get(path);
        return { exists: !!data, get: k => data?.[k], data: () => data, createTime: time, updateTime: time };
      }),
      get: async () => ({ docs: [{ get: field => log[field] }] }),
      create(path, data) {
        assert.match(path, /^technicalLogAccessAudits\/[a-f0-9]{64}$/);
        assert.equal(data.userId, 'actor');
        audits.push(data);
      },
    }),
  };
  const page = await serveTechnicalLogPage(request, { enabled: true, database: () => db,
    cursorKey: () => Buffer.alloc(32, 7).toString('base64') });
  assert.equal(audits.length, 1);
  assert.equal(page.nextCursor, null);
  assert.deepEqual(page.rows, [{ action: 'publish_shout', code: 'internal',
    createdAtMs: time.toMillis(), expiresAtMs: log.expiresAt.toMillis() }]);
});
