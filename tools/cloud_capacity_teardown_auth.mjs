import { existsSync } from 'node:fs';
import { capacityProjectId as p } from '../functions/capacity_profile.js';
import { capacityViewerId, validateCapacityManifest, requireCapacity as check } from './cloud_capacity_core.mjs';
import { runnerDigest as hash, writeCapacityCheckpoint, readCapacityCheckpoint } from './cloud_capacity_runner.mjs';

export async function teardownCapacityAuth(manifest, cohort, session, file) {
  validateCapacityManifest(manifest); check(manifest.sessions === 100, 'capacity-teardown-auth-stage100-only');
  const state = existsSync(file) ? readCapacityCheckpoint(file) : { digest: manifest.digest, incarnations: null, complete: false };
  check(state.digest === manifest.digest && (!cohort || cohort.digest === manifest.digest), 'capacity-teardown-auth-source-mismatch');
  const expected = new Set(Array.from({ length: 100 }, (_, i) => capacityViewerId(manifest, i)));
  const save = () => writeCapacityCheckpoint(file, state); save();
  async function inventory() {
    const all = []; let token;
    for (let i = 0; i < 2; i++) {
      const reply = await session.request('auth-inventory', 'auth', 'GET', `/v1/projects/${p}/accounts:batchGet?maxResults=100` +
        (token ? '&nextPageToken=' + encodeURIComponent(token) : ''));
      check(reply.status === 200, 'capacity-teardown-auth-inventory-failed');
      all.push(...(reply.data.users ?? [])); token = reply.data.nextPageToken;
      if (!token) {
        check(all.length <= 100 && new Set(all.map(row => row.localId)).size === all.length && all.every(row => expected.has(row.localId) &&
          row.email === row.localId + '@example.invalid' && row.emailVerified === true && Number.isSafeInteger(Number(row.createdAt))), 'capacity-teardown-auth-foreign-account');
        return all;
      }
    }
    throw Error('capacity-teardown-auth-inventory-overflow');
  }
  let actual = await inventory();
  if (!state.incarnations) {
    if (cohort?.authIncarnations) {
      check(hash(cohort.authIncarnations) === cohort.authProof, 'capacity-teardown-auth-proof-corrupt'); state.incarnations = cohort.authIncarnations;
    } else if (actual.length) {
      // Resolve an import whose response was lost before the cohort's first
      // post-import readback. The original empty observation/intent must exist;
      // an arbitrary matching prefix alone is never sufficient.
      check(cohort?.initialAuthEmpty === true && cohort.importAttempted === true && Number.isFinite(cohort.importAttemptedAt) &&
        actual.length === 100 && actual.every(row => Number(row.createdAt) >= cohort.importAttemptedAt - 1000), 'capacity-teardown-auth-import-proof-required');
      state.incarnations = actual.map(row => ({ uid: row.localId, createdAt: row.createdAt }));
      state.recoveredImportDigest = hash({ digest: manifest.digest, importAttemptedAt: cohort.importAttemptedAt, incarnations: state.incarnations });
    } else state.incarnations = [];
    check(state.incarnations.every(row => expected.has(row.uid)), 'capacity-teardown-auth-foreign-incarnation'); save();
  }
  const verifyBirths = rows => check(rows.every(row => state.incarnations.some(original => original.uid === row.localId && String(original.createdAt) === String(row.createdAt))),
    'capacity-teardown-auth-account-recreated');
  verifyBirths(actual);
  if (!actual.length) {
    if (session.intent('auth-cohort')) session.markGone('auth-cohort', hash({ digest: manifest.digest, accountsAbsent: true }));
    state.complete = true; save(); return { complete: true, manifestDigest: manifest.digest, identitiesAbsent: true, originalCohort: state.incarnations.length };
  }
  check(!state.complete && !session.intent('auth-cohort'), 'capacity-teardown-auth-delete-reconcile-required');
  const result = await session.request('auth-delete', 'auth', 'POST', `/v1/projects/${p}/accounts:batchDelete`,
    { localIds: actual.map(row => row.localId), force: true }, { deleteIntent: 'auth-cohort', intentResourcePath: 'canonical-cohort100' });
  check(result.status === 200 && !result.data.error?.length, 'capacity-teardown-auth-delete-unconfirmed');
  actual = await inventory(); verifyBirths(actual);
  check(actual.length === 0, 'capacity-teardown-auth-deletion-pending');
  session.markGone('auth-cohort', hash({ digest: manifest.digest, accountsAbsent: true }));
  state.complete = true; save(); return { complete: true, manifestDigest: manifest.digest, identitiesAbsent: true, originalCohort: state.incarnations.length };
}
