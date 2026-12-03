import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { createCapacityPreparedFixture } from './cloud_capacity_prepared_fixture.mjs';
import { runCapacityCloudStage } from './cloud_capacity_stage.mjs';
import { runCapacityHostProbe } from './cloud_capacity_host_probe.mjs';
import { isCapacityTimingDiagnostics } from './cloud_capacity_timing.mjs';

const output = () => resolve(import.meta.dirname, '../build/cooperative-host-' + randomUUID() + '.json');

test('cooperative stage rejects forged diagnostics, legacy storage and nonlocal ports before a stage file or request', async () => {
  const f = createCapacityPreparedFixture({ realClock: true, storageFormat: 'append-v1', cooperativeLaunch: true });
  try {
    assert(isCapacityTimingDiagnostics(f.diagnostics));
    for (const [options, dependencies] of [
      [{ ...f.options, cooperativeLaunch: 'true' }, f.dependencies],
      [{ ...f.options, cooperativeLaunch: true, storageFormat: undefined }, f.dependencies],
      [{ ...f.options, cooperativeLaunch: false }, f.dependencies],
      [{ ...f.options, diagnostics: { record() {}, snapshot() {} } }, f.dependencies],
      [f.options, { ...f.dependencies, localOnly: false }],
    ]) await assert.rejects(runCapacityCloudStage(f.manifest, f.authorization, options, dependencies), /cooperative-/);
    assert.equal(existsSync(resolve(f.directory, 'stage.json')), false);
    assert.equal(existsSync(resolve(f.directory, 'bank.json')), false);
    assert.equal(f.counts().mockPortRequests, 0);
    assert.equal(f.campaign.summary().chargedCostMicros, 0);
  } finally { await f.dispose(); }
});

test('cooperative fixture is explicit real-clock append only and default fixtures retain no diagnostic state', async () => {
  for (const options of [{ cooperativeLaunch: true }, { realClock: true, cooperativeLaunch: true },
    { storageFormat: 'append-v1', cooperativeLaunch: true }, { realClock: true, storageFormat: 'append-v1', cooperativeLaunch: 1 }])
    assert.throws(() => createCapacityPreparedFixture(options), /cooperative-fixture-/);
  const f = createCapacityPreparedFixture();
  try {
    assert.equal(f.cooperativeLaunch, false); assert.equal(f.diagnostics, undefined);
    assert(!Object.hasOwn(f.options, 'cooperativeLaunch')); assert(!Object.hasOwn(f.options, 'diagnostics'));
  } finally { await f.dispose(); }
});

test('cooperative host passes genuine diagnostic context and preserves a rejected partial timing report without accepting it', async () => {
  const path = output();
  try {
    const report = await runCapacityHostProbe({ realClock: true, output: path, storageFormat: 'append-v1', cooperativeLaunch: true }, {
      fixtureFactory: options => {
        assert.deepEqual(options, { realClock: true, storageFormat: 'append-v1', cooperativeLaunch: true });
        return createCapacityPreparedFixture(options);
      },
      stage: async (_manifest, _authorization, options) => {
        assert.equal(options.cooperativeLaunch, true); assert(isCapacityTimingDiagnostics(options.diagnostics));
        options.diagnostics.record('launch', { at: Date.now(), plannedAtMs: 0, actualStartMs: 1, running: 1 });
        throw Error('bounded-cooperative-startup-stop');
      },
    });
    assert.equal(report.acceptedLocalHostMeasurement, false); assert.equal(report.cooperativeLaunch, true);
    assert.equal(report.timingDiagnostics.counts.launch, 1);
    assert.equal(report.fixtureDisposed, true); assert.equal(report.physicalProviderRequests, 0);
    assert.equal(report.registeredAccounts, 0); assert.equal(report.httpRequests, 0);
    assert.equal(report.cloudCapacityVerified, false); assert.equal(report.actualInvoiceVerified, false);
    assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), report);
  } finally { if (existsSync(path)) rmSync(path); }
});

test('host rejects ambiguous cooperative configuration before constructing a fixture', async () => {
  for (const options of [{ cooperativeLaunch: true }, { cooperativeLaunch: false, storageFormat: 'append-v1' },
    { cooperativeLaunch: 1, storageFormat: 'append-v1' }]) {
    let built = false;
    await assert.rejects(runCapacityHostProbe({ realClock: true, output: output(), ...options },
      { fixtureFactory: () => { built = true; throw Error('must-not-build'); } }), /host-probe-/);
    assert.equal(built, false);
  }
});
