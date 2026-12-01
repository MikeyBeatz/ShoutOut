// Resource intent operator. Public cloud provider is deliberately not installed in A.
import { readFileSync } from 'node:fs';
import { capacityEndpoints, capacityProjectId, capacityCallableOptions, capacityDeploymentProfile } from '../functions/capacity_profile.js';
import { validateCapacityManifest, digestCapacity, verifyCapacityDigest, requireCapacity as check } from './cloud_capacity_core.mjs';
import { runnerDigest as hash } from './cloud_capacity_runner.mjs';

const stores = new WeakMap();
const resource = (kind, key, value) => ({ kind, key, value, hash: hash({ kind, key, value }) });
export function planCapacityInstallation(manifest) {
  validateCapacityManifest(manifest);
  const load = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
  const indexes = JSON.parse(load('firestore.indexes.json'));
  const firestoreRulesHash = hash(load('firestore.rules')), indexesHash = hash(indexes);
  const target = { GCLOUD_PROJECT: capacityProjectId }, profile = capacityDeploymentProfile(target, 'active');
  const resources = [resource('database', 'firestore/default', { edition: 'STANDARD', location: 'europe-west3', firestoreRulesHash, indexesHash, ttlChanges: false }),
    ...capacityEndpoints.map(endpoint => resource('function', 'functions/' + endpoint,
      { ...capacityCallableOptions(endpoint, target, profile), source: manifest.source, enforceAppCheck: true })),
    ...manifest.resources.secrets.map(name => resource('secret-intent', 'secrets/' + name, { bytes: 32, copyExisting: false })),
    resource('web-app-intent', 'apps/capacity', { projectNumber: manifest.projectNumber, appId: manifest.appId, hosting: false }),
    resource('control', 'controls/feed', { schemaVersion: 2, revision: 1, mode: 'active', readGenerationId: 'feed-v3',
      writeGenerationIds: ['feed-v1', 'feed-v2', 'feed-v3'], cardWriteGenerationIds: ['feed-v3'], cardReadGenerationId: 'feed-v3' }),
    ...[1, 2, 3].map(n => resource('generation', 'generations/feed-v' + n, { schemaVersion: 1, v: n === 3 ? 2 : 1,
      accountRetention: true, erasureRevision: 0, prunedThrough: -1, ...(n > 1 ? { readIdentity: 1 } : {}), ...(n === 3 ? { cardProjection: 1, cardReady: true } : {}) })),
    resource('control', 'controls/lifecycle', { schemaVersion: 1, revision: 1, mode: 'active' }),
    resource('control', 'controls/read-sync', { v: 1, revision: 1, mode: 'active' }),
    resource('control', 'controls/retention', { v: 1, revision: 1, mode: 'paused', scheduler: false }),
    resource('control', 'controls/moderation', { schemaVersion: 1, revision: 1, mode: 'active', incarnation: manifest.digest }),
    resource('control', 'controls/news', { intent: 'initialize-with-real-generation-incarnation', mode: 'active' }),
  ];
  for (let n = 0; n < manifest.sessions; n++) {
    const uid = `cap_${manifest.digest.slice(0, 12)}_${n}`;
    resources.push(resource('identity-intent', 'identities/' + uid, { uid, email: `${uid}@example.invalid`, emailVerified: true,
      authMode: 'custom-token', syntheticAcceptanceOnly: true, avatarId: 'fox', avatarBackgroundStart: 'teal', avatarBackgroundEnd: 'navy',
      initialShoutsViaCallable: 2 }));
  }
  return digestCapacity({ v: 1, kind: 'capacity-installation-intent', source: manifest.source, manifestDigest: manifest.digest,
    projectId: manifest.projectId, projectNumber: manifest.projectNumber, appId: manifest.appId,
    executionAllowed: false, resources, firestoreRulesHash, indexesHash,
    indexCount: indexes.indexes.length, fieldOverrideCount: indexes.fieldOverrides.length, ttlChanges: false, batchSize: 50 });
}
function verifyPlan(plan, manifest) {
  validateCapacityManifest(manifest); verifyCapacityDigest(plan);
  check(plan.digest === planCapacityInstallation(manifest).digest, 'capacity-installation-plan-changed');
}

export function createCapacityMemoryStore(manifest) {
  validateCapacityManifest(manifest); check(manifest.mock, 'capacity-mock-store-only');
  const docs = new Map(); let journal = null, chain = Promise.resolve();
  const capability = Object.freeze({});
  stores.set(capability, { digest: manifest.digest, async list(limit) { return [...docs.values()].slice(0, limit); },
    transaction(work) {
      const task = chain.then(async () => {
        const draft = new Map(docs); let marker = journal ? structuredClone(journal) : null;
        const result = await work({ inventory: async limit => [...draft.values()].slice(0, limit), getJournal: async () => marker, getAll: async keys => keys.map(k => draft.get(k) ?? null),
          put: value => draft.set(value.key, structuredClone(value)), remove: key => draft.delete(key), setJournal: value => { marker = structuredClone(value); } });
        docs.clear(); for (const [k, v] of draft) docs.set(k, v); journal = marker; return result;
      });
      chain = task.catch(() => {}); return task;
    } });
  return { capability, async injectForeign(value) { const task = chain.then(() => docs.set(value.key, value)); chain = task.then(() => {}); await task; }, inspect: () => ({ resources: [...docs.values()], journal }) };
}

export async function createCapacityEmulatorStore(manifest) {
  validateCapacityManifest(manifest);
  check(manifest.mock && process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080', 'capacity-exact-emulator-required');
  const { Firestore } = await import('firebase-admin/firestore');
  const db = new Firestore({ projectId: 'shoutout-rules-test', host: '127.0.0.1:8080', ssl: false });
  const root = db.collection('capacityPreparationLocal').doc(manifest.digest), collection = root.collection('resources'), marker = root.collection('state').doc('current');
  const ref = key => collection.doc(Buffer.from(key).toString('base64url'));
  const capability = Object.freeze({});
  stores.set(capability, { digest: manifest.digest,
    async list(limit) { return (await collection.limit(limit).get()).docs.map(decode); },
    transaction(work) { return db.runTransaction(async tx => work({ inventory: async limit => (await tx.get(collection.limit(limit))).docs.map(decode), getJournal: async () => (await tx.get(marker)).data() ?? null,
      getAll: async keys => (await tx.getAll(...keys.map(ref))).map(s => s.exists ? s.data() : null),
      put: value => tx.set(ref(value.key), value), remove: key => tx.delete(ref(key)), setJournal: value => tx.set(marker, value) })); },
  });
  function decode(snapshot) {
    const data = snapshot.data();
    check(typeof data.key === 'string' && snapshot.id === Buffer.from(data.key).toString('base64url'), 'capacity-resource-path-conflict'); return data;
  }
  return { capability, async close() { stores.delete(capability); await db.terminate(); } };
}

export function createCapacityOperator(plan, manifest, { store } = {}) {
  verifyPlan(plan, manifest);
  const port = stores.get(store);
  check(port?.digest === manifest.digest, 'capacity-owned-operator-store-required');
  const expected = new Map(plan.resources.map(r => [r.key, r]));
  function verifyInventory(actual) {
    check(actual.length <= plan.resources.length && new Set(actual.map(r => r.key)).size === actual.length &&
      actual.every(r => Object.keys(r).sort().join() === 'hash,key,kind,value' && expected.get(r.key)?.hash === r.hash &&
      hash({ kind: r.kind, key: r.key, value: r.value }) === r.hash), 'capacity-unowned-or-changed-resource');
    return { present: actual.length, complete: actual.length === plan.resources.length, hashes: actual.map(r => r.hash).sort() };
  }
  async function inventory() { return verifyInventory(await port.list(plan.resources.length + 1)); }
  async function step(action) {
    check(['install', 'cleanup'].includes(action), 'capacity-explicit-operator-action-required');
    return port.transaction(async tx => {
      let state = await tx.getJournal();
      const currentInventory = verifyInventory(await tx.inventory(plan.resources.length + 1));
      if (state) check(state.planDigest === plan.digest && state.source === plan.source, 'capacity-operator-incarnation-mismatch');
      else { check(action === 'install', 'capacity-installation-missing'); check(currentInventory.present === 0, 'capacity-target-not-empty');
        state = { planDigest: plan.digest, source: plan.source, phase: 'installing', next: 0, version: 0 }; }
      check(['installing', 'installed', 'cleaning', 'clean'].includes(state.phase) && Number.isInteger(state.next) &&
        state.next >= 0 && state.next <= plan.resources.length && Number.isSafeInteger(state.version), 'capacity-invalid-operator-journal');
      const expectedCount = state.phase === 'clean' ? 0 : state.phase === 'cleaning' ? plan.resources.length - state.next :
        state.phase === 'installed' ? plan.resources.length : state.next;
      check(currentInventory.present === expectedCount, 'capacity-operator-inventory-conflict');
      if (state.phase === 'clean') { check(action === 'cleanup', 'capacity-cleanup-is-terminal'); return state; }
      if (action === 'install' && state.phase === 'installed') return state;
      if (action === 'cleanup') {
        check(state.phase === 'installed' || state.phase === 'cleaning', 'capacity-installation-incomplete');
        if (state.phase === 'installed') state = { ...state, phase: 'cleaning', next: 0 };
      } else check(state.phase === 'installing', 'capacity-cleanup-has-started');
      const chunk = plan.resources.slice(state.next, state.next + plan.batchSize), actual = await tx.getAll(chunk.map(r => r.key));
      for (let i = 0; i < chunk.length; i++) check(!actual[i] || actual[i].hash === chunk[i].hash &&
        hash({ kind: actual[i].kind, key: actual[i].key, value: actual[i].value }) === chunk[i].hash, 'capacity-resource-conflict');
      for (const item of chunk) if (action === 'install') tx.put(item); else tx.remove(item.key);
      state = { ...state, next: state.next + chunk.length, version: state.version + 1 };
      if (state.next === plan.resources.length) state.phase = action === 'install' ? 'installed' : 'clean';
      tx.setJournal(state); return state;
    });
  }
  return { inventory, step, cloudExecutionAllowed: false };
}
