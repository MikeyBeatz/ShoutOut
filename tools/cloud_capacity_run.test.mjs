import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { createCapacityManifest } from './cloud_capacity_core.mjs';
import { liveCapacityBounds } from './cloud_capacity_live.mjs';
import { capacityEndpoints } from '../functions/capacity_profile.js';
import { testCapacityFolder, testCapacityCatalogs } from './cloud_capacity_test_helpers.mjs';
import { runCapacityProject, capacityExplainQueries } from './cloud_capacity_run.mjs';
import { writeCapacityCheckpoint, readCapacityCheckpoint } from './cloud_capacity_runner.mjs';
import { runCapacityCloudStage } from './cloud_capacity_stage.mjs';

const source = 'a'.repeat(40), p = 'shoutout-capacity-20261201', n = '256947301604', app = `1:${n}:web:` + 'b'.repeat(22);
function fixture(t) {
  const directory = testCapacityFolder(t), file = name => resolve(directory, name + '.json'), order = [];
  const manifest = createCapacityManifest({ source, sessions: 100, projectNumber: n, appId: app, bounds: liveCapacityBounds(),
    ci: { headSha: source, status: 'completed', conclusion: 'success', mode: 'full', url: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/123' } });
  const plan = { digest: 'c'.repeat(64) }, artifact = { digest: 'd'.repeat(64), source, endpoints: capacityEndpoints };
  const installation = { source, planDigest: plan.digest, phase: 'installed-not-deployed', private: { config: { projectId: p, appId: app }, debugToken: 'MUST-NOT-EXPORT' } };
  for (const [name, data] of Object.entries({ manifest, artifact, installation, deployment: { digest: artifact.digest, phase: 'deployed', ready: capacityEndpoints,
    uploadStarted: true, zipSha256: 'e'.repeat(64), pinnedSource: { generation: '1' }, zipMd5: 'owned-md5' },
    'build-cost': { source, created: capacityEndpoints, builds: Object.fromEntries(capacityEndpoints.map(e => [e, { czkUpper: 1 }])) },
    'operator-settings': { projectId: p, projectNumber: n, currencyCode: 'CZK', billingAccountName: 'billingAccounts/ABCDEF-123456' } })) writeCapacityCheckpoint(file(name), data);
  const calls = [], port = { summary: () => ({ requests: calls.length }), resources: () => ({}), history: () => [], request: async r => { calls.push(r);
    return { status: 200, data: r.api === 'auth' ? { client: { permissions: { disabledUserSignup: true, disabledUserDeletion: true } } } :
      { billingEnabled: true, billingAccountName: 'billingAccounts/ABCDEF-123456' } }; } };
  const deps = { verifyArtifact: () => order.push('artifact'), accessToken: async () => 'MUST-NOT-EXPORT',
    artifactStorage: async () => ({ complete: true, artifactBytes: 1234 }),
    readiness: async (_m, _a, _i, _p, _port, options) => { order.push('ready-' + options.expectedPublications);
      assert.equal(options.includeIndexes, options.expectedPublications === 200 ? false : undefined);
      return { ready: true, evidenceDigest: 'f'.repeat(64), manifestDigest: manifest.digest }; },
    installCohort: async () => { order.push('cohort'); writeCapacityCheckpoint(file('cohort'), { digest: manifest.digest }); },
    explain: async (_port, parent, query) => { order.push('explain'); assert(query.select.fields.every(f => f.fieldPath === '__name__')); assert(parent.startsWith('projects/' + p + '/')); return { indexEntriesScanned: 200 }; },
    teardown: async (_m, opts) => { order.push('cleanup'); assert.equal(opts.port, port); return { complete: true, manifestDigest: manifest.digest }; },
    evaluate: report => ({ stage: 100, complete: report.complete, higherStageAuthorized: false }),
    runStage: async (actual, authorization, options) => {
      assert.equal(actual.digest, manifest.digest); assert.equal(options.priorManagementRequests.at(-1).state, 'uncertain');
      assert.equal(authorization.operationCzkCeiling, 420); await options.prepareCohort({ port });
      const proof = await options.verifySeededReadiness({ port, registry: { digest: manifest.digest } }); assert.match(proof.evidenceDigest, /^[a-f0-9]{64}$/);
      await options.cleanup({ escrow: {}, ownership: { digest: manifest.digest } });
      writeCapacityCheckpoint(file('supervision'), { digest: manifest.digest });
      return { complete: true, cleanupComplete: true };
    } };
  return { manifest, plan, directory, file, order, deps, port, installation, run: () => runCapacityProject('.', { commit: source }, { source }, plan, directory, port, testCapacityCatalogs().catalogs, deps) };
}
test('one connected command binds budget/source, checks initial readiness before cohort, rechecks200 sources and Explain, then cleans and evaluates', async t => {
  const f = fixture(t), result = await f.run();
  assert.equal(result.complete, true); assert.equal(result.higherStageAuthorized, false);
  assert.deepEqual(f.order.slice(0, 4), ['artifact', 'ready-0', 'cohort', 'ready-200']); assert.equal(f.order.at(-1), 'cleanup');
  assert.equal(f.order.filter(x => x === 'explain').length, capacityExplainQueries(f.manifest).length);
  assert.equal(readCapacityCheckpoint(f.file('evaluation')).stage, 100);
  assert.equal(readCapacityCheckpoint(f.file('seeded-readiness')).preCohortIndexEvidenceDigest, 'f'.repeat(64));
  assert(!readFileSync(f.file('authorization'), 'utf8').includes('MUST-NOT-EXPORT'));
});
test('unproven price/build or changed billing prevents cohort creation and the concrete stage still owns cleanup', async t => {
  const f = fixture(t), cost = readCapacityCheckpoint(f.file('build-cost')); cost.builds.createShout.czkUpper = 999;
  writeCapacityCheckpoint(f.file('build-cost'), cost); await assert.rejects(f.run(), /installed-source-and-budget/); assert.equal(f.order.length, 0);
  const g = fixture(t); let cleaned = 0;
  g.port.request = async () => ({ status: 200, data: { billingEnabled: true, billingAccountName: 'billingAccounts/FOREIGN' } });
  g.deps.runStage = async (_m, _a, options) => { try { await options.prepareCohort({ port: g.port }); }
    finally { await options.cleanup({ escrow: {}, ownership: { digest: g.manifest.digest } }); cleaned++; } };
  await assert.rejects(g.run(), /billing-link-changed/); assert.equal(cleaned, 1); assert(!g.order.includes('cohort'));
});

test('an ordinary run refuses the stopped bank before any attempt to rerun or clean the project', async t => {
  const f = fixture(t); writeCapacityCheckpoint(f.file('bank'), { status: 'stopped' });
  await assert.rejects(f.run(), /stopped-recovery-required/); assert.deepEqual(f.order, ['artifact']);
  const g = fixture(t); writeCapacityCheckpoint(g.file('bank'), { status: 'running', preflightRecovery: { proofDigest: 'a'.repeat(64) } });
  await assert.rejects(g.run(), /recovered-bank-already-consumed/); assert.deepEqual(g.order, ['artifact']);
});
test('Explain coverage uses actual directory range shapes for three maintained generations, movement, promo and read downloads', t => {
  const f = fixture(t), queries = capacityExplainQueries(f.manifest);
  assert.equal(queries.filter(q => q.label.includes('-directory-')).length, 6);
  assert.equal(queries.filter(q => q.label.startsWith('read-')).length, 4);
  assert(queries.every(q => q.query.limit > 0 && q.query.limit <= 202));
  const q = queries[0].query; assert.equal(q.where.compositeFilter.filters.length, 4);
  assert.deepEqual(q.orderBy.map(row => row.field.fieldPath), ['latCell', 'lonCell']);
});

test('root orchestration drives the actual durable stage bank, oversight and financed callbacks with owned mock workload ports', async t => {
  const f = fixture(t); let before, after;
  f.deps.runStage = (m, authorization, options) => runCapacityCloudStage(m, authorization, options, {
    withIdentity: async (_m, _a, _b, _config, run) => run({ identity: {}, metrics: { wireRequests: 0 } }),
    createAdapter: () => ({ invoke() { throw Error('unplanned-work'); }, close() {}, metrics: () => ({ requests: 0, attempts: [] }) }),
    createSeed: () => ({ run: async () => Array.from({ length: 200 }, (_, id) => ({ id })) }),
    createWorkflow: () => ({ payload() {}, onResult() {}, summary: () => ({ actions: 0 }) }),
    runSchedule: async (_m, { bank }) => { before = bank.state.totals.attempts; bank.startSchedule(Date.now()); return { complete: true, samples: [] }; },
    waitRecovery: async () => ({ fixtureNoWallClockWait: true }),
  });
  f.deps.finishMeasurements = async ({ supervisor }) => { after = supervisor.summary().metricPolls; return { fixture: true }; };
  f.deps.teardown = async (_m, { escrow }) => { await escrow.request('1'.repeat(64), async () => ({ absent: true })); return { complete: true, manifestDigest: f.manifest.digest }; };
  const report = await f.run(); assert.equal(report.complete, true); assert(before > 660); assert.equal(after, 10);
  const bank = readCapacityCheckpoint(f.file('bank')); assert.equal(bank.status, 'complete');
  assert.equal(bank.operations['management/prior/0'].status, 'done');
  assert(Object.values(bank.operations).every(op => op.status === 'done'));
  assert.equal(readCapacityCheckpoint(f.file('stage')).phase, 'cleaned');
});
