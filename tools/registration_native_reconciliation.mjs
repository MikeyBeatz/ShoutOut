// The Jan 1 pilot stopped before the first user step. Its original receipt
// remains a failure. Only the PC cleanup session can use this review, never
// an activation, restore, Cloud Shell session or ordinary cleanup command.
import {digest} from './registration_protection_state.mjs';
import {validateNativeEntry} from './registration_native_record.mjs';
import {verifyNativeInventory} from './registration_native_audit.mjs';
import {protectedInventoryDigest} from './registration_native_window.mjs';

// Reviewed fingerprints include the complete local witness and each exact
// {runId, sequence, checksum, generation}. No identities or credentials.
const reviewed = Object.freeze({
  hosting:'4925804cb78161d8',
  witness:'3597ded4c229b4fd3a65fd54ae75c8ce2cae9598b67de30c5a175d52d88c5d01',
  pins:Object.freeze([
    'f452ff23ddb5a172f690f886eafe9094c1518093e42186ba9a46e09518e74f82',
    '587ad4c7d577082cbfc544ae1730f27456e3a0a326b0b6afa6b36ef8303fdd91',
    '63e76f712ed4de8a30c9f3c7c63867678b1b6a26233452083e0099044416e61d',
    'eff90ca9b68ebfb6664c1b835a74481be4fb3081adb7b75e85ca6f976673b54b',
    'f73cf11416ff644e71d9978c73588df2bdf092985d96cefeb57690ae0410b4d0',
    '52b41b029ebc301fcc5f6952032a46f63f819e2a8408ef64ffafd53bb94e971d',
    '878d0e3544569aa1d4ea2d34c76d8d84114662ecc84b560059b70b4c4bab27ce',
    'f79cc8e8fc577a7db804f1fd32f27ea1fa6706a87d63c6aaae313d47af096078',
  ]),
});
const off = {email:'OFF', auth:'OFF', firestore:'OFF'};
function requireProof(ok) {
  if (!ok) throw Error('native-timestamp-review-unconfirmed');
}

// The session always uses the built-in approval. Synthetic tests bind their
// own in-memory fixture without access to the authenticated session.
export function createTriggerReview({primary, cloud, runId, checksum}, approval = reviewed) {
  const {witness, hosting, pins} = structuredClone(approval);
  function local() {
    primary.assertOwned();
    const entry = validateNativeEntry(primary.load()?.witness);
    requireProof(digest(entry) === witness && entry.checksum === checksum);
    return entry.record;
  }
  const record = local();
  const {operator, baseline} = record;
  requireProof(record.closed && !record.rehearsal && !record.emergency &&
    record.protectedStateMatched === false && record.reason === 'observation-failed' &&
    record.userSteps === 0 && record.attempted.join() === 'email' && record.restored.join() === 'email' &&
    record.runId === runId && record.sequence === 8 && pins.length === record.sequence);
  const includes = pin => pin.runId === runId && digest(pin) === pins[pin.sequence - 1];
  return Object.freeze({
    runId, checksum, operator, includes,
    final:pin => pin.sequence === record.sequence && pin.checksum === checksum && includes(pin),
    accepts:entry => digest(entry) === witness,
    async verify() {
      local();
      const start = Date.now();
      const [view, version, owner] = await Promise.all([
        cloud.nativeInventory(), cloud.hostingVersion(), cloud.verifyOperator(),
      ]);
      verifyNativeInventory(view, off, start, Date.now());
      requireProof(owner === operator && version === hosting &&
        view.inventory.hookObservedUpdateTime === '2027-01-01T14:40:03.864Z' && view.legacyTriggerAuth);
      // Reconstruct the prior schema only in memory. Everything except the
      // single known trigger timestamp must match the original baseline.
      const original = {...view, state:{...view.state, auth:view.legacyTriggerAuth}};
      requireProof(protectedInventoryDigest(original) === baseline);
      local();
      return true;
    },
  });
}
