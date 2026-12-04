// Genuine Firebase SDK confined to the original branded local mock scope.
import { isCapacityPrepaid } from './cloud_capacity_prepaid.mjs';
import { validateCapacityK6ProbeContract } from './cloud_capacity_k6_probe_contract.mjs';
import { isCapacityK6ProbeUpstream } from './cloud_capacity_k6_probe_fixture.mjs';
import { withCapacitySdkIdentityCore } from './cloud_capacity_sdk_identity_core.mjs';

const genuine = new WeakSet(), bindings = new WeakMap();
const check = (ok, code) => { if (!ok) throw Error('capacity-k6-probe-identity-' + code); };
export const isCapacityK6ProbeIdentity = identity => genuine.has(identity);
export function validateCapacityK6ProbeIdentity(identity, contract, prepaid, upstream) {
  const binding = bindings.get(identity);
  check(genuine.has(identity) && binding?.contract === contract && binding.prepaid === prepaid && binding.upstream === upstream,
    'owner-binding-required');
  validateCapacityK6ProbeContract(contract, prepaid);
  check(isCapacityK6ProbeUpstream(upstream) && upstream.contractDigest === contract.digest, 'owned-upstream-required');
  binding.active(); return identity;
}
export async function withCapacityK6ProbeIdentity(contract, prepaid, upstream, run) {
  check(isCapacityPrepaid(prepaid), 'funding-required'); validateCapacityK6ProbeContract(contract, prepaid);
  check(isCapacityK6ProbeUpstream(upstream) && upstream.contractDigest === contract.digest, 'owned-upstream-required');
  check(typeof run === 'function', 'callback-required');
  check(upstream.mockConfig?.apiKey === 'local_mock_capacity_key_0123456789' &&
    upstream.mockConfig?.debugToken === '00000000-0000-4000-8000-000000000001' &&
    upstream.operatorToken === 'owned-mock-operator', 'mock-config-required');
  return withCapacitySdkIdentityCore({ scope: { ...contract, projectNumber: contract.identityManifest.projectNumber },
    prepaid, upstream, configuration: upstream.mockConfig, getOperatorToken: async () => upstream.operatorToken,
    validateBinding: () => { validateCapacityK6ProbeContract(contract, prepaid);
      check(isCapacityK6ProbeUpstream(upstream) && upstream.contractDigest === contract.digest, 'owned-upstream-required'); },
    errorPrefix: 'capacity-k6-probe-identity', stopPrefix: 'probe-identity', appNamePrefix: 'capacity-k6-probe' },
  async ({ identity, metrics, assertActive }) => {
    genuine.add(identity); bindings.set(identity, { contract, prepaid, upstream, active: assertActive });
    try { return await run({ identity, metrics }); }
    finally { genuine.delete(identity); bindings.delete(identity); }
  });
}
