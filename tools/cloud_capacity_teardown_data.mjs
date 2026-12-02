import { existsSync } from 'node:fs';
import { capacityProjectId as p } from '../functions/capacity_profile.js';
import { capacityProjectNumber as n } from './cloud_capacity_live.mjs';
import { capacityDatabaseIdentity, capacityDatabaseConfigurationDigest } from './cloud_capacity_installation.mjs';
import { pauseCapacityWriters, inventoryCapacityCleanupData, inventoryCapacityBootstrapData } from './cloud_capacity_cleanup_data.mjs';
import { teardownCapacityAuth } from './cloud_capacity_teardown_auth.mjs';
import { requireCapacity as check } from './cloud_capacity_core.mjs';
import { runnerDigest as hash, writeCapacityCheckpoint, readCapacityCheckpoint } from './cloud_capacity_runner.mjs';

const database = `projects/${p}/databases/(default)`;
export async function teardownCapacityData(manifest, installation, ownership, cohort, session, file, {
  authFile = file + '.auth', wait = ms => new Promise(ok => setTimeout(ok, ms)),
} = {}) {
  check(installation.source === manifest.source && ownership.digest === manifest.digest && installation.private?.database,
    'capacity-teardown-data-installation-proof-required');
  const original = installation.private.database;
  const state = existsSync(file) ? readCapacityCheckpoint(file) : { digest: manifest.digest, databaseUid: original.uid,
    inventory: null, databaseAbsent: false, identitiesAbsent: false, complete: false };
  check(state.digest === manifest.digest && state.databaseUid === original.uid, 'capacity-teardown-data-incarnation-changed');
  const save = () => writeCapacityCheckpoint(file, state); save();
  const project = await session.request('project-before-data', 'project', 'GET', '/v3/projects/' + n);
  check(project.status === 200 && project.data.projectId === p && project.data.name === 'projects/' + n && project.data.state === 'ACTIVE',
    'capacity-teardown-data-project-number-mismatch');
  const list = await session.request('database-list', 'firestore', 'GET', `/v1/projects/${p}/databases`);
  check(list.status === 200 && !(list.data.unreachable ?? []).length && (list.data.databases ?? []).every(row => row.name === database && row.uid === original.uid),
    'capacity-teardown-foreign-database');
  const current = await session.request('database-before', 'firestore', 'GET', '/v1/' + database);
  check([200, 404].includes(current.status), 'capacity-teardown-database-inventory-failed');
  if (current.status === 200) {
    const identity = capacityDatabaseIdentity(current.data);
    check(identity.uid === original.uid && identity.createTime === original.createTime, 'capacity-teardown-database-recreated');
    const request = (label, method, path, body) => session.request(label, 'firestore', method, path, body);
    if (!cohort?.importAttempted && !cohort?.authIncarnations) {
      const control = await request('bootstrap-control', 'GET', '/v1/' + database + '/documents/capacityControl/current');
      check([200, 404].includes(control.status), 'capacity-bootstrap-control-observation-required');
      if (control.status === 200) {
        const pause = await pauseCapacityWriters(manifest, request, wait); session.reconcileLabel('control-pause', hash(pause));
      } else await wait(15000);
      state.inventory = await inventoryCapacityBootstrapData(manifest, original, request);
    } else {
      const pause = await pauseCapacityWriters(manifest, request, wait);
      session.reconcileLabel('control-pause', hash(pause));
      state.inventory = await inventoryCapacityCleanupData(manifest, ownership, original, request);
    }
    save();
    check(state.inventory.fullHierarchyVerified === true && state.inventory.writersPaused === true, 'capacity-teardown-complete-hierarchy-required');
  } else {
    // A verified404 is absence, unlike a403/disabled API. It does not claim the
    // missing database's former contents were inspected or physically erased.
    check(!(list.data.databases ?? []).length, 'capacity-teardown-database-list-disagrees');
    state.databaseAlreadyAbsent = !state.inventory; save();
  }
  const auth = await teardownCapacityAuth(manifest, cohort, session, authFile);
  check(auth.complete && auth.manifestDigest === manifest.digest, 'capacity-teardown-auth-still-present');
  state.identitiesAbsent = true; save();
  const inventory = state.inventory;
  await session.erase('database', 'firestore', '/v1/' + database, {
    verify: (actual, { beforeDelete = true } = {}) => {
      const observed = capacityDatabaseIdentity(actual);
      check(inventory?.fullHierarchyVerified === true && observed.uid === original.uid && observed.createTime === original.createTime &&
        (!beforeDelete || inventory.databaseConfigurationDigest === capacityDatabaseConfigurationDigest(actual)), 'capacity-teardown-database-proof-changed');
    },
    deletePath: actual => '/v1/' + database + '?etag=' + encodeURIComponent(actual.etag),
    retryConditionalDelete: true,
  });
  state.databaseAbsent = true; state.complete = true; save();
  return { complete: true, manifestDigest: manifest.digest, databaseAbsent: true, identitiesAbsent: true,
    originalDatabaseUid: original.uid, priorInventoryAvailable: Boolean(inventory),
    ownershipDigest: hash({ digest: manifest.digest, original, metadataDigest: inventory?.metadataDigest ?? null, databaseAbsent: true, auth }),
    documentsObserved: inventory?.documents ?? null };
}
