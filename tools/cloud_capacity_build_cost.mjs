// CZK catalog arithmetic and real finished-build accounting. Not a billing cap.
import { existsSync } from 'node:fs';
import { capacityBuildName } from './cloud_capacity_resources.mjs';
import { capacitySetupReserveCzk } from './cloud_capacity_live.mjs';
import { requireCapacity as check, digestCapacity, verifyCapacityDigest } from './cloud_capacity_core.mjs';
import { runnerDigest as hash, writeCapacityCheckpoint, readCapacityCheckpoint } from './cloud_capacity_runner.mjs';

export function capacityBuildPriceProof(catalog, now = Date.now()) {
  check(catalog?.status === 200 && catalog.service?.serviceId === '8B5D-EF7D-EB12' &&
    Array.isArray(catalog.data?.skus) && !catalog.data.nextPageToken && Number.isFinite(Date.parse(catalog.checkedAt)) &&
    now >= Date.parse(catalog.checkedAt) && now - Date.parse(catalog.checkedAt) < 7 * 86400000, 'capacity-build-current-catalog-required');
  const rate = dimension => {
    const matches = catalog.data.skus.filter(s => s.description === `E2 ${dimension} utilization per minute in europe-west3` && s.serviceRegions?.includes('europe-west3'));
    check(matches.length === 1, 'capacity-build-price-sku-ambiguous');
    const sku = matches[0], price = sku.pricingInfo?.at(-1)?.pricingExpression;
    check(price?.usageUnit === 'min' && price.tieredRates?.length > 0 && price.tieredRates.every(row => row.unitPrice.currencyCode === 'CZK'), 'capacity-build-czk-price-required');
    const value = Math.max(...price.tieredRates.map(row => Number(row.unitPrice.units) + row.unitPrice.nanos / 1e9));
    check(value > 0 && Number.isFinite(value), 'capacity-build-positive-price-required');
    return { skuId: sku.skuId, czkPerMinute: value };
  };
  return digestCapacity({ v: 1, kind: 'capacity-build-czk-proof', catalogDigest: hash(catalog), checkedAt: catalog.checkedAt,
    region: 'europe-west3', cpu: rate('cpu'), memory: rate('ram'), freeTierAssumed: false });
}

// Only the family covered by the verified catalog. A known CPU count is not
// evidence that an unpriced machine family has the same hourly rate.
const shapes = { UNSPECIFIED: [2, 8], E2_MEDIUM: [2, 8], E2_HIGHCPU_8: [8, 8], E2_HIGHCPU_32: [32, 32] };
export function capacityFinishedBuildCost(prices, build, ownedNames) {
  verifyCapacityDigest(prices);
  check(capacityBuildName(build?.name) && ownedNames.includes(build.name) && build.status === 'SUCCESS' &&
    !build.options?.pool?.name && !build.options?.workerPool, 'capacity-build-finished-owned-default-pool-required');
  const machineType = build.options?.machineType ?? 'UNSPECIFIED', shape = shapes[machineType];
  check(shape, 'capacity-build-unknown-machine');
  const start = Date.parse(build.startTime), end = Date.parse(build.finishTime);
  check(Number.isFinite(start) && Number.isFinite(end) && end >= start && end - start <= 3600000,
    'capacity-build-time-outside-bootstrap-envelope');
  // Two extra whole minutes cover minimum/rounding and metadata uncertainty.
  const reservedMinutes = Math.ceil((end - start) / 60000) + 2;
  return { name: build.name, machineType, cpu: shape[0], memoryGibUpper: shape[1], elapsedMillis: end - start, reservedMinutes,
    czkUpper: reservedMinutes * (shape[0] * prices.cpu.czkPerMinute + shape[1] * prices.memory.czkPerMinute),
    images: (build.results?.images ?? []).map(row => ({ name: row.name, digest: row.digest })) };
}

export function createCapacityBuildBudget(source, prices, file) {
  verifyCapacityDigest(prices); check(/^[a-f0-9]{40}$/.test(source ?? ''), 'capacity-build-source-required');
  const state = existsSync(file) ? readCapacityCheckpoint(file) : { source, priceDigest: prices.digest, created: [], builds: {} };
  check(state.source === source && state.priceDigest === prices.digest, 'capacity-build-budget-restart-mismatch');
  const save = () => writeCapacityCheckpoint(file, state); save();
  const total = () => Object.values(state.builds).reduce((sum, build) => sum + build.czkUpper, 0);
  return {
    beforeCreate(name) {
      check(state.created.length < 8 && !state.created.includes(name) && state.created.length === Object.keys(state.builds).length,
        'capacity-build-observation-before-next-create');
      // Only one as-yet-unobserved build can exist. Even its conservative
      // one-hour32CPU32GiB cost +setup/tail allowance fits the original
      // gross budget with30% reserve. Measurement is disallowed above50CZK
      // finished builds; none of its420CZK operations run during bootstrap.
      const unknownOneHour = 62 * 32 * (prices.cpu.czkPerMinute + prices.memory.czkPerMinute);
      check((total() + unknownOneHour + capacitySetupReserveCzk) * 1.21 <= 700, 'capacity-build-bootstrap-budget-exhausted');
      state.created.push(name); save();
    },
    observe(name, build, ownedNames) {
      check(state.created.includes(name), 'capacity-build-create-intent-required');
      const row = capacityFinishedBuildCost(prices, build, ownedNames), previous = state.builds[name];
      check(!previous || hash(previous) === hash(row), 'capacity-build-incarnation-changed');
      check(!Object.entries(state.builds).some(([key, value]) => key !== name && value.name === row.name), 'capacity-build-duplicate');
      state.builds[name] = row; save(); check(total() <= 50, 'capacity-build-measurement-allowance-exceeded'); return row;
    },
    summary() { return { source, priceDigest: prices.digest, creates: state.created.length, finishedBuilds: Object.keys(state.builds).length,
      finishedBuildCzkUpper: total(), measuredStageAllowed: state.created.length === 8 && Object.keys(state.builds).length === 8 && total() <= 50,
      actualBillVerified: false }; },
  };
}
