// Public, versioned rejection marker; never interpolate context or credentials.
export function registrationGuardWireMessage(reason) {
  if (!['limited', 'unavailable'].includes(reason)) throw Error('invalid-registration-guard-reason');
  return JSON.stringify({kind: 'shoutout-registration-guard', version: 1, reason});
}
