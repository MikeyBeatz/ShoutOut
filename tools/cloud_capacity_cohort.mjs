// Only the approved synthetic cohort. Content itself goes through callables.
import { capacityProjectId } from '../functions/capacity_profile.js';
import { preparedArchiveLegalVersion, legacyLegalVersion } from '../functions/legal_policy.js';
import { validateCreateShout } from '../functions/create_shout.js';
import { capacityViewerId, validateCapacityManifest, requireCapacity as check } from './cloud_capacity_core.mjs';
import { capacityRestCreate } from './cloud_capacity_installation.mjs';
import { capacityFixturePoint } from './cloud_capacity_workflow.mjs';
import { runnerDigest as hash, writeCapacityCheckpoint, readCapacityCheckpoint } from './cloud_capacity_runner.mjs';
import { existsSync } from 'node:fs';

const p = capacityProjectId;
export function capacityCohortRecords(manifest) {
  validateCapacityManifest(manifest);
  check(!manifest.mock && manifest.projectId === p && manifest.projectNumber === '256947301604' && manifest.sessions === 100, 'capacity-real-cohort-required');
  return Array.from({ length: 100 }, (_, index) => {
    const uid = capacityViewerId(manifest, index), stamp = { capacityManifest: manifest.digest, capacitySource: manifest.source, syntheticFixture: true };
    return { uid, auth: { localId: uid, email: uid + '@example.invalid', emailVerified: true, displayName: 'Synthetic capacity ' + index },
      writes: [capacityRestCreate(`users/${uid}`, { ...stamp, nickname: 'Synthetic capacity ' + index, avatarId: 'fox',
        avatarBackgroundStart: 'teal', avatarBackgroundEnd: 'navy', avatarGradientDirection: 'diagonal' }),
      capacityRestCreate(`publicProfiles/${uid}`, { ...stamp, nickname: 'Synthetic capacity ' + index, accountStatus: 'active' }),
      ...[legacyLegalVersion, preparedArchiveLegalVersion].map(version => capacityRestCreate(
        `users/${uid}/legal/acceptance_${version.replaceAll('-', '_')}`, { ...stamp, version }))] };
  });
}
export async function installCapacityCohort(manifest, binding, port, file) {
  const rows = capacityCohortRecords(manifest);
  check(binding.source === manifest.source && binding.projectId === p && binding.projectNumber === manifest.projectNumber, 'capacity-cohort-binding-required');
  const state = existsSync(file) ? readCapacityCheckpoint(file) : { digest: manifest.digest, phase: 'prepared', preparedAt: Date.now(), request: 0, importAttempted: false, pages: {}, pending: null };
  check(state.digest === manifest.digest, 'capacity-cohort-checkpoint-mismatch');
  const save = () => writeCapacityCheckpoint(file, state); save();
  const request = async (label, api, method, path, body) => {
    const id = 'cohort/' + state.request++ + '/' + label; save();
    const result = await port.request({ id, api, method, path, body });
    check(result.status === 200, 'capacity-cohort-api-rejected-' + result.status); return result.data;
  };
  const inventory = async () => {
    const all = []; let token;
    for (let page = 0; page < 2; page++) {
      const value = await request('auth-inventory', 'auth', 'GET', `/v1/projects/${p}/accounts:batchGet?maxResults=100` +
        (token ? '&nextPageToken=' + encodeURIComponent(token) : ''));
      all.push(...(value.users ?? [])); token = value.nextPageToken;
      if (!token) return all;
    }
    throw Error('capacity-cohort-auth-overflow');
  };
  let actual = await inventory();
  if (!state.importAttempted) {
    check(actual.length === 0, 'capacity-cohort-auth-not-empty');
    state.importAttempted = true; state.initialAuthEmpty = true; state.importAttemptedAt = Date.now(); state.pending = 'auth-import'; save();
    // Persist intent first: an ambiguous response is resolved by inventory,
    // never by importing the same identity a second time.
    const imported = await request('auth-import', 'auth', 'POST', `/v1/projects/${p}/accounts:batchCreate`,
      { users: rows.map(row => ({ ...row.auth, createdAt: String(state.importAttemptedAt) })) });
    check(!imported.error?.length, 'capacity-cohort-auth-import-errors'); actual = await inventory();
  }
  check(actual.length === 100 && new Set(actual.map(row => row.localId)).size === 100 && rows.every(row => {
    const user = actual.find(user => user.localId === row.uid);
    return user?.email === row.auth.email && user.emailVerified === true && !user.disabled && Number.isSafeInteger(Number(user.createdAt));
  }), 'capacity-cohort-auth-incarnation-mismatch');
  const incarnations = actual.map(row => ({ uid: row.localId, createdAt: row.createdAt })).sort((a, b) => a.uid.localeCompare(b.uid));
  check(!state.authProof || state.authProof === hash(incarnations), 'capacity-cohort-auth-recreated');
  state.authIncarnations = incarnations; state.authProof = hash(incarnations);
  state.pending = null; state.phase = 'profiles'; save();
  const writes = rows.flatMap(row => row.writes);
  for (let page = 0; page * 50 < writes.length; page++) {
    if (state.pages[page]) continue;
    const batch = writes.slice(page * 50, (page + 1) * 50);
    const snapshot = await request('profiles-inventory', 'firestore', 'POST', `/v1/projects/${p}/databases/(default)/documents:batchGet`,
      { documents: batch.map(row => row.update.name) });
    check(Array.isArray(snapshot) && snapshot.length === batch.length, 'capacity-cohort-document-inventory-required');
    const absent = new Set(), found = new Set();
    for (const item of snapshot) {
      const name = item.found?.name ?? item.missing, expected = batch.find(row => row.update.name === name);
      check(expected && !found.has(name), 'capacity-cohort-foreign-document'); found.add(name);
      if (item.found) check(hash(item.found.fields) === hash(expected.update.fields), 'capacity-cohort-profile-mismatch');
      else absent.add(name);
    }
    const missing = batch.filter(row => absent.has(row.update.name));
    if (missing.length) {
      state.pending = 'profiles-' + page; save();
      await request('profiles-create', 'firestore', 'POST', `/v1/projects/${p}/databases/(default)/documents:commit`, { writes: missing });
    }
    state.pages[page] = true; state.pending = null; save();
  }
  state.phase = 'ready-for-normal-writer-seed'; save();
  return { phase: state.phase, identities: 100, profileDocuments: writes.length, authProof: state.authProof, contentAdminWrites: 0 };
}

export function createCapacitySeed(manifest, file, { identity, invoke, clock = () => Date.now(), wait = ms => new Promise(ok => setTimeout(ok, ms)) }) {
  const rows = capacityCohortRecords(manifest);
  const state = existsSync(file) ? readCapacityCheckpoint(file) : { digest: manifest.digest, payloads: {}, results: {}, roundOneFinishedAt: null, phase: 'seeding' };
  check(state.digest === manifest.digest, 'capacity-seed-checkpoint-mismatch');
  const save = () => writeCapacityCheckpoint(file, state); save();
  const seedId = id => /^seed\/(?:0|1)\/(?:0|[1-9][0-9]?)$/.test(id ?? '');
  return {
    async onResult(action, result) {
      check(action.endpoint === 'createShout' && seedId(action.id) && state.payloads[action.id] &&
        /^[a-f0-9]{64}$/.test(result?.shoutId ?? ''), 'capacity-seed-result-mismatch');
      const expected = state.payloads[action.id];
      check(hash(action.data) === hash(expected), 'capacity-seed-request-changed');
      const prior = state.results[action.id];
      check(!prior || prior.id === result.shoutId, 'capacity-seed-id-changed');
      state.results[action.id] = { id: result.shoutId }; save(); return result;
    },
    async run(signal) {
      check(state.phase !== 'complete' || Object.keys(state.results).length === 200, 'capacity-seed-completion-mismatch');
      for (let round = 0; round < 2; round++) {
        if (round && state.roundOneFinishedAt !== null) {
          const delay = state.roundOneFinishedAt + 120000 - clock();
          if (delay > 0) await wait(delay, signal);
        }
        // Eight setup calls in flight at most; no per-user quota reset.
        let next = 0, failure;
        await Promise.allSettled(Array.from({ length: 8 }, async () => {
          while (next < rows.length && !failure) {
            try {
            check(!signal?.aborted, 'capacity-seed-stopped');
            const index = next++, uid = rows[index].uid, id = `seed/${round}/${index}`;
            if (state.results[id]) continue;
            if (!state.payloads[id]) {
              const token = await identity.get(uid, { signal });
              state.payloads[id] = { expectedUserId: uid, title: 'Synthetic capacity ' + (round * 100 + index),
                text: 'Synthetic body. '.repeat(12), categories: ['Dotaz'], durationMinutes: 1440,
                location: { latitude: capacityFixturePoint.latitude + (round * 100 + index) / 100000, longitude: capacityFixturePoint.longitude },
                idempotencyKey: `op1_${token.serverIssuedSeconds}_${hash({ digest: manifest.digest, id }).slice(0, 32)}` };
              save();
            }
            validateCreateShout(state.payloads[id]);
            await invoke({ id, endpoint: 'createShout', viewer: uid, bucket: 'lifecycle', data: state.payloads[id] }, signal);
            check(state.results[id], 'capacity-seed-confirmation-missing');
            } catch (error) { failure ??= error; throw error; }
          }
        }));
        if (failure) throw failure;
        if (!round && state.roundOneFinishedAt === null) { state.roundOneFinishedAt = clock(); save(); }
      }
      check(new Set(Object.values(state.results).map(row => row.id)).size === 200, 'capacity-seed-source-count-mismatch');
      state.phase = 'complete'; save();
      return Array.from({ length: 200 }, (_, index) => state.results[`seed/${Math.floor(index / 100)}/${index % 100}`]);
    },
    summary: () => ({ phase: state.phase, publications: Object.keys(state.results).length, adminContentWrites: 0, passwords: 0 }),
  };
}
