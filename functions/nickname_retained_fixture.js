// The independently reviewed plan supplies ONE
// commitment, never a predicate such as "test account" or "recent enough".
import { Timestamp } from 'firebase-admin/firestore';
import { accountDeletionJobRef } from './account_deletion_job.js';
import { accountPurgeJobRef, accountRetentionMillis, validateAccountPurgeJob } from './account_purge_guard.js';
import { nicknameNamespaceHash } from './nickname_namespace_epoch.js';
import { legacyNicknamePairValid, prepareNicknameNamespaceRow } from './nickname_namespace_rows.js';

const reject = (reason = 'identity') => { throw Error('nickname-retained-fixture-changed-' + reason); };
const stamp = t => [t.seconds, t.nanoseconds];
const before = (a, b) => a instanceof Timestamp && b instanceof Timestamp &&
  (a.seconds < b.seconds || a.seconds === b.seconds && a.nanoseconds < b.nanoseconds);

// Paths and both Firestore versions distinguish a rewrite or a recreated UID.
// The proof is an input to the plan hash. Never derive the approved value
// from the live row being evaluated.
export function retainedFixtureDigest(projectId, snapshots) {
  return nicknameNamespaceHash({ projectId, kind: 'retained-fixture-v1',
    versions: snapshots.map(s => [s.ref.path, stamp(s.createTime), stamp(s.updateTime)]) });
}

export async function verifyRetainedFixture(tx, db, plan, now) {
  if (db.projectId !== 'shoutout-rules-test' || plan.projectId !== db.projectId ||
      process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080') reject();
  return readRetainedEvidence(tx, db, plan, now);
}

// Read-only evidence. This does not authorize a migration or grant a write.
export async function readRetainedEvidence(tx, db, plan, now) {
  if (db.projectId !== plan.projectId) reject();
  const {uid, proofDigest} = plan.retainedFixture;
  const [user, pub, request] = await tx.getAll(db.doc('users/' + uid), db.doc('publicProfiles/' + uid),
    db.doc('accountDeletionRequests/' + uid));
  if (!user.exists || !pub.exists || pub.get('accountStatus') !== 'deleted' ||
      pub.get('schemaVersion') !== 1 || Object.keys(pub.data()).length !== 2 || !request.exists) reject();
  // Keep the normal checks for request identity, cancellation, checkpoint
  // structure, retention and sole claim. Nothing else can be overridden.
  const ordinary = await prepareNicknameNamespaceRow(tx, db, {collection: 'users', source: user,
    planDigest: plan.digest, operationKey: plan.operationKey, now});
  if (ordinary.reason !== 'retained-claim-after-request') reject();
  const identity = {projectId: db.projectId, userId: uid, requestCreateTime: request.createTime};
  const [claim, main, purge] = await tx.getAll(db.doc('nicknames/' + user.get('nicknameLower')),
    accountDeletionJobRef(db, identity), accountPurgeJobRef(db, identity));
  const confirmed = request.get('authDeletionConfirmedAt'), masked = main.get('publicIdentityMaskedAt');
  const end = Timestamp.fromMillis(request.createTime.toMillis() + accountRetentionMillis);
  // Only an untouched scheduled purge at stage zero is eligible.
  try { validateAccountPurgeJob(purge.data(), identity, 0); } catch { reject('purge'); }
  if (!legacyNicknamePairValid(user, claim) || !main.exists || !purge.exists ||
      main.get('schemaVersion') !== 5 || main.get('phase') !== 'content-archived' ||
      main.get('retentionPurgeEnabled') !== true || main.get('reservationKey') !== claim.id ||
      main.get('reservationNormalizationVersion') !== undefined || main.get('lastErrorCode') !== null ||
      purge.get('phase') !== 'scheduled' || purge.get('ingressClosedAt') !== null ||
      purge.get('leaseToken') !== null || purge.get('leaseUntil') !== null || purge.get('lastErrorCode') !== null ||
      purge.get('reservationKey') !== null || !end.isEqual(purge.get('nextAttemptAt')) || !before(now, end)) reject('jobs');
  if (!before(user.createTime, request.createTime) || !before(user.get('createdAt'), request.createTime) ||
      !before(request.createTime, confirmed) || !before(confirmed, claim.get('createdAt')) ||
      !before(main.createTime, claim.get('createdAt')) || !before(claim.get('createdAt'), claim.createTime) ||
      !before(request.updateTime, claim.createTime) || !before(pub.createTime, request.createTime)) reject('origin');
  if (!claim.createTime.isEqual(user.updateTime) || !claim.createTime.isEqual(claim.updateTime) ||
      !before(claim.createTime, masked) || !before(claim.createTime, pub.updateTime) ||
      before(main.get('updatedAt'), masked) || before(main.updateTime, pub.updateTime)) reject('repair');
  if (retainedFixtureDigest(db.projectId, [user, pub, claim, request, main, purge]) !== proofDigest) reject('version');
  const owners = await tx.get(db.collection('users').where('nicknameLower', '==', claim.id).limit(2));
  if (owners.size !== 1 || owners.docs[0].id !== uid) reject();
  return [user.ref.path, pub.ref.path, claim.ref.path];
}
