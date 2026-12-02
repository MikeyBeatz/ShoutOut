import test from 'node:test';
import assert from 'node:assert/strict';
import { capacityPriceProof, verifyCapacityStorageAllowance, inspectCapacityArtifactStorage } from './cloud_capacity_pricing.mjs';
import { createCapacityManifest } from './cloud_capacity_core.mjs';
import { capacityResourceRequest } from './cloud_capacity_resources.mjs';

import { testCapacityCatalogs as fixture } from './cloud_capacity_test_helpers.mjs';

test('fresh CZK upper tiers cover every request and setup inside unchanged1000CZK approval without free credits', () => {
  const f = fixture(), prices = capacityPriceProof(f.catalogs, f.now);
  assert(prices.setupUpperCzk < 115); assert.equal(prices.freeTierAssumed, false); assert.equal(prices.actualInvoiceVerified, false);
  const m = createCapacityManifest({ source: 'a'.repeat(40) });
  const storage = verifyCapacityStorageAllowance(m, prices, { complete: true, artifactBytes: 1234 });
  assert(storage.worstReservedFirestoreGibMonths < 10); assert.equal(storage.cleanupWindowAssumedHours, 1);
  assert.throws(() => verifyCapacityStorageAllowance(m, prices, { complete: true, artifactBytes: 9 * 2 ** 30 }), /storage-observation/);
});
test('stale/incomplete/mixed currency, increased prices or out-of-allowance egress reject admission', () => {
  for (const change of [f => f.catalogs['EE2C-7FAC-5E08'].checkedAt = new Date(f.now - 8 * 86400000).toISOString(),
    f => f.catalogs['EE2C-7FAC-5E08'].data.nextPageToken = 'more',
    f => f.catalogs['EE2C-7FAC-5E08'].data.skus[0].pricingInfo[0].pricingExpression.tieredRates[1].unitPrice.currencyCode = 'USD',
    f => f.catalogs['152E-C115-5142'].data.skus[0].pricingInfo[0].pricingExpression.tieredRates[1].unitPrice.units = '1',
    f => f.catalogs['152E-C115-5142'].data.skus.at(-1).pricingInfo[0].pricingExpression.tieredRates[0].unitPrice.units = '8']) {
    const f = fixture(); change(f); assert.throws(() => capacityPriceProof(f.catalogs, f.now), /capacity-pricing-/);
  }
});
test('complete bounded artifact file inventory includes build caches and refuses unexpected repositories and truncation', async () => {
  const root = '/v1/projects/shoutout-capacity-20261201/locations/europe-west3/repositories/gcf-artifacts', calls = [];
  const port = { summary: () => ({ requests: calls.length }), request: async r => { calls.push(r); capacityResourceRequest(r.api, 'GET', r.path);
    return { status: 200, data: { files: [{ name: root.slice(4) + '/files/one', sizeBytes: '1024' }], ...(calls.length === 1 ? { nextPageToken: 'next' } : {}) } }; } };
  const observed = await inspectCapacityArtifactStorage(port); assert.equal(observed.artifactBytes, 2048); assert.equal(observed.files, 2);
  assert.throws(() => capacityResourceRequest('artifacts', 'GET', root.replace('gcf-artifacts', 'foreign') + '/files?pageSize=50'), /not-approved/);
  await assert.rejects(inspectCapacityArtifactStorage({ summary: () => ({ requests: 0 }), request: async () => ({ status: 200, data: { files: [], nextPageToken: 'forever' } }) }), /truncated/);
});
