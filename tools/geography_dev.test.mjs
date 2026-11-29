import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseGeographyDevArguments, geographyDevMain, validateGeographyDevPlan } from './geography_dev.mjs';
import { geographyAccessorPolicy, geographySecretRequest, geographyEnabledSecret, provisionGeographySecret } from './geography_dev_secret.mjs';
import { geographyTransitionHash as hash, validateGeographyCatalogue } from './geography_transition_core.mjs';
import { geographyServiceAccountOptions } from '../functions/geography_configuration.js';
import { assertGeographyEventTrigger } from './geography_dev_cloud.mjs';
import { geographyContentFunctions, geographyAccountFunctions } from './geography_dev_release.mjs';
const project = 'shoutout-dev-46c81', account = '123-compute@developer.gserviceaccount.com';
const base = `https://secretmanager.googleapis.com/v1/projects/${project}/secrets/GEOAPIFY_SERVER_KEY`;
const signed = body => ({ ...body, digest: hash(body) });
function planFixture() {
  const names = [...geographyContentFunctions, ...geographyAccountFunctions, ...Array.from({ length: 10 }, (_,n) => 'untouched' + n)];
  const before = signed({ projectId: project, functions: names.map(name => ({ name, serviceAccount: account, codebase: 'default' })) });
  const indexes = signed({ projectId: project, changesTTL: false }), inventory = signed({ projectId: project, complete: true, counts: { needsReview: 0 } });
  return signed({ kind: 'geography-dev-transition', schemaVersion: 1, projectId: project, sourceCommit: 'a'.repeat(40), compatibilityCommit: 'b'.repeat(40),
    compatibilityCi: '123', before, indexes, inventory, inventoryDigest: inventory.digest, indexDigest: indexes.digest, runtimeAccount: account,
    parents: ['feedIndexControl/current', 'contentLifecycleControl/current'].map(path => ({ path, hash: 'c'.repeat(64) })) });
}
test('operator rejects missing approval, wrong project and malformed arguments before credentials', async () => {
  const noCredentials = { openDatabase: () => assert.fail('credentials'), connect: () => assert.fail('cloud') };
  for (const args of [[], ['secret'], ['indexes', '--project', 'shoutout-production-a1b34'],
    ['install', '--project', project, '--ci-run', '1', '--plan', 'unused'],
    ['artifact', '--project', project, '--ci-run', '1', '--output', 'build/x', '--project', project]]) {
    await assert.rejects(geographyDevMain(args, noCredentials), /geography-dev-/);
  }
  const parsed = parseGeographyDevArguments(['pause', '--project', project, '--ci-run', '1', '--plan', 'build/p.json', '--approved-digest', 'a'.repeat(64), '--confirm-project', project, '--revision', '1']);
  assert(parsed.mutating);
  await assert.rejects(geographyDevMain(['artifact', '--project', project, '--ci-run', '1', '--output', 'build/x'],
    { ...noCredentials, inspectRelease: () => ({ commit: 'a'.repeat(40), dirty: ' M unsafe' }), sourcePhase: 'active' }), /full-ci/);
});
test('plan binds the actual 35-function baseline and immutable evidence, without declaring deployment complete', () => {
  const plan = planFixture(); assert.equal(validateGeographyDevPlan(plan), plan);
  for (const change of [p => { p.before.functions[0].codebase = 'account-deletion'; p.before = signed(p.before); },
    p => { p.inventory.complete = false; p.inventory = signed(p.inventory); }, p => p.indexes.changesTTL = true,
    p => p.runtimeAccount = 'foreign@foreign.iam.gserviceaccount.com']) {
    const p = structuredClone(plan); change(p); delete p.digest; assert.throws(() => validateGeographyDevPlan(signed(p)), /geography-/);
  }
});
test('runtime account is explicit for active trigger and absent from off profile', () => {
  assert.deepEqual(geographyServiceAccountOptions({}, { enabled: false }), {});
  assert.deepEqual(geographyServiceAccountOptions({ SHOUTOUT_GEOGRAPHY_RUNTIME_ACCOUNT: account }, { enabled: true }), { serviceAccount: account });
  for (const invalid of [undefined, 'allUsers', 'other@production.iam.gserviceaccount.com']) assert.throws(() =>
    geographyServiceAccountOptions({ SHOUTOUT_GEOGRAPHY_RUNTIME_ACCOUNT: invalid }, { enabled: true }), /existing-runtime-account/);
});
test('secret IAM preserves etag, conditions and other members and grants only the existing runtime identity', () => {
  const policy = { version: 3, etag: 'keep', bindings: [{ role: 'roles/owner', members: ['user:existing@example.test'] },
    { role: 'roles/secretmanager.secretAccessor', members: ['serviceAccount:other@example.test'], condition: { title: 'limited', expression: 'false' } }] };
  const result = geographyAccessorPolicy(policy, account);
  assert.equal(result.etag, 'keep'); assert.deepEqual(result.bindings.slice(0,2), policy.bindings); assert.equal(policy.bindings.length, 2);
  assert.deepEqual(result.bindings[2].members, ['serviceAccount:' + account]); assert.deepEqual(geographyAccessorPolicy(result, account), result);
  assert(geographySecretRequest('POST', base + ':setIamPolicy', { policy: result }, { account, policy }));
  result.bindings[2].members.push('allUsers'); assert(!geographySecretRequest('POST', base + ':setIamPolicy', { policy: result }, { account, policy }));
});
test('secret transport cannot read payloads, operate on another secret, rotate, delete, or set arbitrary IAM', () => {
  assert(geographySecretRequest('GET', base + '/versions/1'));
  for (const url of [base + '/versions/1:access', base + '/versions/latest:access', base + '_OTHER', base + '/versions/1?alt=media'])
    assert(!geographySecretRequest('GET', url));
  assert(!geographySecretRequest('DELETE', base)); assert(!geographySecretRequest('POST', base + ':setIamPolicy', { policy: { bindings: [] } }));
  const body = { payload: { data: Buffer.from('test-key-value').toString('base64') } };
  assert(!geographySecretRequest('POST', base + ':addVersion', body));
  assert(geographySecretRequest('POST', base + ':addVersion', body, { noVersions: true }));
  assert(!geographySecretRequest('POST', base + ':addVersion', { ...body, ttl: '1d' }, { noVersions: true }));
});
test('secret provisioning keeps values out of results and a lost version response is not retried as another version', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'shoutout-geography-')); t.after(() => rmSync(dir, { recursive: true }));
  const file = join(dir, 'key.txt'); writeFileSync(file, 'synthetic-key-not-a-real-credential');
  let exists = false, versions = [], policy = { etag: '1', bindings: [] }, writes = 0, lost = true;
  const call = async (method, url, body) => {
    if (method === 'GET' && url === base) { if (!exists) throw Object.assign(Error('missing'), { status: 404 }); return {}; }
    if (method === 'GET' && url.endsWith('/versions')) return { versions };
    if (method === 'GET' && url.endsWith(':getIamPolicy')) return structuredClone(policy);
    if (url.includes('?secretId=')) { exists = true; return {}; }
    if (url.endsWith(':addVersion')) { writes++; versions = [{ name: `projects/123/secrets/GEOAPIFY_SERVER_KEY/versions/1`, state: 'ENABLED' }]; if (lost) throw Error('lost'); return versions[0]; }
    if (url.endsWith(':setIamPolicy')) { policy = body.policy; return policy; }
    assert.fail('unexpected endpoint');
  };
  await assert.rejects(provisionGeographySecret(call, account, file), /lost/);
  await assert.rejects(provisionGeographySecret(call, account, file), /already-versioned/); assert.equal(writes, 1);
  // The recovery verifies metadata and adds only the missing accessor explicitly.
  policy = geographyAccessorPolicy(policy, account); const result = await geographyEnabledSecret(call, account);
  assert.deepEqual(result, { version: '1', state: 'ENABLED', accessorVerified: true }); assert(!JSON.stringify(result).includes('synthetic-key'));
  exists = false; versions = []; policy = { etag: '2', bindings: [] }; lost = false;
  assert.equal((await provisionGeographySecret(call, account, file)).version, '1'); assert.equal(writes, 2);
});
test('REST event filters must be the exact Firestore creation path, not an assumed object map', () => {
  const trigger = { eventType: 'google.cloud.firestore.document.v1.created', retryPolicy: 'RETRY_POLICY_DO_NOT_RETRY',
    eventFilters: [{ attribute: 'database', value: '(default)' }, { attribute: 'namespace', value: '(default)' }, { attribute: 'document', value: 'shouts/{shoutId}', operator: 'match-path-pattern' }] };
  assert.doesNotThrow(() => assertGeographyEventTrigger(trigger));
  for (const changed of [{ ...trigger, eventType: 'google.cloud.firestore.document.v1.updated' }, { ...trigger, eventFilters: [] },
    { ...trigger, eventFilters: [...trigger.eventFilters, { attribute: 'namespace', value: 'unexpected' }] }]) assert.throws(() => assertGeographyEventTrigger(changed));
});
test('catalogue validation rejects tampering, duplicate source incarnations and missing page boundaries', () => {
  const plan = planFixture(), source = { path: 'shouts/row', contentHash: 'a'.repeat(64), contentArchiveKey: 'b'.repeat(64), cacheKey: 'c'.repeat(64), createTime: [1,0] };
  const catalogue = signed({ kind: 'geography-source-catalogue', schemaVersion: 1, projectId: project, sourceCommit: plan.sourceCommit, planDigest: plan.digest,
    pages: [signed({ ordinal: 0, after: null, nextAfter: 'row', scanned: 1, sources: [source], final: true })] });
  assert.equal(validateGeographyCatalogue(catalogue, plan), catalogue);
  assert.throws(() => validateGeographyCatalogue({ ...catalogue, sourceCommit: 'f'.repeat(40) }, plan));
  const duplicate = structuredClone(catalogue); duplicate.pages[0].sources.push(source); duplicate.pages[0].scanned = 2;
  delete duplicate.pages[0].digest; duplicate.pages[0] = signed(duplicate.pages[0]); delete duplicate.digest;
  assert.throws(() => validateGeographyCatalogue(signed(duplicate), plan));
});
