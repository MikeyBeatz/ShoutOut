import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { testCapacityFolder } from './cloud_capacity_test_helpers.mjs';
import { capacityBuildPriceProof, capacityFinishedBuildCost, createCapacityBuildBudget } from './cloud_capacity_build_cost.mjs';

const now = Date.parse('2026-12-02T00:00:00Z'), source = 'a'.repeat(40), p = 'shoutout-capacity-20261201';
function catalog() { return { status: 200, checkedAt: new Date(now).toISOString(), service: { serviceId: '8B5D-EF7D-EB12' },
  data: { skus: ['cpu', 'ram'].map(dimension => ({ description: `E2 ${dimension} utilization per minute in europe-west3`,
    serviceRegions: ['europe-west3'], skuId: dimension, pricingInfo: [{ pricingExpression: { usageUnit: 'min',
      tieredRates: [{ unitPrice: { currencyCode: 'CZK', units: '0', nanos: dimension === 'cpu' ? 42034054 : 9194949 } }] } }] })) } }; }
const build = (i = 0, type = 'E2_HIGHCPU_8', minutes = 2) => ({ name: `projects/${p}/locations/europe-west3/builds/` + i.toString(16).padStart(32, '0'),
  status: 'SUCCESS', options: { machineType: type }, startTime: new Date(now).toISOString(), finishTime: new Date(now + minutes * 60000).toISOString() });
test('build prices bind a complete fresh Frankfurt CZK catalog and refuse unknown prices/free-tier assumptions', () => {
  const c = catalog(), prices = capacityBuildPriceProof(c, now); assert.equal(prices.freeTierAssumed, false);
  assert.throws(() => capacityBuildPriceProof(c, now + 8 * 86400000), /current-catalog/);
  c.data.skus[0].pricingInfo[0].pricingExpression.tieredRates[0].unitPrice.currencyCode = 'USD';
  assert.throws(() => capacityBuildPriceProof(c, now), /czk-price/);
});
test('finished accounting uses observed machine/time, charges padding and rejects foreign/unknown/private or unfinished builds', () => {
  const prices = capacityBuildPriceProof(catalog(), now), b = build(), row = capacityFinishedBuildCost(prices, b, [b.name]);
  assert.equal(row.reservedMinutes, 4); assert.equal(row.cpu, 8); assert(row.czkUpper > 1);
  for (const patch of [{ status: 'WORKING' }, { options: { machineType: 'C4_NEW' } }, { options: { machineType: 'N1_HIGHCPU_8' } },
    { finishTime: new Date(now + 61 * 60000).toISOString() },
    { options: { pool: { name: 'foreign-private-pool' } } }]) assert.throws(() => capacityFinishedBuildCost(prices, { ...b, ...patch }, [b.name]));
  assert.throws(() => capacityFinishedBuildCost(prices, b, []), /owned/);
});
test('no second build without observation, exactly8 builds before load, immutable restart accounting, expensive bootstrap blocks measurement', t => {
  const prices = capacityBuildPriceProof(catalog(), now), file = resolve(testCapacityFolder(t), 'build-cost'), budget = createCapacityBuildBudget(source, prices, file);
  budget.beforeCreate('f0'); assert.throws(() => budget.beforeCreate('f1'), /observation/);
  const first = build(); budget.observe('f0', first, [first.name]);
  const reopened = createCapacityBuildBudget(source, prices, file); reopened.observe('f0', first, [first.name]);
  for (let i = 1; i < 8; i++) { const b = build(i); reopened.beforeCreate('f' + i); reopened.observe('f' + i, b, [b.name]); }
  assert.equal(reopened.summary().measuredStageAllowed, true); assert.equal(reopened.summary().actualBillVerified, false);
  assert.throws(() => reopened.beforeCreate('f8'), /observation/);
  const costly = createCapacityBuildBudget(source, prices, file + '-costly'), big = build(0, 'E2_HIGHCPU_32', 59);
  costly.beforeCreate('big'); assert.throws(() => costly.observe('big', big, [big.name]), /allowance/);
  assert.equal(costly.summary().measuredStageAllowed, false);
});
