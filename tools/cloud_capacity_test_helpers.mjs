import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, sep } from 'node:path';
import { createCapacityManifest, allCapacityEndpoints, minimumCapacityMicros, CapacityBank, capacityViewerId } from './cloud_capacity_core.mjs';
import { createFixtureIdentityProvider, startCapacityCallableFixture, createCapacityAdapter } from './cloud_capacity_adapter.mjs';
export const testCapacitySource = 'a'.repeat(40);
export function testCapacityManifest(options = {}, units = {}) {
  const bounds = Object.fromEntries(allCapacityEndpoints.map(endpoint => {
    const value = { reads: 2, indexReadBatches: 1, writes: 2, deletes: 0, cpuMillis: 100, gibMillis: 50,
      egressBytes: 4096, logBytes: 1024, ...units };
    return [endpoint, { ...value, costMicros: minimumCapacityMicros(value, endpoint) }];
  }));
  return createCapacityManifest({ source: testCapacitySource, sessions: 2, projectNumber: '111111111111',
    appId: '1:111111111111:web:' + 'a'.repeat(22), mock: true, bounds, ...options });
}
export function testCapacityFolder(t) {
  const base = resolve(tmpdir()), path = mkdtempSync(resolve(base, 'shoutout-cloud-'));
  t.after(() => { if (!path.startsWith(base + sep)) throw Error('invalid-test-cleanup'); rmSync(path, { recursive: true, force: true }); });
  return path;
}
export function testCapacityBank(t, manifest, options) {
  const file = resolve(testCapacityFolder(t), 'bank.json'), bank = new CapacityBank(manifest, file, options);
  t.after(() => bank.close()); return { bank, file };
}
export async function testCapacityAdapter(t, { manifest = testCapacityManifest(), handler = async (_, data) => ({ id: data.id }), fault, delayMs, clock, resolveUser } = {}) {
  const { bank, file } = testCapacityBank(t, manifest), fixture = await startCapacityCallableFixture(manifest, { handler, fault, delayMs });
  t.after(() => fixture.close());
  const identity = createFixtureIdentityProvider(manifest, bank, { clock,
    resolveUser: resolveUser ?? (async uid => ({ uid, emailVerified: true, projectId: manifest.projectId })) });
  const adapter = createCapacityAdapter(manifest, { source: manifest.source, bank, fixture: fixture.capability, identity });
  t.after(() => adapter.close());
  return { manifest, bank, file, fixture, identity, adapter, viewer: n => capacityViewerId(manifest, n) };
}
