import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, rmSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseCapacityHostProbe, runCapacityHostProbe } from './cloud_capacity_host_probe.mjs';
import { createCapacityPreparedFixture, capacityPreparedSourceInputs } from './cloud_capacity_prepared_fixture.mjs';
import { beginCapacityCheckpointProbe, writeCapacityCheckpoint as write, runnerDigest as hash } from './cloud_capacity_runner.mjs';
import { CapacityBank } from './cloud_capacity_core.mjs';

const output = () => resolve(import.meta.dirname, '../build/host-probe-' + randomUUID() + '.json');
test('host probe accepts only real clock and a fresh local build JSON, before creating any fixture', () => {
  const path = output();
  assert.deepEqual(parseCapacityHostProbe(['--real-clock', '--output', path]), { realClock: true, output: path });
  assert.deepEqual(parseCapacityHostProbe(['--real-clock', '--append-journal', '--output', path]),
    { realClock: true, output: path, storageFormat: 'append-v1' });
  assert.deepEqual(parseCapacityHostProbe(['--real-clock', '--append-journal', '--cooperative-launch', '--output', path]),
    { realClock: true, output: path, storageFormat: 'append-v1', cooperativeLaunch: true });
  for (const args of [[], ['--output', path], ['--real-clock', '--output', 'https://example.invalid/report.json'],
    ['--real-clock', '--output', '\\\\server\\share\\report.json'], ['--real-clock', '--output', resolve(import.meta.dirname, '../docs/report.json')],
    ['--real-clock', '--output', path, '--project', 'any'], ['--real-clock', '--output', path, '--duration', '1'],
    ['--real-clock', '--url', 'https://example.invalid'], ['--real-clock', '--append-journal', '--append-journal', '--output', path],
    ['--real-clock', '--output', path, '--append-journal'], ['--real-clock', '--append-journal', '--output', path, '--duration', '1'],
    ['--real-clock', '--cooperative-launch', '--output', path],
    ['--real-clock', '--append-journal', '--cooperative-launch', '--cooperative-launch', '--output', path],
    ['--real-clock', '--append-journal', '--output', path, '--cooperative-launch']])
    assert.throws(() => parseCapacityHostProbe(args), /host-probe/);
  assert.equal(existsSync(path), false);
});

test('real-clock host probe preserves partial journals on rejection before initial escrow without claiming cloud readiness', async () => {
  const path = output(); let closed = false, disposed = false;
  try {
    const record = await runCapacityHostProbe({ realClock: true, output: path }, {
      fixtureFactory: options => {
        assert.deepEqual(options, { realClock: true });
        const f = createCapacityPreparedFixture(options);
        const dispose = f.dispose; f.dispose = async () => { await dispose(); disposed = true; }; return f;
      },
      stage: async () => { throw Error('early-local-stop-before-escrow'); },
      checkpointProbe: () => { const p = beginCapacityCheckpointProbe(); return { snapshot: p.snapshot, close() { closed = true; p.close(); } }; },
    });
    assert.equal(record.acceptedLocalHostMeasurement, false); assert.equal(record.fixtureDisposed, true);
    assert.equal(record.physicalProviderRequests, 0); assert.equal(record.registeredAccounts, 0);
    assert.equal(record.cloudCapacityVerified, false); assert.equal(record.actualInvoiceVerified, false);
    assert.equal(record.aggregate.bank.available, false); assert.equal(record.aggregate.bank.reason, 'not-created');
    assert.equal(record.aggregate.stage.available, false); assert.equal(record.aggregate.campaign.chargedCostMicros, 0);
    assert(!Object.hasOwn(record.aggregate.campaign, 'bankPath'));
    assert.equal(record.localCheckpointIO.checkpointWrites, 0); assert.equal(record.counts.measuredCompleted, 0);
    assert.equal(record.failure.reason, 'capacity-local-stage-rejected');
    assert.equal(record.differencesFromAcceleratedFixture.scheduleSamplesWritten, true);
    assert.equal(record.differencesFromAcceleratedFixture.completedSyntheticIoMacrotaskYields, true);
    assert.equal(record.differencesFromAcceleratedFixture.actualSynchronousReservationBatchCostStillUnresolved, true);
    assert.equal(closed, true); assert.equal(disposed, true);
    assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), record);
    assert.throws(() => parseCapacityHostProbe(['--real-clock', '--output', path]), /already-exists/);
  } finally { if (existsSync(path)) rmSync(path); }
});

test('source evidence covers the shared synthetic fixture and all actual clock/scheduler/protocol implementations', () => {
  const inputs = capacityPreparedSourceInputs();
  assert.equal(inputs.length, 15);
  for (const file of ['cloud_capacity_prepared_fixture.mjs', 'cloud_capacity_host_probe.mjs', 'cloud_capacity_runner.mjs',
    'cloud_capacity_admission.mjs', 'cloud_capacity_supervision.mjs', 'cloud_capacity_schedule.mjs', 'cloud_capacity_canonical.mjs',
    'cloud_capacity_append_store.mjs', 'cloud_capacity_timing.mjs'])
    assert(inputs.some(row => row.path === 'tools/' + file && /^[a-f0-9]{64}$/.test(row.sha256)));
});

test('append host opt-in reaches the fresh fixture and preserves partial paid journals on a local STOP', async () => {
  const path = output();
  try {
    const report = await runCapacityHostProbe({ realClock: true, output: path, storageFormat: 'append-v1' }, {
      fixtureFactory: options => {
        assert.deepEqual(options, { realClock: true, storageFormat: 'append-v1' });
        return createCapacityPreparedFixture(options);
      },
      stage: async (manifest, _authorization, options) => {
        assert.equal(options.storageFormat, 'append-v1');
        const bank = new CapacityBank(manifest, resolve(options.directory, 'bank.json'),
          { campaign: options.campaign, admission: options.admission, storageFormat: options.storageFormat });
        try {
          bank.reserve({ id: 'identity/0', endpoint: 'auth.sign', bucket: 'lifecycle', fingerprint: hash('synthetic append identity') });
          bank.settle('identity/0', 'uncertain'); bank.stop('early-append-stop');
        } finally { bank.close(); }
        throw Error('bounded-local-stop');
      },
    });
    assert.equal(report.storageFormat, 'append-v1'); assert.equal(report.acceptedLocalHostMeasurement, false);
    assert.equal(report.aggregate.bank.available, true); assert.equal(report.aggregate.bank.status, 'stopped');
    assert.equal(report.aggregate.bank.totals.attempts, 1);
    assert.equal(report.aggregate.bank.totals.costMicros, report.aggregate.campaign.chargedCostMicros);
    assert.equal(report.physicalProviderRequests, 0); assert.equal(report.registeredAccounts, 0);
    assert.equal(report.fixtureDisposed, true);
  } finally { if (existsSync(path)) rmSync(path); }
});

test('a later cleanup exception cannot erase a genuine partial charged bank or replace it with zeroes', async () => {
  const path = output();
  try {
    const record = await runCapacityHostProbe({ realClock: true, output: path }, {
      stage: async (manifest, _authorization, options) => {
        const bank = new CapacityBank(manifest, resolve(options.directory, 'bank.json'),
          { campaign: options.campaign, admission: options.admission });
        try {
          bank.reserve({ id: 'identity/0', endpoint: 'auth.sign', bucket: 'lifecycle', fingerprint: hash('synthetic identity') });
          bank.settle('identity/0', 'uncertain'); bank.stop('early-local-stop');
          write(resolve(options.directory, 'stage.json'), { phase: 'cleanup-incomplete', measuredStarted: false, complete: false });
          write(resolve(options.directory, 'diagnostic.json'), { primaryFailure: { reason: 'capacity-seed-stopped' },
            cleanupFailure: { reason: 'capacity-stage-cleanup-incomplete' }, cleanupComplete: false });
        } finally { bank.close(); }
        throw Error('later-local-cleanup-exception');
      },
    });
    assert.equal(record.acceptedLocalHostMeasurement, false); assert.equal(record.aggregate.bank.available, true);
    assert.equal(record.aggregate.bank.status, 'stopped'); assert.equal(record.aggregate.bank.totals.attempts, 1);
    assert(record.aggregate.bank.totals.costMicros > 0);
    assert.equal(record.aggregate.bank.totals.costMicros, record.aggregate.campaign.chargedCostMicros);
    assert.equal(record.aggregate.diagnostic.primaryFailure.reason, 'capacity-seed-stopped');
    assert.equal(record.aggregate.diagnostic.cleanupFailure.reason, 'capacity-stage-cleanup-incomplete');
    assert.equal(record.aggregate.stage.phase, 'cleanup-incomplete'); assert.equal(record.cleanupComplete, false);
    assert(record.aggregate.bank.startedAt > 0); assert.equal(record.aggregate.bank.admission.phase, 'preparation');
    assert(record.localCheckpointIO.checkpointWrites > 0); assert.equal(record.registeredAccounts, 0);
  } finally { if (existsSync(path)) rmSync(path); }
});

test('real-clock mock I/O returns to a macrotask only after identity, admin and adapter completion', async () => {
  for (const realClock of [true, false]) {
    const f = createCapacityPreparedFixture({ realClock });
    try {
      let identityCalls = 0, identitySettled = false, identityObserved = false;
      const bank = { state: { status: 'running' }, reserve(action) {
        if (action.id.startsWith('identity/') && identityCalls++ > 0) {
          assert.equal(identityObserved, realClock); throw Error('bounded-identity-stop');
        }
        return { attempt: 1 };
      }, settle(id) { if (id.startsWith('identity/')) identitySettled = true; } };
      const observer = new Promise(ok => setImmediate(() => { assert.equal(identitySettled, true); identityObserved = true; ok(); }));
      await assert.rejects(f.dependencies.withIdentity(f.manifest, f.authorization, bank, {}, () => {}), /bounded-identity-stop/);
      await observer;
      let adminCalls = 0, adminComplete = false, adminObserved = false;
      const adminObserver = new Promise(ok => setImmediate(() => { assert.equal(adminComplete, true); adminObserved = true; ok(); }));
      await assert.rejects(f.options.prepareCohort({ port: { async request() {
        if (adminCalls++ > 0) { assert.equal(adminObserved, realClock); throw Error('bounded-admin-stop'); }
        adminComplete = true; return { status: 200 };
      } } }), /bounded-admin-stop/);
      await adminObserver;
      let resultAccepted = false, settled = false, transported = false, adapterObserved = false;
      bank.settle = () => { settled = true; };
      const adapter = f.dependencies.createAdapter(f.manifest, f.authorization, { beforeAttempt() {},
        async onResult(_action, result) { resultAccepted = true; return result; }, onTransport() { transported = true; } });
      const adapterObserver = new Promise(ok => setImmediate(() => {
        assert(resultAccepted && settled && transported); adapterObserved = true; ok();
      }));
      const result = await adapter.invoke({ id: 'probe/0', endpoint: 'getFeedPage', data: {}, viewer: 'synthetic' });
      assert.equal(adapterObserved, realClock); assert.equal(result.localSyntheticResult, true);
      await adapterObserver;
      assert.equal(f.counts().mockIoMacrotaskYields, realClock ? 3 : 0);
      adapter.close();
    } finally { await f.dispose(); }
  }
});
