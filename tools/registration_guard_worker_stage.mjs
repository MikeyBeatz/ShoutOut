// Worker prerequisites have their own journal. They never masquerade as an
// atomic guard deployment, and failure cannot strand an unsent Auth hook.
import {registrationTransitionDigest as digest, RegistrationGuardNotSent, validateRegistrationGuardTransitionPlan} from './registration_guard_transition.mjs';
import {registrationCliReason} from './registration_guard_cli.mjs';
const fail = reason => {throw Error('registration-worker-stage-' + reason);};
const equal = (a, b) => digest(a) === digest(b);
export async function stageRegistrationGuardWorkers({plan: input, bundles, store, run, verifyGroup, verifyAll, authorize, observe = async () => {}, clock = Date.now}) {
  const plan = validateRegistrationGuardTransitionPlan(input);
  if (!Array.isArray(bundles) || bundles.length !== 2 || bundles[0].name === bundles[1].name ||
      bundles.some(row => !['accountDeletionRequestCreatedDev', 'resumeAccountDeletionJobsDev'].includes(row.name))) fail('selection');
  const groups = equal(bundles[0].hashes, bundles[1].hashes)
    ? [{...bundles[0], names: bundles.map(row => row.name), selector: bundles.map(row => row.selector).join(',')}] : bundles.map(row => ({...row, names: [row.name]}));
  let state = await store.load();if (!state) state = {version: 1, planDigest: plan.digest, pending: null, receipts: []};
  if (state.version !== 1 || state.planDigest !== plan.digest || !Array.isArray(state.receipts) || state.receipts.length > 2) fail('journal');
  for (const group of groups) {
    const binding = {names: group.names, bundleDigest: digest(group.hashes)};
    const record = event => observe({...event, ...binding});
    const prior = state.receipts.find(row => equal(row.names, group.names));
    if (prior) {if (prior.bundleDigest !== binding.bundleDigest) fail('artifact-drift');await verifyGroup(group.names);continue;}
    if (state.pending) {
      if (!equal(state.pending.names, binding.names) || state.pending.bundleDigest !== binding.bundleDigest) fail('pending-other-group');
      let observed;
      try {observed = await verifyGroup(group.names);} catch (error) {
        await record({phase: 'reconcile-rejected', reason: registrationCliReason(error)});throw error;
      }
      state = {...state, pending: null, receipts: [...state.receipts, {...binding, at: clock(), proofDigest: observed.digest, reconciled: true}]};
      await store.save(state);continue;
    }
    try {await authorize();} catch (error) {
      await record({phase: 'preflight-rejected', reason: registrationCliReason(error)});throw new RegistrationGuardNotSent('worker-stage-preflight');
    }
    const at = clock();if (!Number.isSafeInteger(at) || at < plan.createdAt || at >= plan.expiresAt) {
      await record({phase: 'preflight-rejected', reason: 'registration-worker-stage-expired'});throw new RegistrationGuardNotSent('worker-stage-expired');
    }
    const pending = {...binding, at};await store.save({...state, pending});
    const saved = await store.load();if (!equal(saved.pending, pending)) fail('checkpoint-drift');
    await record({phase: 'pending-written'});
    // A thrown/rejected CLI invocation stays pending. Reopening may only
    // prove its exact poststate; it never resends that invocation.
    try {await run(group, {observe: record});} catch (error) {
      await record({phase: 'run-rejected', reason: registrationCliReason(error)});throw error;
    }
    let observed;
    try {observed = await verifyGroup(group.names);} catch (error) {
      await record({phase: 'poststate-rejected', reason: registrationCliReason(error)});throw error;
    }
    const after = await store.load();
    if (!equal(after.pending, pending)) fail('checkpoint-drift');
    state = {...after, pending: null, receipts: [...after.receipts, {...binding, at: clock(), proofDigest: observed.digest}]};await store.save(state);
    await record({phase: 'group-confirmed'});
  }
  try {return await verifyAll();} catch (error) {
    await observe({phase: 'all-proof-rejected', names: bundles.map(row => row.name), bundleDigest: digest(bundles.map(row => row.hashes)), reason: registrationCliReason(error)});throw error;
  }
}
