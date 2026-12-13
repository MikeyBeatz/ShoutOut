import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { Timestamp } from '../functions/node_modules/@google-cloud/firestore/build/src/index.js';
import { businessIdentityTransitionRow, buildBusinessIdentityTransitionPlan, identityTransitionHash as hash } from '../functions/business_identity_transition.js';
import { identityFunctions, identityEnvironment, prepareIdentityArtifacts, assertIdentityArtifact, compareIdentityCloud, collectIdentityCloud, proveIdentityCloud } from './business_identity_dev_release.mjs';
import { assertIdentityOperatorEvidence, identityOperatorPermissions, identityOperatorScopes, identityOperatorAccessToken } from './business_identity_operator.mjs';
import { requiredTransitionChecks } from './feed_generation_transition.mjs';
import { archiveWebConfig, businessIdentityWebConfig, buildHostingConfig, loadConfig, main } from './web_environment.mjs';
import { parseIdentityDevArgs, identityDevMain, assertIdentityPausedProof } from './business_identity_dev.mjs';
const project = 'shoutout-dev-46c81', source = 'a'.repeat(40), digest = 'b'.repeat(64), env = { SHOUTOUT_ARCHIVE_RELEASE_PHASE: 'active',
  SHOUTOUT_MODERATION_QUEUE_PHASE: 'active', SHOUTOUT_BUSINESS_PREMIUM_PHASE: 'active', SHOUTOUT_BUSINESS_BRANCH_PREMIUM_PHASE: 'active',
  SHOUTOUT_BUSINESS_BRANCH_PUBLICATION_LIMITS_PHASE: 'active' };
const snapshot = () => {
  const body = { projectId: project, rules: { 'cloud.firestore': 'old', [`firebase.storage/${project}.firebasestorage.app`]: 'storage' }, hosting: 'old', jobs: [{ schedule: '* * * * *' }],
    functions: ['reviewBusinessApplication', 'cleanupOperationReceipts', 'accountDeletionRequestCreatedDev', 'resumeAccountDeletionJobsDev', 'createShout'].map(name => ({
      name, entryPoint: name, trigger: name.endsWith('Dev') ? { eventType: 'document.created' } : null, state: 'ACTIVE', runtime: 'nodejs22', cpu: '1', memory: '256Mi', min: 0, max: 1, concurrency: 1, timeout: name.endsWith('Dev') || name === 'cleanupOperationReceipts' ? 60 : 15,
      ingress: 'ALLOW_ALL', serviceAccount: 'runtime@example.test', secrets: [], iamSha256: 'same', revision: 'old', service: name,
      env: { ...env, FUNCTION_TARGET: name, EVENTARC_CLOUD_EVENT_SOURCE: `projects/${project}/locations/europe-west3/functions/${name}` } })) };
  return { ...body, digest: hash(body) };
};
const proof = () => ({ dirty: '', commit: source, branch: 'feature/test', ci: { workflowName: 'Flutter checks', headSha: source, status: 'completed', conclusion: 'success',
  jobs: [{ conclusion: 'success', steps: [...requiredTransitionChecks, 'Test prepared Business review'].map(name => ({ name, conclusion: 'success' })) }] } });
function deployed(before, phase) {
  const after = structuredClone(before), extra = structuredClone(after.functions[0]);
  extra.name = 'correctBusinessIdentity'; extra.entryPoint = extra.name; extra.service = 'correctbusinessidentity'; extra.env.FUNCTION_TARGET = extra.name;
  extra.env.EVENTARC_CLOUD_EVENT_SOURCE = extra.env.EVENTARC_CLOUD_EVENT_SOURCE.replace(/reviewBusinessApplication$/, extra.name); after.functions.push(extra);
  for (const f of after.functions.filter(f => identityFunctions.includes(f.name))) { f.revision = 'new'; f.env.SHOUTOUT_BUSINESS_IDENTITY_PHASE = phase; f.env.SHOUTOUT_BUSINESS_IDENTITY_PLAN_DIGEST = digest; }
  return after;
}
test('identity environment preserves branch premium, quotas and all unrelated settings in every operational phase', () => {
  for (const phase of ['paused', 'active', 'rollback']) {
    const parsed = Object.fromEntries(identityEnvironment(env, phase, digest).trim().split('\n').map(line => { const at = line.indexOf('='); return [line.slice(0, at), JSON.parse(line.slice(at + 1))]; }));
    assert.deepEqual(parsed, { ...env, SHOUTOUT_BUSINESS_IDENTITY_PHASE: phase, SHOUTOUT_BUSINESS_IDENTITY_PLAN_DIGEST: digest });
  }
  for (const [e, phase, d] of [[env, 'off', digest], [env, 'active', 'bad'], [{ ...env, SHOUTOUT_ARCHIVE_RELEASE_PHASE: 'off' }, 'active', digest],
    [{ ...env, SHOUTOUT_OTHER: 'bad\nKEY=1' }, 'active', digest]]) assert.throws(() => identityEnvironment(e, phase, d));
});
test('only the five selected Functions may change and all existing resources, jobs, Storage Rules and quotas remain exact', () => {
  const before = snapshot(), after = deployed(before, 'active'); assert.equal(compareIdentityCloud(before, after, 'active', digest), true);
  for (const mutate of [s => s.functions.find(f => f.name === 'createShout').env.SHOUTOUT_BUSINESS_BRANCH_PUBLICATION_LIMITS_PHASE = 'off',
    s => s.functions[0].max = 2, s => s.functions[0].secrets.push({ secret: 'new' }), s => s.functions[0].env.SHOUTOUT_BUSINESS_BRANCH_PREMIUM_PHASE = 'off',
    s => s.functions.at(-1).iamSha256 = 'different', s => s.jobs[0].schedule = '0 * * * *', s => s.hosting = 'changed']) {
    const bad = structuredClone(after); mutate(bad); assert.throws(() => compareIdentityCloud(before, bad, 'active', digest));
  }
  const storage = { ...before.rules, [`firebase.storage/${project}.firebasestorage.app`]: 'changed' };
  assert.throws(() => compareIdentityCloud(before, { ...after, rules: storage }, 'active', digest, storage));
});
test('artifacts use exact dependency closure and reject dirty source, altered files, extra selectors and non-full CI', () => {
  const root = resolve(import.meta.dirname, '..'), before = snapshot();
  for (const phase of ['paused', 'active', 'rollback']) {
    const manifest = prepareIdentityArtifacts(root, before, phase, digest);
    assert.deepEqual(Object.keys(manifest.functions), identityFunctions);
    assert(manifest.functions.reviewBusinessApplication.hashes['business_identity_origin.js']);
    assert(manifest.functions.accountDeletionRequestCreatedDev.hashes['business_identity_origin.js']);
    assert.equal(Object.keys(manifest.functions.reviewBusinessApplication.hashes).some(p => /\.test\.|integration/.test(p)), false);
    // Test execution may run in a dirty working tree; verify the dirty guard itself.
    assert.throws(() => assertIdentityArtifact(root, { ...manifest, dirty: true }, before, proof(), manifest.digest));
    const body = { ...manifest, dirty: false }; delete body.digest;
    const candidate = { ...body, digest: hash(body) }, exactProof = proof(); exactProof.commit = manifest.sourceCommit; exactProof.ci.headSha = manifest.sourceCommit;
    if (!manifest.dirty) assert.doesNotThrow(() => assertIdentityArtifact(root, manifest, before, exactProof, manifest.digest));
    const file = resolve(manifest.functions.reviewBusinessApplication.source, '.env.' + project), bytes = readFileSync(file);
    writeFileSync(file, 'changed');
    assert.throws(() => assertIdentityArtifact(root, candidate, before, exactProof, candidate.digest), /artifact-bytes/);
    writeFileSync(file, bytes);
    const selectors = structuredClone(body); selectors.functions.reviewBusinessApplication.names.push('createShout');
    assert.throws(() => assertIdentityArtifact(root, { ...selectors, digest: hash(selectors) }, before, exactProof, hash(selectors)), /artifact-scope/);
  }
  assert.throws(() => prepareIdentityArtifacts(root, { ...before, projectId: 'foreign' }, 'active', digest));
  const incomplete = proof(); incomplete.ci.jobs[0].steps.pop();
  assert.throws(() => assertIdentityArtifact(root, {}, before, incomplete, digest));
});
test('Firebase CLI token cache may sort scopes without mutating the operator policy or another call', async () => {
  const policy = [...identityOperatorScopes], received = [];
  const login = { async getAccessToken(refreshToken, scopes) {
    assert.equal(refreshToken, 'local-test-refresh');
    received.push(scopes); scopes.sort();
    return { access_token: 'local-test-access' };
  } };
  assert.deepEqual(await identityOperatorAccessToken(login, 'local-test-refresh'), { access_token: 'local-test-access' });
  received[0].push('not-authorized');
  await identityOperatorAccessToken(login, 'local-test-refresh');
  assert.notEqual(received[0], received[1]);
  assert.deepEqual(received[1], [...policy].sort());
  assert.deepEqual(identityOperatorScopes, policy);
  assert.equal(Object.isFrozen(identityOperatorScopes), true);
});
test('operator identity requires verified Google email, exact IAM grants and granted cloud scope', () => {
  const info = { email: 'Operator@Example.test', email_verified: true, scopes: ['https://www.googleapis.com/auth/cloud-platform'] };
  assert.equal(assertIdentityOperatorEvidence(info, identityOperatorPermissions), 'operator@example.test');
  for (const patch of [{ email_verified: false }, { email: '' }, { scopes: [] }]) assert.throws(() => assertIdentityOperatorEvidence({ ...info, ...patch }, identityOperatorPermissions));
  assert.throws(() => assertIdentityOperatorEvidence(info, identityOperatorPermissions.slice(1)));
});
test('web activation is explicit DEV/archive only; rollback preserves managed identity and every other live feature', () => {
  const base = archiveWebConfig(loadConfig('dev'));
  for (const phase of ['off', 'paused', 'active', 'rollback']) {
    const configured = businessIdentityWebConfig(base, phase), { serverBusinessIdentityClaims, serverBusinessIdentityCorrections, ...rest } = configured;
    assert.deepEqual(rest, base); assert.equal(serverBusinessIdentityClaims, ['active', 'rollback'].includes(phase)); assert.equal(serverBusinessIdentityCorrections, phase === 'active');
    const hosting = buildHostingConfig(configured, {}, { archive: true, identityPhase: phase });
    assert(hosting.hosting.predeploy[0].endsWith(`--archive --business-identity=${phase}`));
  }
  for (const args of [['prepare', 'prod', '--archive', '--business-identity=active'], ['prepare', 'dev', '--business-identity=active'],
    ['prepare', 'dev', '--archive', '--business-identity=active', '--business-identity=rollback']]) assert.throws(() => main(args));
});
function row(user, kind) {
  const t = Timestamp.fromMillis(2000), earlier = Timestamp.fromMillis(1000), at = kind === 'integration-seed' ? earlier : t;
  const snap = (path, data, born = t) => ({ id: path.split('/').at(-1), ref: { path, parent: { id: path.split('/').at(-2) } }, exists: true,
    createTime: born, updateTime: born, get: k => data[k], data: () => data });
  const p = { officialName: 'Synthetic', countryCode: 'CZ', registrationNumber: '12345678', status: 'active', activationMethod: kind === 'integration-seed' ? 'reset_integration_scenario' : 'manual_admin' };
  const a = { ...p, userId: user, submittedCompanyName: p.officialName, contactEmail: 'synthetic@example.test', activatedAt: t };
  return businessIdentityTransitionRow({ projectId: project }, { profile: snap(`businessProfiles/${user}`, p, at), application: snap(`businessApplications/${user}`, a, kind === 'integration-seed' ? t : earlier),
    role: snap(`accountRoles/${user}`, { role: 'business', level: 2 }), kind,
    approval: kind === 'manual-approved' ? snap('businessActivationAudits/proof', { applicationId: user, action: 'approve', createdAt: t }) : null,
    registrationNumber: kind === 'manual-approved' ? 'MVP-926A31D2' : null, authUser: { uid: user, email: a.contactEmail, emailVerified: true, disabled: false, metadata: { creationTime: new Date(0).toUTCString() } } });
}
test('live migration is limited to the exact two approved synthetic accounts and a unique resulting identity', () => {
  const input = { projectId: project, sourceCommit: source, principal: 'operator@example.test', operationKey: 'op1_1000_' + 'a'.repeat(32),
    rows: [row('it_business', 'integration-seed'), row('mvp_modbiz_f794f930926a31d2', 'manual-approved')] };
  const plan = buildBusinessIdentityTransitionPlan(input); assert.equal(plan.rows.length, 2); assert.equal(new Set(plan.rows.map(r => r.afterKey)).size, 2);
  assert.throws(() => buildBusinessIdentityTransitionPlan({ ...input, rows: [row('unapproved', 'integration-seed'), input.rows[1]] }), /live-scope/);
  assert.throws(() => buildBusinessIdentityTransitionPlan({ ...input, rows: [input.rows[0]] }), /plan-collision/);
  const changed = structuredClone(input.rows[0]); changed.kind = 'manual-approved';
  assert.throws(() => buildBusinessIdentityTransitionPlan({ ...input, rows: [changed, input.rows[1]] }));
});
test('operator commands reject foreign targets, missing explicit approval, unsafe outputs and non-full CI before credentials', async () => {
  const base = ['--project', project, '--ci-run', '123', '--output', 'build/identity-command-test.json'];
  assert.equal(parseIdentityDevArgs(['baseline', ...base]).action, 'baseline');
  for (const args of [['baseline', '--project', 'foreign', '--ci-run', '123', '--output', 'build/test.json'],
    ['apply', ...base], ['plan', '--project', project, '--ci-run', '123', '--output', '../outside.json'],
    ['apply', ...base, '--confirm-project', project, '--approved-digest', digest]]) assert.throws(() => parseIdentityDevArgs(args));
  const incomplete = proof(); incomplete.ci.conclusion = 'failure';
  await assert.rejects(identityDevMain(['baseline', ...base], { inspectRelease: () => incomplete, openOperator: () => assert.fail('Credentials must remain unopened') }));
});
test('only a genuine structurally complete paused deployment proof can authorize the migration adapter', () => {
  const after = deployed(snapshot(), 'paused'), { digest: ignored, ...cloud } = after; after.digest = hash(cloud);
  const body = { kind: 'business-identity-deployed-proof', projectId: project, sourceCommit: source, phase: 'paused', planDigest: digest,
    rulesVerified: true, drain: { validated: true }, checked: identityFunctions, after,
    httpGuards: [{ name: 'correctBusinessIdentity', status: 401 }, { name: 'reviewBusinessApplication', status: 401 }] };
  assert.doesNotThrow(() => assertIdentityPausedProof({ ...body, digest: hash(body) }, source));
  for (const patch of [{ phase: 'active' }, { rulesVerified: false }, { sourceCommit: 'c'.repeat(40) }, { checked: [] }, { drain: { validated: false } }]) {
    const bad = { ...body, ...patch }; assert.throws(() => assertIdentityPausedProof({ ...bad, digest: hash(bad) }, source));
  }
});
test('cloud prover verifies actual source ZIPs, Rules, HTTP guards and retired revisions; faults never count as a successful rollout', async () => {
  const root = resolve(import.meta.dirname, '..'), original = snapshot(), state = { models: original.functions, rules: 'old', fault: null }, zips = new Map();
  const uri = f => `projects/${project}/locations/europe-west3/services/${f.name.toLowerCase()}`;
  const endpoint = f => ({ name: `projects/${project}/locations/europe-west3/functions/${f.name}`, state: f.state,
    buildConfig: { runtime: f.runtime, entryPoint: f.entryPoint, source: { storageSource: { bucket: 'gcf-v2-sources-fixture', object: f.name + '.zip', generation: f.revision === 'old' ? '1' : '2' } } },
    serviceConfig: { service: uri(f), revision: f.revision, availableMemory: f.memory, minInstanceCount: f.min, maxInstanceCount: f.max,
      maxInstanceRequestConcurrency: f.concurrency, timeoutSeconds: f.timeout, availableCpu: f.cpu, ingressSettings: f.ingress,
      serviceAccountEmail: f.serviceAccount, secretEnvironmentVariables: f.secrets, environmentVariables: f.env },
    ...(f.name.endsWith('Dev') ? { eventTrigger: { eventType: state.fault === 'trigger' && f.revision === 'new' ? 'wrong' : 'google.cloud.firestore.document.v1.created',
      triggerRegion: 'europe-west3', eventFilters: { database: '(default)' }, serviceAccountEmail: f.serviceAccount } } : {}) });
  let rules;
  const call = async (method, resource) => {
    assert.equal(method, 'GET'); const u = new URL(resource);
    if (u.hostname === 'cloudfunctions.googleapis.com') return u.pathname.endsWith('/functions') ? { functions: state.models.map(endpoint) } : endpoint(state.models.find(f => f.name === u.pathname.split('/').at(-1)));
    if (u.hostname === 'cloudscheduler.googleapis.com') return { jobs: [] };
    if (u.hostname === 'firebasehosting.googleapis.com') return { releases: [{ version: { name: 'same-web' } }] };
    if (u.hostname === 'firebaserules.googleapis.com') {
      if (u.pathname.includes('/rulesets/')) return { source: { files: [{ content: state.fault === 'rules' ? 'wrong' : rules }] } };
      return { rulesetName: `projects/${project}/rulesets/${u.pathname.includes('firebase.storage') ? 'storage' : state.rules}` };
    }
    if (u.hostname === 'storage.googleapis.com') {
      const name = decodeURIComponent(u.pathname.split('/o/')[1]).replace(/\.zip$/, '');
      return state.fault === 'source' ? zips.get('wrong') : zips.get(name);
    }
    if (u.hostname === 'run.googleapis.com') {
      if (u.pathname.endsWith(':getIamPolicy')) return { version: 1, bindings: [{ role: 'roles/run.invoker', members: ['allUsers'] }] };
      const name = u.pathname.split('/services/')[1].split('/')[0], model = state.models.find(f => f.name.toLowerCase() === name), service = uri(model);
      if (u.pathname.endsWith('/revisions')) return { revisions: [{ name: service + '/revisions/old', conditions: [{ type: 'Active', state: 'CONDITION_FAILED', revisionReason: 'RETIRED' }] },
        { name: service + '/revisions/new', conditions: [{ type: 'Active', state: 'CONDITION_SUCCEEDED' }] }] };
      return { name: service, reconciling: false, latestReadyRevision: service + '/revisions/new',
        trafficStatuses: [{ revision: service + '/revisions/new', percent: state.fault === 'traffic' ? 99 : 100 }] };
    }
    assert.fail('Unexpected proof request');
  };
  const before = await collectIdentityCloud(call), prepared = prepareIdentityArtifacts(root, before, 'paused', digest);
  const body = { ...prepared, dirty: false }; delete body.digest; const manifest = { ...body, digest: hash(body) };
  rules = readFileSync(manifest.rulesPath, 'utf8'); state.models = deployed(original, 'paused').functions; state.rules = 'new';
  for (const [name, group] of Object.entries(manifest.functions)) {
    const zip = fault => execFileSync('python', ['-c', "import io,sys,pathlib,zipfile;b=io.BytesIO();z=zipfile.ZipFile(b,'w',zipfile.ZIP_DEFLATED);p=pathlib.Path(sys.argv[1]);[(z.writestr(f.name,b'wrong' if f.name==sys.argv[2] else f.read_bytes())) for f in p.iterdir() if f.is_file()];z.close();sys.stdout.buffer.write(b.getvalue())", group.source, fault ? '.env.' + project : 'none'], { maxBuffer: 8 * 1024 * 1024 });
    zips.set(name, zip(false)); if (name === 'reviewBusinessApplication') zips.set('wrong', zip(true));
  }
  const current = await collectIdentityCloud(call), options = { expectedRules: current.rules, readHttp: async () => ({ status: state.fault === 'http' ? 500 : 401,
    json: async () => ({ error: { status: 'UNAUTHENTICATED' } }) }) };
  const result = await proveIdentityCloud(call, before, manifest, options); assert.equal(result.rulesVerified, true); assert.equal(result.drain.functions.length, 4);
  for (const [fault, pattern] of [['rules', /rules-source/], ['source', /deployed-source/], ['http', /http-guard/], ['traffic', /drain/], ['trigger', /resource-drift/]]) {
    state.fault = fault; await assert.rejects(proveIdentityCloud(call, before, manifest, options), pattern);
  }
});
