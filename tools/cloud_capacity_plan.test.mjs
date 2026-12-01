import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCloudCapacityPlan, costEnvelope, requiredCostComponents } from './cloud_capacity_plan.mjs';

test('proposed cohorts conserve calls and reading without authorizing execution', () => {
  const plan = buildCloudCapacityPlan();
  assert.equal(plan.executionAllowed, false);
  assert.deepEqual(plan.stages.map(s => s.sessions), [100, 500, 1000, 2500, 5000]);
  assert.deepEqual(plan.totals, { logicalActions: 146783, externalAttemptCeiling: 440349, durationSeconds: 4200 });
  const peak = plan.stages.at(-1);
  assert.equal(peak.endpointActions.getFeedPage, 45000);
  assert.equal(peak.logicalActions, 80650);
  assert.equal(peak.endpointActions.getReadStatePage, 15000);
  assert.equal(peak.actions.feedMovement, 20000);
  assert.equal(peak.newsSignalLogicalSubscriptions, 155000);
  for (const stage of plan.stages) {
    assert.equal(stage.newLocalReadMarkers, stage.uploadedNewMarkers + stage.pendingAtEnd);
    assert.equal(Object.values(stage.endpointActions).reduce((a, b) => a + b), stage.logicalActions);
  }
});

test('busy controls, retries and phase durations are explicit separate budgets', () => {
  const quiet = buildCloudCapacityPlan({ stages: [5000], maxExternalAttempts: 1 });
  const busy = buildCloudCapacityPlan({ stages: [5000], newsMode: 'busy-bound' });
  assert.equal(busy.stages[0].actions.news, 800000);
  assert.equal(busy.stages[0].logicalActions - quiet.stages[0].logicalActions, 800000);
  assert.equal(quiet.totals.logicalActions, quiet.totals.externalAttemptCeiling);
  const short = buildCloudCapacityPlan({ stages: [100], steadySeconds: 16, newsMode: 'busy-bound' });
  assert.equal(short.stages[0].actions.news, 600);
  assert.equal(short.totals.durationSeconds, 256);
  assert.equal(quiet.stages[0].sustainedSizing.find(s => s.endpoint === 'getFeedPage').startupArrivalRps, 5000 / 120);
  const downloads = quiet.stages[0].sustainedSizing.find(s => s.endpoint === 'getReadStatePage');
  assert.equal(downloads.averageRps, 15000 / 600);
  assert.equal(downloads.startupArrivalRps, 10000 / 120);
  assert.equal(downloads.refreshArrivalRps, 5000 / 60);
});

test('unknown, duplicate, unsafe and accidentally live plan arguments fail', () => {
  for (const options of [{ apply: true }, { stages: [] }, { stages: [5000, 100] }, { stages: [100, 100] },
    { stages: [5001] }, { stages: [0] }, { rampSeconds: 0 }, { steadySeconds: Infinity },
    { recoverySeconds: 1.2 }, { maxExternalAttempts: 0 }, { newsMode: 'automatic' }]) {
    assert.throws(() => buildCloudCapacityPlan(options));
  }
});

const prices = () => requiredCostComponents.map(name => ({ name, quantity: 10, czkPerUnit: .5,
  basis: 'Synthetic arithmetic test, not a real tariff or approval.' }));

test('missing costs cannot be reported as zero or as a budget pass', () => {
  const partial = costEnvelope({ components: [], budgetCzk: 100, reserveFraction: .3 });
  assert.equal(partial.totalCzk, null); assert.equal(partial.arithmeticFits, null);
  assert.equal(partial.executionAllowed, false); assert.equal(partial.missing.length, 15);
  const components = prices(); components[0].quantity = null; components[1].czkPerUnit = null;
  const r = costEnvelope({ components, budgetCzk: 100, reserveFraction: .3 });
  assert.deepEqual(r.missing, ['documentReads', 'indexReadBatches']); assert.equal(r.totalCzk, null);
});

test('reserve is deducted from allowance and is not an authorization or billing cap', () => {
  const r = costEnvelope({ components: prices(), budgetCzk: 100, reserveFraction: .3 });
  assert.equal(r.totalCzk, 75); assert.equal(r.planningAllowanceCzk, 70);
  assert.equal(r.arithmeticFits, false); assert.equal(r.executionAllowed, false);
  assert.equal(costEnvelope({ components: prices(), budgetCzk: 100, reserveFraction: .25 }).arithmeticFits, true);
});

test('invalid prices, missing basis, duplicate meters and overflow fail closed', () => {
  for (const patch of [{ quantity: -1 }, { quantity: NaN }, { czkPerUnit: undefined },
    { basis: '' }, { quantity: Number.MAX_VALUE, czkPerUnit: 2 }, { name: 'unknown' }]) {
    const components = prices(); Object.assign(components[0], patch);
    assert.throws(() => costEnvelope({ components, budgetCzk: 100, reserveFraction: .3 }));
  }
  assert.throws(() => costEnvelope({ components: [...prices(), prices()[0]], budgetCzk: 100, reserveFraction: .3 }));
  assert.throws(() => costEnvelope({ components: prices(), budgetCzk: 0, reserveFraction: .3 }));
  assert.throws(() => costEnvelope({ components: prices(), budgetCzk: 100, reserveFraction: 1 }));
});

test('offline contract names still correspond to deployed callable source exports', () => {
  const host = readFileSync(new URL('../functions/read_sync_host.js', import.meta.url), 'utf8');
  for (const endpoint of ['syncReadBatch', 'getReadStatePage']) assert(host.includes(`export const ${endpoint} = onCall`));
});
