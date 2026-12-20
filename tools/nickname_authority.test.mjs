import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { nicknameRulesCandidate, nicknameClientCandidate } from './rules/nickname_candidate.mjs';
import { functionDependencyClosure } from './function_artifact.mjs';
import { validateConfig, nicknameBuildConfig, buildHostingConfig, archiveWebConfig,
  registrationProtectionWebConfig, businessIdentityWebConfig, loadConfig, main } from './web_environment.mjs';
import { verifyInventoryCi, inspectNicknameSnapshot } from './nickname_inventory.mjs';
import { candidate, guardRules, endpoint } from './nickname_dev_release.mjs';
import { rehearseNicknameDev, project, membership } from './nickname_dev.mjs';

test('DEV release rejects a different profile, an open gate or a local rehearsal on the live project', async () => {
  const name = 'setNickname', parent = 'projects/' + project + '/locations/europe-west3';
  const data = {name: parent + '/functions/' + name, state: 'ACTIVE', buildConfig: {entryPoint:name, runtime:'nodejs22'},
    serviceConfig: {service:parent+'/services/setnickname', availableMemory:'256Mi', availableCpu:'1', timeoutSeconds:15,
      maxInstanceCount:1, maxInstanceRequestConcurrency:1, allTrafficOnLatestRevision:true, environmentVariables:{}}};
  assert.equal(endpoint(data,name).name,name);
  for (const patch of [{availableCpu:'2'}, {allTrafficOnLatestRevision:false}, {timeoutSeconds:60}, {maxInstanceCount:2},
    {service:'other'}, {secretEnvironmentVariables:[{key:'unexpected'}]}]) {
    assert.throws(() => endpoint({...data, serviceConfig:{...data.serviceConfig,...patch}},name));
  }
  guardRules([{content:candidate()}],true);
  assert.throws(() => guardRules([{content:candidate()}],false));
  assert.throws(() => guardRules([{content:candidate().replace('true; // nickname-authority-gate','false; // nickname-authority-gate')}],true));
  assert.throws(() => rehearseNicknameDev({projectId:project},{},'activate',()=>{}),/local-only/);
  const row = {ref:{path:'users/test'}, createTime:{seconds:4,nanoseconds:5}, get:()=>null};
  assert.notEqual(membership([row]),membership([{...row, createTime:{seconds:4,nanoseconds:6}}]));
  assert.notEqual(membership([row]),membership([{...row, get:k=>k==='uid'?'other':null}]));
});

test('nickname activation and rollback keep registered DEV services and cannot lose the predeploy switch', () => {
  const base = registrationProtectionWebConfig(businessIdentityWebConfig(archiveWebConfig(loadConfig('dev')), 'active'), 'compatible');
  const options = { archive: true, identityPhase: 'active', registrationPhase: 'compatible' };
  assert.equal(nicknameBuildConfig(base, []), base);
  for (const phase of ['off', 'compatibility', 'active', 'rollback']) {
    const config = nicknameBuildConfig(base, ['--nickname=' + phase]);
    assert.deepEqual(config, { ...base, serverNickname: phase === 'active' || phase === 'rollback' });
    const { hosting } = buildHostingConfig(config, {}, { ...options, nicknamePhase: phase });
    assert.equal(hosting.site, 'shoutout-dev-46c81');
    assert.equal(hosting.predeploy[0], 'node tools/web_environment.mjs check dev --archive --business-identity=active --registration-protection=compatible --nickname=' + phase);
    if (config.serverNickname) {
      assert.throws(() => buildHostingConfig(config, {}, options));
      assert.throws(() => buildHostingConfig(config, {}, { ...options, nicknamePhase: 'off' }));
    }
  }
  for (const patch of [{ serverArchiveIdentity: false }, { serverBusinessIdentityCorrections: false },
    { registrationProtectionPhase: 'observe' }, { registrationProtectionClient: false }, { environment: 'prod' }]) {
    assert.throws(() => nicknameBuildConfig({ ...base, ...patch }, ['--nickname=active']));
  }
  assert.throws(() => nicknameBuildConfig(base, ['--nickname=active', '--nickname=rollback']));
  assert.throws(() => main(['prepare', 'dev', '--nickname=active']), /Usage/);
});

test('inventory requires exact full CI and refuses an unrelated project before the first read', async () => {
  const source = 'd'.repeat(40);
  const names = [...readFileSync(new URL('../.github/workflows/flutter.yml', import.meta.url), 'utf8')
    .matchAll(/^      - name: (.+)$/gm)].map(m => m[1].trim());
  const run = { path: '.github/workflows/flutter.yml', headSha: source, status: 'completed', conclusion: 'success',
    url: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/123',
    jobs: [{ conclusion: 'success', steps: names.map(name => ({ name, conclusion: 'success', status: 'completed' })) }] };
  assert(verifyInventoryCi(run, source, '123') > 10);
  for (const patch of [{ jobs: [] }, { path: 'other' }, { headSha: 'b'.repeat(40) }, { status: 'queued' }, { url: 'other' }]) {
    assert.throws(() => verifyInventoryCi({ ...run, ...patch }, source, '123'));
  }
  run.jobs[0].steps.find(s => s.name === 'Test prepared Business review').conclusion = 'skipped';
  assert.throws(() => verifyInventoryCi(run, source, '123'));
  await assert.rejects(inspectNicknameSnapshot({ projectId: 'other' }, source), /inventory-target/);
});

test('maintenance and cancellation stay in the worker, the independent registration hook stays separate', () => {
  const read = name => readFileSync(new URL('../functions/' + name, import.meta.url), 'utf8');
  const worker = functionDependencyClosure('account_deletion_dev.js', read);
  const hook = functionDependencyClosure('registration_guard_entry.js', read);
  for (const name of ['nickname_namespace_epoch.js', 'registration_guard_maintenance.js', 'registration_cancellation_job.js']) {
    assert(worker.includes(name));
  }
  assert(!worker.includes('registration_guard_entry.js'));
  assert(hook.includes('registration_guard_dev_host.js'));
  assert(!hook.some(name => name.startsWith('nickname')));
});
test('nickname preparation is absent from existing function entry and has an isolated dependency closure', () => {
  const read = name => readFileSync(new URL('../functions/' + name, import.meta.url), 'utf8');
  const existing = functionDependencyClosure('content.js', read), prepared = functionDependencyClosure('nickname_host.js', read);
  assert(!existing.includes('nickname.js')); assert(!existing.includes('nickname_host.js'));
  assert(prepared.includes('nickname.js')); assert(prepared.includes('operation_retention.js'));
  for (const artifact of [existing, prepared]) {
    assert(artifact.includes('nickname_namespace_epoch.js'));
    assert(!artifact.includes('nickname_namespace_rows.js'));
    assert(!artifact.includes('nickname_namespace_transition.js'));
  }
  assert(!prepared.some(name => name.includes('.test.') || name.includes('_lab')));
});
test('nickname candidate is explicit, off by default and rejects marker drift', () => {
  const source = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.equal(nicknameRulesCandidate(source), source);
  assert(nicknameRulesCandidate(source, true).includes('true; // nickname-authority-gate: prepared candidate'));
  assert.throws(() => nicknameRulesCandidate(source, null));
  assert.throws(() => nicknameRulesCandidate(nicknameRulesCandidate(source, true), true));
});
test('build-side nickname config agrees with DEV-only explicit App Check boolean contract', () => {
  const config = JSON.parse(readFileSync(new URL('../config/dev.json', import.meta.url), 'utf8'));
  validateConfig(config, 'dev'); validateConfig({ ...config, serverNickname: true }, 'dev');
  for (const value of ['true', 1, null]) assert.throws(() => validateConfig({ ...config, serverNickname: value }, 'dev'));
  const noKey = { ...config, serverNickname: true }; delete noKey.appCheckSiteKey;
  assert.throws(() => validateConfig(noKey, 'dev'));
  assert.throws(() => validateConfig({ ...config, serverNickname: true }, 'prod'));
  assert.equal(nicknameClientCandidate(config, 'off').serverNickname, false);
  assert.equal(nicknameClientCandidate(config, 'compatibility').serverNickname, false);
  assert.equal(nicknameClientCandidate(config, 'active').serverNickname, true);
  assert.equal(nicknameClientCandidate(config, 'rollback').serverNickname, true);
  assert.throws(() => nicknameClientCandidate({ ...config, environment: 'prod' }, 'active'));
});
