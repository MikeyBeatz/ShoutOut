// Explicit Auth wire protocol. No credentials, implicit fetch, retry or CLI.
import {createRegistrationGuardAuthReader} from './registration_guard_auth_read.mjs';
import {registrationDevEndpointUri, registrationDevTarget} from '../functions/registration_guard_profile.js';
import {registrationTransitionDigest, validateRegistrationGuardTransitionPlan, RegistrationGuardNotSent} from './registration_guard_transition.mjs';

const configUri = `https://identitytoolkit.googleapis.com/admin/v2/projects/${registrationDevTarget.projectId}/config`;
const fail = reason => {throw Error('registration-auth-write-' + reason);};
export function createRegistrationGuardAuthWriter({send, authorize, clock = Date.now}) {
  if (typeof send !== 'function' || typeof authorize !== 'function') fail('authorized-transport-required');
  const reader = createRegistrationGuardAuthReader({send, clock});
  return {async mutate(command, input, expected) {
    let prepared;
    try {prepared = await preflight(command, input, expected);} catch (error) {throw new RegistrationGuardNotSent(error.message);}
    if (prepared.unchanged) return prepared;
    const {blockingFunctions, current, wanted} = prepared;
    // From this point any error is uncertain, including a rejected promise.
    const response = await send('PATCH', configUri + '?updateMask=blockingFunctions', {blockingFunctions}, 'write');
    if (response.status < 200 || response.status >= 300) fail('mutation-http-' + Number(response.status));
    const after = await reader.inspect({restoring: command === 'detach'});
    if (after.hook !== wanted || after.protectedDigest !== current.protectedDigest || after.emailMode !== current.emailMode ||
        command === 'attach' && registrationTransitionDigest(after.providers) !== registrationTransitionDigest(current.providers)) fail('unconfirmed-poststate');
    return {changed: true, hook: after.hook};
  }};
  async function preflight(command, input, expected) {
    const plan = validateRegistrationGuardTransitionPlan(input);
    if (plan.schemaVersion !== 2 || !['attach', 'detach'].includes(command) || !expected) fail('window-command');
    const before = await reader.readForMutation({restoring: command === 'detach'}), current = before.inventory;
    if (current.protectedDigest !== expected.protectedDigest || current.hook !== expected.hook ||
        current.emailMode !== expected.emailMode || command === 'attach' &&
        registrationTransitionDigest(current.providers) !== registrationTransitionDigest(expected.providers)) fail('auth-drift');
    if (current.hook !== null && current.hook !== registrationDevEndpointUri) fail('foreign-hook');
    if (command === 'attach' && (current.protectedDigest !== plan.baseline.protectedDigest || current.emailMode !== 'OFF' ||
        registrationTransitionDigest(current.providers) !== registrationTransitionDigest(plan.baseline.providers))) fail('activation-drift');
    const wanted = command === 'attach' ? registrationDevEndpointUri : null;
    if (current.hook === wanted) return {unchanged: true};
    await authorize(command, plan); // May wait for bounded source/IAM reads.
    // Re-read after that wait. An old Auth snapshot must not become the PATCH
    // body merely because worker preparation eventually succeeded. This is a
    // fresh preflight, not a claim that the provider supplies an atomic CAS.
    const latest = await reader.readForMutation({restoring: command === 'detach'}), fresh = latest.inventory, at = clock();
    if (!Number.isSafeInteger(at) || at < current.observedAt || at < fresh.observedAt ||
        command === 'attach' && at >= plan.expiresAt) fail('expired-or-clock');
    if (fresh.protectedDigest !== current.protectedDigest || fresh.hook !== current.hook || fresh.emailMode !== current.emailMode ||
        command === 'attach' && registrationTransitionDigest(fresh.providers) !== registrationTransitionDigest(current.providers)) fail('auth-drift');
    const blockingFunctions = structuredClone(latest.config.blockingFunctions ?? {});
    blockingFunctions.triggers = {...blockingFunctions.triggers};
    // updateTime is output-only. Keep all other trigger/forwarding fields.
    for (const trigger of Object.values(blockingFunctions.triggers)) delete trigger.updateTime;
    if (wanted) blockingFunctions.triggers.beforeCreate = {functionUri: wanted};
    else delete blockingFunctions.triggers.beforeCreate;
    return {blockingFunctions, current: fresh, wanted};
  }
}
