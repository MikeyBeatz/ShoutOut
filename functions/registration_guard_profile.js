// Candidate only. This module does not initialize Firebase or enable a hook.
export const registrationDevTarget = Object.freeze({projectId: 'shoutout-dev-46c81', number: '696035472864', region: 'europe-west3'});
export const registrationDevEndpointUri = 'https://europe-west3-shoutout-dev-46c81.cloudfunctions.net/registrationCreateGuardDev';
export const registrationDevResources = Object.freeze({region: 'europe-west3', minInstances: 0, maxInstances: 1,
  concurrency: 1, memory: '256MiB', timeoutSeconds: 7});

export function registrationDevPolicy({scopeId, keyFingerprint}) {
  if (!/^dev-[a-f0-9]{32}$/.test(scopeId ?? '') || !/^[a-f0-9]{64}$/.test(keyFingerprint ?? '')) throw Error('registration-dev-policy-binding');
  return {schemaVersion: 1, purpose: 'dev-controlled-pilot', projectId: registrationDevTarget.projectId, scopeId, keyFingerprint,
    global: {limit: 100, windowMs: 3600000}, ip: {limit: 10, windowMs: 3600000},
    receiptRetentionMs: 7200000, ipRetentionMs: 7200000, eventMaxAgeMs: 900000, clockSkewMs: 30000, handlerBudgetMs: 4000};
}

export function matchesRegistrationDevPolicy(policy) {
  try {
    const expected = registrationDevPolicy(policy);
    return Object.keys(expected).every(key => typeof expected[key] === 'object'
      ? Object.keys(expected[key]).length === Object.keys(policy[key] ?? {}).length &&
        Object.keys(expected[key]).every(field => expected[key][field] === policy[key][field])
      : expected[key] === policy[key]);
  } catch { return false; }
}
