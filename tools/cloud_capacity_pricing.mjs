// Fresh public CZK prices, no free-tier discounts and no claim of an invoice cap.
import { digestCapacity, requireCapacity as check, verifyCapacityDigest } from './cloud_capacity_core.mjs';
import { liveCapacityBounds, capacitySetupReserveCzk } from './cloud_capacity_live.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';

export const capacityPriceSkus = Object.freeze({
  reads: ['EE2C-7FAC-5E08', 'A426-F0CD-D571', 'count'],
  writes: ['EE2C-7FAC-5E08', '9D00-3C45-7776', 'count'],
  deletes: ['EE2C-7FAC-5E08', 'D75A-8C75-253A', 'count'],
  storage: ['EE2C-7FAC-5E08', '18DA-09F6-A838', 'GiBy.mo'],
  cpu: ['152E-C115-5142', '085C-A237-027A', 's'],
  memory: ['152E-C115-5142', '600C-3782-6708', 'GiBy.s'],
  requests: ['152E-C115-5142', '2DA5-55D3-E679', 'count'],
  logs: ['5490-F7B7-8DF6', '143F-A1B0-E0BE', 'GiBy'],
  auth: ['DC5D-D207-FD2F', '25AA-EC24-EA10', 'count'],
  artifacts: ['149C-F9EC-3994', '8502-299A-ABAF', 'GiBy.mo'],
  secrets: ['EE82-7A5E-871C', '7756-ADEF-84F4', 'mo'],
  secretAccess: ['EE82-7A5E-871C', 'EBA7-264F-2D2C', 'count'],
});

export function capacityPriceProof(catalogs, now = Date.now()) {
  const rates = {}, catalogDigests = {};
  for (const [component, [service, skuId, unit]] of Object.entries(capacityPriceSkus)) {
    const catalog = catalogs[service], at = Date.parse(catalog?.checkedAt);
    check(catalog?.status === 200 && catalog.service?.serviceId === service && Array.isArray(catalog.data?.skus) &&
      !catalog.data.nextPageToken && Number.isFinite(at) && now >= at && now - at < 7 * 86400000, 'capacity-pricing-fresh-complete-catalog-required');
    const matches = catalog.data.skus.filter(s => s.skuId === skuId), price = matches[0]?.pricingInfo?.at(-1)?.pricingExpression;
    check(matches.length === 1 && price?.usageUnit === unit && price.tieredRates?.length > 0 &&
      price.tieredRates.every(t => t.unitPrice.currencyCode === 'CZK'), 'capacity-pricing-exact-czk-sku-required');
    const rate = Math.max(...price.tieredRates.map(t => Number(t.unitPrice.units) + (t.unitPrice.nanos ?? 0) / 1e9));
    check(Number.isFinite(rate) && rate > 0, 'capacity-pricing-positive-upper-tier-required');
    rates[component] = rate; catalogDigests[service] = hash(catalog);
  }
  // Every Europe-origin Cloud Run Internet destination must fit the preserved
  // conservative transfer allowance, not only the cheapest destination.
  const transfers = catalogs['152E-C115-5142'].data.skus.filter(s => s.description?.startsWith('Cloud Run Network Internet Data Transfer Out Europe to '));
  check(transfers.length > 0, 'capacity-pricing-network-destinations-required');
  for (const sku of transfers) {
    const price = sku.pricingInfo?.at(-1)?.pricingExpression;
    check(price?.usageUnit === 'GiBy' && price.tieredRates?.length && price.tieredRates.every(t =>
      t.unitPrice.currencyCode === 'CZK' && Number(t.unitPrice.units) + (t.unitPrice.nanos ?? 0) / 1e9 <= 7.5), 'capacity-pricing-network-allowance-exceeded');
  }
  for (const [endpoint, u] of Object.entries(liveCapacityBounds())) {
    const net = (u.reads + u.indexReadBatches) * rates.reads + u.writes * rates.writes + u.deletes * rates.deletes +
      u.cpuMillis / 1000 * rates.cpu + u.gibMillis / 1000 * rates.memory + u.egressBytes / 2 ** 30 * 7.5 +
      u.logBytes / 2 ** 30 * rates.logs + rates.requests + (endpoint.startsWith('auth.') ? rates.auth : 0);
    check(Math.ceil(net * 1e6) <= u.costMicros, 'capacity-pricing-request-reservation-too-small');
  }
  const setup = { finishedBuilds: 50, firestoreTenGibMonths: 10 * rates.storage, artifactEightGibMonths: 8 * rates.artifacts,
    twoSecretMonths: 2 * rates.secrets, secretAccess10000: 10000 * rates.secretAccess,
    sourceStorageAndOperations: 2, monitoringReadAllowance: 4, extraBuildLogsOneGib: rates.logs };
  const setupUpperCzk = Object.values(setup).reduce((a, b) => a + b, 0);
  check(setupUpperCzk <= capacitySetupReserveCzk && (420 + capacitySetupReserveCzk) * 1.21 <= 700, 'capacity-pricing-setup-envelope-exceeded');
  return digestCapacity({ v: 1, kind: 'capacity-current-czk-prices', checkedAt: new Date(now).toISOString(), rates, catalogDigests,
    setup, setupUpperCzk, setupReserveCzk: capacitySetupReserveCzk, operationCeilingCzk: 420, grossApprovalCzk: 1000,
    planningTaxFraction: .21, freeTierAssumed: false, actualInvoiceVerified: false,
    assumptions: { maximumArtifactBytes: 8 * 2 ** 30, maximumStorageGibMonths: 10,
      storageWindowHours: 1, sourceAllowanceCzk: 2, monitoringAllowanceCzk: 4,
      failedCleanupRequiresRecovery: true, monetaryHardCapGuaranteed: false } });
}

export function verifyCapacityStorageAllowance(manifest, prices, observed) {
  verifyCapacityDigest(prices);
  check(observed?.complete === true && Number.isSafeInteger(observed.artifactBytes) && observed.artifactBytes >= 0 &&
    observed.artifactBytes <= prices.assumptions.maximumArtifactBytes &&
    Number.isSafeInteger(manifest.limits.writes) && manifest.limits.writes <= 500000 &&
    manifest.limits.durationMs <= 1800000, 'capacity-pricing-storage-observation-required');
  // Native Firestore maximum1MiB/document +8MiB index entries. Even replacing
  // no documents, the entire charged write reservation held for one hour is
  // below10GiB-months using the shortest28-day month. This is a timed-run bound;
  // a cleanup failure is reported and must be recovered, not called zero cost.
  const gibMonths = manifest.limits.writes * 9 / 1024 / (28 * 24) * prices.assumptions.storageWindowHours;
  check(gibMonths <= prices.assumptions.maximumStorageGibMonths, 'capacity-pricing-storage-window-exceeded');
  return { complete: true, artifactBytes: observed.artifactBytes, worstReservedFirestoreGibMonths: gibMonths,
    basedOnMaximumNativeDocumentAndIndexBytes: true, cleanupWindowAssumedHours: prices.assumptions.storageWindowHours };
}

export async function inspectCapacityArtifactStorage(port) {
  const root = '/v1/projects/shoutout-capacity-20261201/locations/europe-west3/repositories/gcf-artifacts';
  let token, bytes = 0, files = 0;
  for (let page = 0; page < 16; page++) {
    const r = await port.request({ id: 'storage-proof/' + port.summary().requests, api: 'artifacts',
      path: root + '/files?pageSize=50' + (token ? '&pageToken=' + encodeURIComponent(token) : '') });
    check(r.status === 200 && Array.isArray(r.data.files), 'capacity-pricing-artifact-files-required');
    for (const file of r.data.files) {
      const size = Number(file.sizeBytes);
      check(file.name?.startsWith(root.slice(4) + '/files/') && Number.isSafeInteger(size) && size >= 0, 'capacity-pricing-foreign-artifact');
      bytes += size; files++; check(bytes <= 8 * 2 ** 30, 'capacity-pricing-artifact-storage-exceeded');
    }
    token = r.data.nextPageToken;
    if (!token) return { complete: true, artifactBytes: bytes, files };
  }
  throw Error('capacity-pricing-artifact-inventory-truncated');
}
