// Composition of the independently verified data/Auth/resource teardown phases.
// Persist the data-absence evidence before requesting project shutdown so a
// restart never needs to query an already disabled project's database again.
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { createCapacityTeardownSession } from './cloud_capacity_teardown_session.mjs';
import { teardownCapacityData } from './cloud_capacity_teardown_data.mjs';
import { teardownCapacityResources } from './cloud_capacity_teardown_resources.mjs';
import { requireCapacity as check, verifyCapacityDigest } from './cloud_capacity_core.mjs';
import { writeCapacityCheckpoint, readCapacityCheckpoint } from './cloud_capacity_runner.mjs';

export async function teardownCapacityProject(manifest, { directory, installation, ownership, port, escrow,
  billingAccountName, sourceMd5 = null, cohort = null, preflightRecovery = null } = {}, dependencies = {}) {
  check(directory && installation?.source === manifest.source && ownership?.digest === manifest.digest && port && escrow,
    'capacity-teardown-project-bound-inputs-required');
  const file = name => resolve(directory, name + '.json'), stateFile = file('teardown');
  const state = existsSync(stateFile) ? readCapacityCheckpoint(stateFile) : { digest: manifest.digest, dataGoneProof: null, complete: false };
  check(state.digest === manifest.digest, 'capacity-teardown-project-manifest-changed');
  const save = () => writeCapacityCheckpoint(stateFile, state); save();
  if (preflightRecovery) {
    verifyCapacityDigest(preflightRecovery);
    check(preflightRecovery.approval === 'call_d5f17b5d7e9d48d29ca0eff1152f4489' && preflightRecovery.manifestDigest === manifest.digest,
      'capacity-teardown-recovery-proof-required');
  }
  const session = (dependencies.createSession ?? createCapacityTeardownSession)(manifest, port, escrow, file('teardown-transport'));
  if (!state.dataGoneProof) {
    // Keep the original empty-Auth and bootstrap inventory evidence intact.
    // A subsequently imported cohort has its own birth-checked cleanup proof.
    const data = await (dependencies.teardownData ?? teardownCapacityData)(manifest, installation, ownership, cohort, session,
      file(preflightRecovery ? 'teardown-data-post-preflight' : 'teardown-data'));
    check(data.complete === true && data.manifestDigest === manifest.digest && data.databaseAbsent === true && data.identitiesAbsent === true &&
      /^[a-f0-9]{64}$/.test(data.ownershipDigest ?? ''), 'capacity-teardown-project-data-proof-required');
    state.dataGoneProof = data; save();
  }
  const resources = await (dependencies.teardownResources ?? teardownCapacityResources)(manifest, installation, port, session, file('teardown-resources'),
    { dataGoneProof: state.dataGoneProof, sourceMd5, billingAccountName });
  check(resources.complete === true && resources.manifestDigest === manifest.digest && resources.billingDisabledVerified === true &&
    resources.projectState === 'DELETE_REQUESTED', 'capacity-teardown-project-shutdown-required');
  state.resources = resources; state.complete = true; save();
  return { complete: true, manifestDigest: manifest.digest, data: state.dataGoneProof, resources,
    transport: session.summary(), physicalProjectDeletionComplete: false, actualInvoiceVerified: false };
}
