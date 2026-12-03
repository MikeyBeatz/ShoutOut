// Runtime-neutral client configuration for the explicit local protocol bridge.
// It supplies expected response scopes, never credentials or cloud authority.
import { validateCapacityK6Profile } from './cloud_capacity_k6_profile.mjs';

export const capacityK6ProbeProject = 'shoutout-capacity-20261201';
const fail = code => { throw Error(code); };
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
function exactData(value, names) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return false;
  const keys = Reflect.ownKeys(value);
  return keys.length === names.length && keys.every(key => typeof key === 'string' && names.includes(key) &&
    (() => { const descriptor = Object.getOwnPropertyDescriptor(value, key);
      return descriptor?.enumerable === true && Object.hasOwn(descriptor, 'value'); })());
}

/** This config can enable only loopback client traffic. The Node owner must
 * independently bind probeDigest, prepaid authority and the private identity
 * map; possession of these public scalar scopes authorizes no provider call.
 * manifestDigest remains the unchanged pacing/funding profile's digest.
 */
export function validateCapacityK6ProbeConfig(config, digestFn) {
  if (!exactData(config, ['gateOrigin', 'manifestDigest', 'profile', 'project', 'uids', 'probeDigest']) ||
    !hex(config.manifestDigest) || !hex(config.probeDigest) || typeof config.gateOrigin !== 'string')
    fail('capacity-k6-probe-config');
  const match = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})$/.exec(config.gateOrigin);
  if (!match || Number(match[1]) > 65535) fail('capacity-k6-probe-loopback-only');
  validateCapacityK6Profile(config.profile, digestFn);
  if (config.manifestDigest !== config.profile.digest || config.project !== capacityK6ProbeProject ||
    !Array.isArray(config.uids) || config.uids.length !== 100 || Reflect.ownKeys(config.uids).length !== 101)
    fail('capacity-k6-probe-scope');
  const descriptors = Array.from({ length: 100 }, (_, index) => Object.getOwnPropertyDescriptor(config.uids, String(index)));
  if (descriptors.some(row => !row || !row.enumerable || !Object.hasOwn(row, 'value') || typeof row.value !== 'string'))
    fail('capacity-k6-probe-scope');
  const prefix = /^cap_([a-f0-9]{12})_0$/.exec(descriptors[0].value)?.[1];
  if (!prefix || descriptors.some((row, index) => row.value !== `cap_${prefix}_${index}`))
    fail('capacity-k6-probe-scope');
  return config;
}
