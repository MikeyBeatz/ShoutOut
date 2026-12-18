// Transactional installation and bounded maintenance; no job is registered.
import {Timestamp} from 'firebase-admin/firestore';
import {registrationGuardPolicy, registrationGuardRoot, registrationGuardInitialGlobal,
  validateRegistrationGuardCounter, cleanupRegistrationGuard} from './registration_guard.js';

const hex = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
function binding(db, input, proof) {
  const policy = registrationGuardPolicy(input);
  if (db.projectId !== policy.projectId || !proof || Object.keys(proof).sort().join(',') !== 'artifactDigest,planDigest,sourceCommit' ||
      !hex(proof.planDigest) || !hex(proof.artifactDigest) || !/^[a-f0-9]{40}$/.test(proof.sourceCommit ?? '')) throw Error('registration-install-binding');
  return {policy, root: registrationGuardRoot(policy)};
}
function manifestMatches(manifest, policy, proof) {
  return manifest && (manifest.retiredAt === undefined || manifest.retiredAt instanceof Timestamp) &&
    Object.keys(manifest).filter(key => key !== 'retiredAt').sort().join(',') === 'artifactDigest,createdAt,planDigest,policyDigest,schemaVersion,sourceCommit' &&
    manifest.schemaVersion === 1 && manifest.policyDigest === policy.digest && manifest.planDigest === proof.planDigest &&
    manifest.sourceCommit === proof.sourceCommit && manifest.artifactDigest === proof.artifactDigest && manifest.createdAt instanceof Timestamp;
}
function controlMatches(control, policy) {
  return control && Object.keys(control).sort().join(',') === 'mode,policyDigest,schemaVersion' && control.schemaVersion === 1 &&
    control.policyDigest === policy.digest && ['paused', 'enforce'].includes(control.mode);
}
export async function inspectRegistrationInstallation({db, policy: input, proof, now = Date.now()}) {
  const {policy, root} = binding(db, input, proof);
  return db.runTransaction(async tx => {
    const [manifest, control, counter] = await tx.getAll(db.doc(root), db.doc(root + '/control/current'), db.doc(root + '/counters/global'));
    if (!manifest.exists || !control.exists || !counter.exists || !manifestMatches(manifest.data(), policy, proof) || !controlMatches(control.data(), policy)) throw Error('registration-install-drift');
    validateRegistrationGuardCounter(input, counter.data(), now);
    return {ready: true, mode: control.data().mode, retired: manifest.data().retiredAt !== undefined};
  }, {maxAttempts: 2});
}
// Optional inspection is for the operator's fresh-scope preflight, not a way
// to authorize overwriting orphaned children. All observations share one tx.
export async function inspectOptionalRegistrationInstallation({db, policy: input, proof, now = Date.now(), requireUnused = false}) {
  if (typeof requireUnused !== 'boolean') throw Error('registration-install-unused-option');
  const {policy, root} = binding(db, input, proof);
  return db.runTransaction(async tx => {
    const [manifest, controls, counters, ips, receipts] = await Promise.all([
      tx.get(db.doc(root)), tx.get(db.collection(root + '/control').limit(2)), tx.get(db.collection(root + '/counters').limit(2)),
      tx.get(db.collection(root + '/ips').limit(1)), tx.get(db.collection(root + '/receipts').limit(1))]);
    if (!manifest.exists && controls.empty && counters.empty && ips.empty && receipts.empty) return null;
    const control = controls.docs.find(row => row.id === 'current'), counter = counters.docs.find(row => row.id === 'global');
    if (!manifestMatches(manifest.data(), policy, proof) || controls.size !== 1 || counters.size !== 1 ||
        !control || !counter || !controlMatches(control.data(), policy)) throw Error('registration-install-drift');
    validateRegistrationGuardCounter(input, counter.data(), now);
    if (requireUnused && (counter.get('count') !== 0 || !ips.empty || !receipts.empty)) throw Error('registration-install-used');
    return {proof: {...proof}, mode: control.data().mode, retired: manifest.data().retiredAt !== undefined, ...(requireUnused ? {unused: true} : {})};
  }, {maxAttempts: 2});
}
export async function installRegistrationGuard({db, policy: input, proof, now = Date.now()}) {
  const {policy, root} = binding(db, input, proof);
  // SDK/admin callers cannot turn a missing parent into permission to overwrite
  // orphaned bookkeeping. A parent manifest remains after every rollback.
  return db.runTransaction(async tx => {
    const [manifest, controls, counters, ips, receipts] = await Promise.all([
      tx.get(db.doc(root)), tx.get(db.collection(root + '/control').limit(2)), tx.get(db.collection(root + '/counters').limit(2)),
      tx.get(db.collection(root + '/ips').limit(1)), tx.get(db.collection(root + '/receipts').limit(1))]);
    const control = controls.docs.find(row => row.id === 'current'), counter = counters.docs.find(row => row.id === 'global');
    if (manifest.exists) {
      if (!manifestMatches(manifest.data(), policy, proof) || controls.size !== 1 || counters.size !== 1 ||
          !control || !counter || !controlMatches(control.data(), policy)) throw Error('registration-install-drift');
      if (manifest.data().retiredAt !== undefined) throw Error('registration-scope-retired');
      validateRegistrationGuardCounter(input, counter.data(), now);
      return {installed: true, replay: true};
    }
    if (!controls.empty || !counters.empty || !ips.empty || !receipts.empty) throw Error('registration-scope-not-fresh');
    // Validate the clock before queuing any write.
    const zero = registrationGuardInitialGlobal(input, now);
    tx.create(db.doc(root), {schemaVersion: 1, policyDigest: policy.digest, ...proof, createdAt: Timestamp.fromMillis(now)});
    tx.create(db.doc(root + '/control/current'), {schemaVersion: 1, policyDigest: policy.digest, mode: 'paused'});
    tx.create(db.doc(root + '/counters/global'), zero);
    return {installed: true, replay: false};
  }, {maxAttempts: 2});
}
export async function setRegistrationGuardMode({db, policy: input, proof, expected, mode, now = Date.now()}) {
  const {policy, root} = binding(db, input, proof);
  if (!['paused', 'enforce'].includes(expected) || !['paused', 'enforce'].includes(mode)) throw Error('registration-mode');
  return db.runTransaction(async tx => {
    const [manifest, control, counter] = await tx.getAll(db.doc(root), db.doc(root + '/control/current'), db.doc(root + '/counters/global'));
    if (!manifestMatches(manifest.data(), policy, proof) || !controlMatches(control.data(), policy) || !counter.exists) throw Error('registration-install-drift');
    if (mode === 'enforce' && manifest.data().retiredAt !== undefined) throw Error('registration-scope-retired');
    validateRegistrationGuardCounter(input, counter.data(), now);
    if (control.data().mode !== expected) throw Error('registration-mode-conflict');
    if (expected !== mode) tx.update(db.doc(root + '/control/current'), {mode});
    return {mode};
  }, {maxAttempts: 2});
}
export async function sealRegistrationInstallation({db, policy: input, proof, now = Date.now()}) {
  const {policy, root} = binding(db, input, proof);
  if (!Number.isSafeInteger(now) || now < 0) throw Error('registration-clock');
  return db.runTransaction(async tx => {
    const [manifest, control] = await tx.getAll(db.doc(root), db.doc(root + '/control/current'));
    if (!manifestMatches(manifest.data(), policy, proof) || !controlMatches(control.data(), policy) || control.data().mode !== 'paused') throw Error('registration-seal-state');
    if (manifest.data().retiredAt === undefined) tx.update(db.doc(root), {retiredAt: Timestamp.fromMillis(now)});
    return {retired: true};
  }, {maxAttempts: 2});
}
export async function registrationGuardMaintenance({enabled = false, db, policy, proof, now, collection, limit = 50}) {
  if (!enabled) return {scanned: 0, removed: 0, disabled: true};
  await inspectRegistrationInstallation({db, policy, proof, now});
  return cleanupRegistrationGuard({db, policy, now, collection, limit});
}
