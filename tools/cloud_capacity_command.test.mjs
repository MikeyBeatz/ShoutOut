import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve, sep } from 'node:path';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { capacityEndpoints } from '../functions/capacity_profile.js';
import { capacityCommand, parseCapacityCommand } from './cloud_capacity_command.mjs';
import { capacityRequiredChecks } from './cloud_capacity_management.mjs';
import { writeCapacityCheckpoint } from './cloud_capacity_runner.mjs';
import { createCapacityManifest, CapacityBank } from './cloud_capacity_core.mjs';
import { liveCapacityBounds, prepareCapacityCleanupEscrow } from './cloud_capacity_live.mjs';

const root = resolve(import.meta.dirname, '..'), p = 'shoutout-capacity-20261201', n = '256947301604', source = 'a'.repeat(40);
function fixture(t) {
  const build = resolve(root, 'build'); mkdirSync(build, { recursive: true });
  const folder = mkdtempSync(resolve(build, 'capacity-command-test-'));
  t.after(() => { assert(folder.startsWith(build + sep)); rmSync(folder, { recursive: true, force: true }); });
  const args = ['--project', p, '--project-number', n, '--directory', folder, '--ci-run', '123'];
  const proof = { commit: source, dirty: '', ci: { headSha: source, status: 'completed', conclusion: 'success', workflowName: 'Flutter checks',
    jobs: [{ conclusion: 'success', steps: capacityRequiredChecks.map(name => ({ name, conclusion: 'success' })) }] } };
  return { folder, args, proof, deps: { inspectRelease: () => proof } };
}
test('operator requires exact project/number, private build path, known commands/options and explicit CI/digest', () => {
  const args = ['plan', '--project', p, '--project-number', n, '--directory', 'build/capacity-test', '--ci-run', '123'];
  assert.equal(parseCapacityCommand(args).action, 'plan');
  for (const bad of [args.map(a => a === p ? 'shoutout-dev-46c81' : a), args.map(a => a === n ? '111111111111' : a),
    args.map(a => a === 'build/capacity-test' ? 'docs/private' : a), [...args, '--project', p], ['run', ...args.slice(1)],
    ['install', ...args.slice(1)]]) assert.throws(() => parseCapacityCommand(bad), /capacity-command-/);
});
test('plan/status/STOP are local, preserve the fixed target and never export private installation material', async t => {
  const f = fixture(t), prepared = await capacityCommand(['plan', ...f.args], f.deps);
  assert.equal(prepared.cloudWrites, 0); assert.equal(prepared.indexCount, 17); assert.equal(prepared.fieldCount, 26);
  writeCapacityCheckpoint(resolve(f.folder, 'installation.json'), { phase: 'preparing', private: { debugToken: 'MUST-NOT-EXPORT', secretSeeds: 'MUST-NOT-EXPORT' } });
  const status = await capacityCommand(['status', ...f.args]); assert.equal(status.installationPhase, 'preparing');
  assert(!JSON.stringify(status).includes('MUST-NOT-EXPORT'));
  await capacityCommand(['stop', ...f.args]); assert.equal((await capacityCommand(['status', ...f.args])).stopRequested, true);
});
test('off-source live install refuses before source inspection, OAuth or network; stale CI/changed source refuses plan', async t => {
  const f = fixture(t); let inspected = 0;
  await assert.rejects(capacityCommand(['install', ...f.args, '--approved-digest', 'a'.repeat(64)],
    { releasePhase: 'off', inspectRelease: () => { inspected++; return f.proof; } }), /release-off/);
  assert.equal(inspected, 0);
  await assert.rejects(capacityCommand(['deploy', ...f.args, '--approved-digest', 'a'.repeat(64), '--build-catalog', resolve(f.folder, 'prices.json')],
    { releasePhase: 'off', inspectRelease: () => { inspected++; return f.proof; } }), /release-off/);
  assert.equal(inspected, 0);
  await capacityCommand(['plan', ...f.args], f.deps); f.proof.ci.conclusion = 'failure';
  await assert.rejects(capacityCommand(['plan', ...f.args], f.deps), /exact-full-ci/);
});
test('deploy command connects per-function create admission to actual build-cost readback without exposing credentials', async t => {
  const f = fixture(t), plan = await capacityCommand(['plan', ...f.args], f.deps), now = Date.now();
  const catalog = { status: 200, checkedAt: new Date(now).toISOString(), service: { serviceId: '8B5D-EF7D-EB12' },
    data: { skus: ['cpu', 'ram'].map(dimension => ({ description: `E2 ${dimension} utilization per minute in europe-west3`,
      serviceRegions: ['europe-west3'], skuId: dimension, pricingInfo: [{ pricingExpression: { usageUnit: 'min',
        tieredRates: [{ unitPrice: { currencyCode: 'CZK', units: '0', nanos: 10000000 } }] } }] })) } };
  const pricing = resolve(f.folder, 'prices.json'); writeFileSync(pricing, JSON.stringify(catalog));
  writeCapacityCheckpoint(resolve(f.folder, 'artifact.json'), { source });
  const names = capacityEndpoints.map((_, i) => `projects/${p}/locations/europe-west3/builds/` + i.toString(16).padStart(32, '0'));
  let requests = 0;
  const port = { summary: () => ({ requests }), resources: () => ({ builds: names }), request: async r => { requests++;
    assert.equal(r.api, 'builds'); return { status: 200, data: { name: r.path.slice(4), status: 'SUCCESS',
      options: { machineType: 'E2_HIGHCPU_8' }, startTime: new Date(now).toISOString(), finishTime: new Date(now + 60000).toISOString() } }; } };
  const deps = { ...f.deps, port, operatorEmail: () => 'owner@example.invalid',
    deployFunctions: async (_root, _artifact, _proof, _port, _file, hooks) => {
      for (const [i, name] of capacityEndpoints.entries()) { await hooks.beforeCreate(name);
        await hooks.onFunction({ name: `projects/${p}/locations/europe-west3/functions/${name}`, buildConfig: { build: names[i] } }); }
      return { functions: 8, source };
    } };
  const result = await capacityCommand(['deploy', ...f.args, '--approved-digest', plan.planDigest, '--build-catalog', pricing], deps);
  assert.equal(result.buildCost.measuredStageAllowed, true); assert.equal(result.buildCost.finishedBuilds, 8); assert.equal(requests, 8);
});

test('cleanup command uses the original manifest bank and escrow after STOP instead of financing another workload', async t => {
  const f = fixture(t), plan = await capacityCommand(['plan', ...f.args], f.deps);
  const m = createCapacityManifest({ source, sessions: 100, projectNumber: n, appId: `1:${n}:web:` + 'b'.repeat(22), bounds: liveCapacityBounds(),
    ci: { ...f.proof.ci, mode: 'full', url: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/123' } });
  writeCapacityCheckpoint(resolve(f.folder, 'manifest.json'), m);
  writeCapacityCheckpoint(resolve(f.folder, 'installation.json'), { source, planDigest: plan.planDigest, private: { database: { uid: 'owned-original' } } });
  writeCapacityCheckpoint(resolve(f.folder, 'operator-settings.json'), { projectId: p, projectNumber: n, billingAccountName: 'billingAccounts/ABCDEF-123456' });
  const bank = new CapacityBank(m, resolve(f.folder, 'bank.json'));
  const escrow = prepareCapacityCleanupEscrow(m, bank, resolve(f.folder, 'cleanup-escrow.json'));
  bank.stop('previous-stage-failure'); escrow.close(); bank.close();
  let requests = 0;
  const port = { summary: () => ({ requests }), resources: () => ({}), request: async () => { requests++; return { status: 200, data: {} }; } };
  const result = await capacityCommand(['cleanup', ...f.args, '--approved-digest', plan.planDigest], { ...f.deps, port,
    teardownProject: async (actual, options) => {
      assert.equal(actual.digest, m.digest); assert.equal(options.escrow.remaining(), 650); assert.equal(options.port, port);
      assert.equal(options.ownership.users.length, 100); assert.equal(options.sourceMd5, null);
      await options.escrow.request('d'.repeat(64), () => options.port.request({}));
      return { complete: true, manifestDigest: m.digest, physicalProjectDeletionComplete: false };
    } });
  assert.equal(result.complete, true); assert.equal(requests, 1);
  const restored = new CapacityBank(m, resolve(f.folder, 'bank.json')); t.after(() => restored.close());
  assert.equal(restored.state.totals.attempts, 650); assert.equal(restored.state.status, 'stopped');
});

test('run command needs exact digest/private catalogs and explicit-off rejects before source inspection or credentials', async t => {
  const f = fixture(t), plan = await capacityCommand(['plan', ...f.args], f.deps), dir = resolve(f.folder, 'catalogs'); mkdirSync(dir);
  writeFileSync(resolve(dir, 'capacity-skus-1234-ABCD-EF12-CZK.json'), JSON.stringify({ service: { serviceId: '1234-ABCD-EF12' }, data: { skus: [] } }));
  const args = ['run', ...f.args, '--approved-digest', plan.planDigest, '--catalog-directory', dir];
  let inspected = 0;
  await assert.rejects(capacityCommand(args, { releasePhase: 'off', inspectRelease: () => { inspected++; return f.proof; } }), /release-off/);
  assert.equal(inspected, 0);
  const port = { summary: () => ({ requests: 0 }), resources: () => ({}) };
  const result = await capacityCommand(args, { ...f.deps, port, runProject: async (_r, proof, _b, p, directory, actualPort, catalogs) => {
    assert.equal(proof.commit, source); assert.equal(p.digest, plan.planDigest); assert.equal(directory, f.folder); assert.equal(actualPort, port);
    assert.equal(catalogs['1234-ABCD-EF12'].data.skus.length, 0); return { action: 'run', complete: true, stage: 100 };
  } }); assert.equal(result.stage, 100);
  assert.throws(() => parseCapacityCommand(args.map(a => a === dir ? 'docs/catalogs' : a)), /private-catalog/);
});

test('cleanup of interrupted bootstrap can create a cleanup-only manifest and prefinance650 slots without importing Auth or needing an app', async t => {
  const f = fixture(t), plan = await capacityCommand(['plan', ...f.args], f.deps);
  writeCapacityCheckpoint(resolve(f.folder, 'installation.json'), { source, planDigest: plan.planDigest, pending: 'indexes', steps: [{ response: { status: 200 } }],
    private: { database: { uid: 'owned-bootstrap-database' } } });
  writeCapacityCheckpoint(resolve(f.folder, 'operator-settings.json'), { projectId: p, projectNumber: n, billingAccountName: 'billingAccounts/ABCDEF-123456' });
  const port = { summary: () => ({ requests: 0 }), resources: () => ({}), history: () => [], request: async () => { throw Error('unplanned-transport'); } };
  const result = await capacityCommand(['cleanup', ...f.args, '--approved-digest', plan.planDigest], { ...f.deps, port,
    teardownProject: async (manifest, options) => {
      assert.equal(manifest.appId, null); assert.equal(options.cohort, null); assert.equal(options.sourceMd5, null); assert.equal(options.escrow.remaining(), 650);
      return { complete: true, manifestDigest: manifest.digest };
    } });
  assert.equal(result.complete, true);
});
