// Emulator-only rehearsal. No CLI, deployed entry, live Auth or credentials.
import { Timestamp } from 'firebase-admin/firestore';
import { nicknamePublicProfile } from './nickname.js';
import { nicknameCancellationRef } from './nickname_identity.js';
import { legacyNicknamePairValid } from './nickname_namespace_rows.js';
import { prepareNicknameNamespaceMutation } from './nickname_namespace_epoch.js';
import { authorizeNicknameNamespaceTransition, nicknameNamespaceTransitionHash,
  validateNicknameNamespaceTransitionPlan, validateNicknameNamespaceTransitionState } from './nickname_namespace_transition.js';
import { receiptRetentionFields } from './operation_retention.js';

const fail = reason => { throw Error('nickname-repair-' + reason); };
const stamp = t => [t.seconds, t.nanoseconds];
const version = s => s.exists ? [stamp(s.createTime), stamp(s.updateTime)] : null;
const equal = (a, b) => a instanceof Timestamp && a.isEqual(b);
const observationDigest = (source, { checkpoint, epoch }) => nicknameNamespaceTransitionHash({ source, checkpoint, epoch });

function localOnly(db, plan, uid, options) {
  validateNicknameNamespaceTransitionPlan(plan);
  if (db?.projectId !== 'shoutout-rules-test' || process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080' ||
      typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid) ||
      typeof options?.readMockUser !== 'function') fail('local-only');
}

async function observe(tx, db, plan, uid, options) {
  const [control, user, pub, deletion, role, archive] = await tx.getAll(db.doc('nicknameAuthorityControl/current'),
    db.doc('users/' + uid), db.doc('publicProfiles/' + uid), db.doc('accountDeletionRequests/' + uid),
    db.doc('accountRoles/' + uid), db.doc('archiveIdentityCurrent/' + uid));
  const state = validateNicknameNamespaceTransitionState(control.data(), plan);
  if (state.phase !== 'building' || control.get('mode') !== 'paused' || control.get('coverageAudited') !== false) fail('not-paused');
  if (deletion.exists || !user.exists || user.get('accountStatus') === 'deleted' ||
      role.get('accountStatus') === 'deleted' || pub.get('accountStatus') === 'deleted') fail('deleting');
  if (user.get('businessLogoPath') != null || user.get('businessLogoVersion') != null) fail('logo-review');

  const claims = await tx.get(db.collection('nicknames').where('uid', '==', uid).limit(2));
  const claim = claims.docs[0];
  if (claims.size !== 1 || !legacyNicknamePairValid(user, claim)) fail('unproved-pair');
  const owners = await tx.get(db.collection('users').where('nicknameLower', '==', claim.id).limit(2));
  if (owners.size !== 1 || owners.docs[0].id !== uid) fail('ambiguous-owner');

  const record = await options.readMockUser(uid);
  const born = Date.parse(record?.metadata?.creationTime);
  const now = Timestamp.fromDate((options.clock ?? (() => new Date()))());
  receiptRetentionFields(plan.operationKey, now);
  if (record?.uid !== uid || record.disabled !== false || record.emailVerified !== true ||
      !Number.isSafeInteger(born) || born < 0 ||
      [user.createTime, user.get('createdAt'), claim.createTime, claim.get('createdAt')].some(t =>
        t.toMillis() < born || t.toMillis() > now.toMillis())) fail('auth-origin');
  if (archive.exists && (!equal(archive.get('profileCreateTime'), user.createTime) ||
      archive.get('authCreatedAtMillis') !== born)) fail('archive-origin');
  if ((await tx.get(nicknameCancellationRef(db, uid, born))).exists) fail('cancelled');

  const fields = nicknamePublicProfile(user.get('nickname'), user.data(), role);
  const digest = nicknameNamespaceTransitionHash({ action: 'recover-missing-public-profile', plan: plan.digest,
    uid, born, controlCreated: stamp(control.createTime), user: version(user), claim: version(claim),
    role: version(role), archive: version(archive), fields });
  return { control, state, pub, digest, fields };
}

// Only opaque preconditions leave the transaction. An observation does not
// authorize an apply. Re-plan the next row after each change of audit epoch.
export async function inspectMissingNicknameProfile(db, plan, uid, options = {}) {
  localOnly(db, plan, uid, options);
  return db.runTransaction(async tx => {
    const { state, pub, digest } = await observe(tx, db, plan, uid, options);
    if (pub.exists) fail('already-exists');
    return { digest: observationDigest(digest, state), checkpoint: state.checkpoint, epoch: state.epoch };
  }, { readOnly: true });
}

export async function repairMissingNicknameProfile(db, input, uid, expected, options = {}) {
  localOnly(db, input, uid, options);
  const plan = await authorizeNicknameNamespaceTransition(db, input, options);
  if (!Number.isSafeInteger(expected?.epoch) || expected.epoch < 0 ||
      !/^[a-f0-9]{64}$/.test(expected.checkpoint ?? '') || !/^[a-f0-9]{64}$/.test(expected.digest ?? '')) fail('missing-observation');
  return db.runTransaction(async tx => {
    const { control, state, pub, digest, fields } = await observe(tx, db, plan, uid, options);
    if (observationDigest(digest, expected) !== expected.digest) fail('source-changed');
    if (pub.exists) {
      // Only confirm an unchanged result from the immediately following
      // revision. Never merge with, overwrite or recreate an existing profile.
      if (state.epoch !== expected.epoch + 1 || !equal(pub.createTime, pub.updateTime) ||
          !equal(pub.createTime, control.updateTime) ||
          nicknameNamespaceTransitionHash(pub.data()) !== nicknameNamespaceTransitionHash(fields)) fail('already-exists');
      return { status: 'present', writes: 0 };
    }
    if (state.epoch !== expected.epoch || state.checkpoint !== expected.checkpoint) fail('checkpoint-changed');
    const mutation = await prepareNicknameNamespaceMutation(tx, db, { control });
    if (!mutation) fail('missing-fence');
    tx.create(pub.ref, fields);
    mutation.apply();
    return { status: 'created', writes: 1 + mutation.writes };
  });
}
