// Live100 SDK wrapper. Local probe descriptors and legacy permits are refused.
import { isCapacityK6LivePrepaid, validateCapacityK6LiveAuthorization } from './cloud_capacity_k6_live_authorization.mjs';
import { validateCapacityK6LiveUpstream } from './cloud_capacity_k6_live_transport.mjs';
import { withCapacitySdkIdentityCore } from './cloud_capacity_sdk_identity_core.mjs';

const bindings = new WeakMap();
const check = (ok, code) => { if (!ok) throw Error('capacity-k6-live-identity-' + code); };
export const isCapacityK6LiveIdentity = value => bindings.has(value);
export function validateCapacityK6LiveIdentity(identity, cap, prepaid, upstream) {
  const binding = bindings.get(identity);
  check(binding && binding.cap === cap && binding.prepaid === prepaid && binding.upstream === upstream, 'owner-binding-required');
  validateCapacityK6LiveAuthorization(cap, prepaid, { stage: 'workload' });
  validateCapacityK6LiveUpstream(upstream, cap, prepaid); binding.active(); return identity;
}
export async function withCapacityK6LiveIdentity(cap, prepaid, upstream, run) {
  check(isCapacityK6LivePrepaid(prepaid), 'funding-required');
  validateCapacityK6LiveAuthorization(cap, prepaid, { stage: 'workload' });
  validateCapacityK6LiveUpstream(upstream, cap, prepaid); check(typeof run === 'function', 'callback-required');
  return withCapacitySdkIdentityCore({ scope: cap, prepaid, upstream, configuration: upstream.sdkConfig,
    getOperatorToken: () => upstream.getOperatorToken(), validateBinding: () => {
      validateCapacityK6LiveAuthorization(cap, prepaid, { stage: 'workload' }); validateCapacityK6LiveUpstream(upstream, cap, prepaid); },
    errorPrefix: 'capacity-k6-live-identity', stopPrefix: 'live-identity', appNamePrefix: 'capacity-k6-live' },
  async ({ identity, metrics, assertActive }) => {
    bindings.set(identity, { cap, prepaid, upstream, active: assertActive });
    try { return await run({ identity, metrics }); } finally { bindings.delete(identity); }
  });
}
