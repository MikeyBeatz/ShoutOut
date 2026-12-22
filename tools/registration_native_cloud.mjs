// The native pilot has no access to the legacy upgrade, IAM, provider or
// account operations. Only the window owns the journal and release checks.
import {createRegistrationCloud, nativeHostingUrl} from './registration_protection_cloud.mjs';
import {nativeModeAdapter, NativeChangeNotSent} from './registration_native_window.mjs';
import {checkReportWindow} from './registration_native_audit.mjs';
import {appCheckFilter, appCheckSources} from './registration_protection_audit.mjs';
import {target} from './registration_protection_state.mjs';
export {openNativeSession as openNativeCloud} from './registration_protection_cloud.mjs';

const policyUrl = 'https://cloudresourcemanager.googleapis.com/v3/projects/' + target.number + ':getIamPolicy';
const filters = new Set([
  ...['token_count', 'verdict_count', 'risk_scores'].map(suffix =>
    'metric.type="identitytoolkit.googleapis.com/recaptcha/' + suffix + '"'),
  ...Object.keys(appCheckSources).map(appCheckFilter),
]);

// timeSeries is the only read that accepts a URL from a caller. Allow exactly
// the unaligned, bounded queries produced by collectAuditMetrics.
function checkQuery(method, url, now) {
  if (method !== 'GET' || typeof url !== 'string') throw Error('native-metric-query');
  const u = new URL(url), q = u.searchParams;
  const keys = ['filter', 'interval.startTime', 'interval.endTime', 'view', 'pageSize'];
  if (q.get('pageToken')) keys.push('pageToken');
  checkReportWindow({start: q.get('interval.startTime'), end: q.get('interval.endTime')}, now);
  if (u.href !== url || u.username || u.password || u.hash || u.origin !== 'https://monitoring.googleapis.com' ||
      u.pathname !== '/v3/projects/' + target.project + '/timeSeries' || q.size !== keys.length ||
      keys.some(key => q.getAll(key).length !== 1) || q.get('view') !== 'FULL' || q.get('pageSize') !== '100' ||
      !filters.has(q.get('filter'))) {
    throw Error('native-metric-query');
  }
}

// Channel.release is the current release. Listing all site releases can
// select a newer preview channel instead of the default live channel.
async function hostingVersion(read) {
  const {status, body} = await read('GET', nativeHostingUrl);
  const site = 'sites/' + target.project, release = body?.release;
  const prefix = site + '/versions/', version = release?.version?.name;
  if (status !== 200 || body?.name !== site + '/channels/live' ||
      !['DEPLOY', 'ROLLBACK'].includes(release?.type) || release.version?.status !== 'FINALIZED' ||
      typeof version !== 'string' || !version.startsWith(prefix) ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(version.slice(prefix.length))) throw Error('native-hosting-unproven');
  return version.slice(prefix.length);
}

// Never relay provider errors, CLI diagnostics, raw bodies or user-supplied
// URLs in exceptions. The caller only receives fixed, stage-specific errors.
async function checked(stage, action) {
  try { return await action(); } catch { throw Error('native-' + stage + '-unproven'); }
}

// Pure adapter over the calling CLI session. Reject its fallback credential
// before introspection and re-verify the same principal on every token change.
// Neither the bearer nor the e-mail is returned by openNativeCloud.
export async function bindNativeOperator({token, identify, refresh}) {
  let email, verified;
  const bearer = () => checked('credential', async () => {
    const access = await token();
    if (typeof refresh !== 'string' || !refresh || typeof access !== 'string' || !access ||
        /\s/.test(access) || access === refresh) throw Error('native-access-unavailable');
    if (access !== verified) {
      const current = await identify(access);
      if (typeof current !== 'string' || !current || email && current !== email) throw Error('native-operator-changed');
      email = current;
      verified = access;
    }
    return access;
  });
  await bearer();
  return {email, bearer};
}

export async function createNativeCloud({send, operator, authorizeChange, recoveryOnly = true, clock = Date.now,
  confirmIntent, confirmVersion,
  prepareWrite = async (...args) => ({operator, dispatch: () => send(...args)})}) {
  if (typeof send !== 'function' || typeof operator !== 'string' || !operator ||
      typeof authorizeChange !== 'function' || typeof prepareWrite !== 'function' || typeof recoveryOnly !== 'boolean') {
    throw Error('native-authorization-required');
  }
  async function read(method, url, body, kind = 'read') {
    const policy = method === 'POST' && url === policyUrl;
    if (kind !== 'read' || !(method === 'GET' && body === undefined || policy)) throw Error('native-read-target');
    const result = await send(method, url, body, kind);
    const data = result.body;
    if (result.status === 200 && (!data || typeof data !== 'object' || Array.isArray(data) ||
        Object.hasOwn(data, 'error') || data.unreachable?.length || data.executionErrors?.length ||
        data.enforcementMode === null || data.recaptchaConfig?.emailPasswordEnforcementState === null)) {
      throw Error('native-incomplete-read');
    }
    if (policy && (typeof data?.etag !== 'string' || !Array.isArray(data.bindings) ||
        data.bindings.some(b => !Array.isArray(b?.members) ||
          (Object.hasOwn(b, 'condition') && !b.condition)))) throw Error('native-incomplete-policy');
    return result;
  }

  const source = createRegistrationCloud({send: read, operator, clock});
  const cloud = Object.freeze({
    verifyOperator: () => checked('owner', source.verifyOperator),
    nativeInventory: () => checked('inventory', source.nativeInventory),
    verifyMetricDescriptors: () => checked('auth-descriptors', source.verifyMetricDescriptors),
    appCheckDescriptors: () => checked('appcheck-descriptors', source.appCheckDescriptors),
    hostingVersion: () => checked('hosting', () => hostingVersion(read)),
    readMetrics: (method, url) => checked('metrics', async () => {
      checkQuery(method, url, clock());
      const result = await source.readMetrics(method, url);
      if (result.status !== 200) throw Error('native-metrics-failed');
      return result;
    }),
  });
  const owner = await cloud.verifyOperator();
  const reader = nativeModeAdapter(read);
  const readMode = field => checked('mode', () => reader.read(field));
  let busy = false;
  async function change(field, value) {
    if (busy || (recoveryOnly && value !== 'OFF')) throw new NativeChangeNotSent('native-change-not-sent');
    busy = true;
    let dispatched = false;
    try {
      // Reuse the fixed resource names, enum allowlists and field masks.
      // OFF must remain possible for an independent resource during outages.
      await nativeModeAdapter(async (method, url, body, kind) => {
        const prepared = await prepareWrite(method, url, body, kind);
        if (method !== 'PATCH' || kind !== 'write' || prepared.operator !== operator ||
            typeof prepared.dispatch !== 'function' || (confirmIntent !== undefined && await confirmIntent() !== true) ||
            await cloud.verifyOperator() !== owner || await readMode(field) === value ||
            (confirmVersion !== undefined && await confirmVersion() !== true) ||
            authorizeChange({field, value, operator: owner}) !== true) {
          throw Error('native-not-authorized');
        }
        dispatched = true;
        return prepared.dispatch();
      }).change(field, value);
    } catch {
      if (!dispatched) throw new NativeChangeNotSent('native-change-not-sent');
      // Even an apparent rejection may have been delivered after a commit.
      // Only a subsequent direct GET by the window can resolve that intent.
      throw Error('native-write-unconfirmed');
    } finally { busy = false; }
  }
  return Object.freeze({cloud, modes: Object.freeze({read: readMode, change}), operator: owner});
}
