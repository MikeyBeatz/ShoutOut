import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { capacityEndpoints } from '../functions/capacity_profile.js';
import { capacityRequiredChecks } from './cloud_capacity_management.mjs';
import { prepareCapacityServerArtifact, verifyCapacityServerArtifact, verifyCapacityFunctionInventory } from './cloud_capacity_deployment.mjs';
import { testCapacityFolder } from './cloud_capacity_test_helpers.mjs';
const p = 'shoutout-capacity-20261201', n = '256947301604', appId = `1:${n}:web:` + 'b'.repeat(22);
function fixture(t) {
  const root = testCapacityFolder(t), functions = resolve(root, 'functions'); mkdirSync(functions);
  writeFileSync(resolve(functions, 'capacity_host.js'), `// Owned test artifact\nexport {${capacityEndpoints.join(',')}} from './content.js';\n`);
  writeFileSync(resolve(functions, 'content.js'), capacityEndpoints.map(name => `export const ${name} = () => {};`).join('\n'));
  writeFileSync(resolve(functions, 'package.json'), '{"type":"module","engines":{"node":"22"}}');
  writeFileSync(resolve(functions, 'package-lock.json'), '{"lockfileVersion":3}');
  writeFileSync(resolve(root, '.gitignore'), '/build/\n');
  const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }).trim();
  git(['init', '-q']); git(['add', 'functions', '.gitignore']); git(['-c', 'user.name=Capacity test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'owned fixture']);
  const source = git(['rev-parse', 'HEAD']);
  const proof = { commit: source, dirty: '', ci: { headSha: source, status: 'completed', conclusion: 'success', workflowName: 'Flutter checks',
    jobs: [{ conclusion: 'success', steps: capacityRequiredChecks.map(name => ({ name, conclusion: 'success' })) }] } };
  const plan = prepareCapacityServerArtifact(root, proof, { appId, uidPrefix: 'cap_0123456789ab_' });
  return { root, proof, plan };
}
test('artifact preserves exact committed source, allows only8 exports and rejects late files/config changes', t => {
  const f = fixture(t); assert.equal(verifyCapacityServerArtifact(f.root, f.plan, f.proof).target, p);
  writeFileSync(resolve(f.root, f.plan.artifact, 'extra.json'), '{"notAllowed":true}');
  assert.throws(() => verifyCapacityServerArtifact(f.root, f.plan, f.proof), /unexpected-file/);
  writeFileSync(resolve(f.root, 'functions/capacity_host.js'), "export * from './content.js';\n");
  assert.throws(() => prepareCapacityServerArtifact(f.root, f.proof, { appId, uidPrefix: 'cap_0123456789ab_' }), /clean-exact-checkout/);
  const git = args => execFileSync('git', args, { cwd: f.root, encoding: 'utf8', windowsHide: true }).trim();
  git(['add', 'functions/capacity_host.js']); git(['-c', 'user.name=Capacity test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'invalid owned entry']);
  f.proof.commit = git(['rev-parse', 'HEAD']); f.proof.ci.headSha = f.proof.commit;
  assert.throws(() => prepareCapacityServerArtifact(f.root, f.proof, { appId, uidPrefix: 'cap_0123456789ab_' }), /eight-exports/);
});
test('cloud metadata must match all8 source/app/number/runtime/secret/resource bindings', t => {
  const { plan } = fixture(t);
  const functions = capacityEndpoints.map(name => ({ name: `projects/${p}/locations/europe-west3/functions/${name}`, state: 'ACTIVE',
    buildConfig: { runtime: 'nodejs22', entryPoint: name }, serviceConfig: { availableMemory: '512Mi', availableCpu: '1', timeoutSeconds: 15,
      minInstanceCount: 0, maxInstanceCount: name === 'getFeedPage' ? 5 : 2, maxInstanceRequestConcurrency: 8,
      serviceAccountEmail: plan.runtimeAccount, environmentVariables: { SHOUTOUT_CAPACITY_SOURCE: plan.source,
        SHOUTOUT_CAPACITY_PROJECT_NUMBER: n, SHOUTOUT_CAPACITY_APP_ID: appId, SHOUTOUT_CAPACITY_UID_PREFIX: plan.uidPrefix },
      secretEnvironmentVariables: [{ key: ['getFeedPage', 'getReadStatePage', 'syncReadBatch'].includes(name) ? 'SHOUTOUT_FEED_CURSOR_KEY' : 'SHOUTOUT_ARCHIVE_IDENTITY_KEY',
        secret: ['getFeedPage', 'getReadStatePage', 'syncReadBatch'].includes(name) ? 'SHOUTOUT_FEED_CURSOR_KEY' : 'SHOUTOUT_ARCHIVE_IDENTITY_KEY', projectId: p, version: '1' }] } }));
  assert.equal(verifyCapacityFunctionInventory(plan, functions).functions, 8);
  for (const modify of [f => f.serviceConfig.maxInstanceCount++, f => f.serviceConfig.availableCpu = '2',
    f => f.serviceConfig.environmentVariables.SHOUTOUT_CAPACITY_SOURCE = 'b'.repeat(40),
    f => f.serviceConfig.secretEnvironmentVariables[0].projectId = 'shoutout-dev-46c81',
    f => f.serviceConfig.serviceAccountEmail = 'default-compute@developer.gserviceaccount.com']) {
    const copy = structuredClone(functions); modify(copy[0]); assert.throws(() => verifyCapacityFunctionInventory(plan, copy));
  }
});
