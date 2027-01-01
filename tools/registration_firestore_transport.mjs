// Cloud Shell only. No project, URL, service or credentials from the receipt.
import {isDeepStrictEqual as same} from 'node:util';
import {createNativeCloud} from './registration_native_cloud.mjs';
import {bodyOf, cloudShellOperator} from './registration_native_session.mjs';
import {NativeChangeNotSent, nativeModeResource} from './registration_native_window.mjs';
import {nativeHostingUrl} from './registration_protection_cloud.mjs';
import {target} from './registration_protection_state.mjs';

const service = nativeModeResource('firestore');
const policy = 'https://cloudresourcemanager.googleapis.com/v3/projects/' + target.number + ':getIamPolicy';
const metrics = 'https://monitoring.googleapis.com/v3/projects/' + target.project + '/timeSeries?';
const fresh = (at, now) => Number.isSafeInteger(at) && Number.isSafeInteger(now) && now >= at && now - at <= 60000;
const validEtag = tag => typeof tag === 'string' && tag.length > 0 && tag === tag.trim();
function check(ok) {
  if (!ok) throw Error('firestore-transport-rejected');
}

// Keep provider responses, OAuth and gcloud diagnostics out of error reports.
async function guarded(stage, run) {
  try { return await run(); } catch { throw Error('firestore-transport-' + stage); }
}

export async function firestoreTransport({action, request = fetch, exec, clock = Date.now, authorize}) {
  check(['preflight','inspect','pilot','restore'].includes(action));
  const {email, bearer} = await guarded('credential', () => cloudShellOperator({request, exec, clock}));
  const options = (method, credential, body) => ({
    method, redirect:'error', signal:AbortSignal.timeout(15000),
    headers:{Authorization:'Bearer ' + credential, 'x-goog-user-project':target.project,
      ...(body === undefined ? {} : {'content-type':'application/json'})},
    ...(body === undefined ? {} : {body:JSON.stringify(body)}),
  });
  async function decode(response) {
    const time = Date.parse(response.headers.get('date'));
    check(response.status === 200 && !response.redirected && Math.abs(clock() - time) <= 60000);
    const body = JSON.parse((await bodyOf(response, 2 * 1024 * 1024)).toString('utf8'));
    check(body && typeof body === 'object' && !Array.isArray(body) && !Object.hasOwn(body, 'error'));
    return body;
  }
  async function readJson(method, url, body) {
    return decode(await request(url, options(method, await bearer(), body)));
  }
  // createNativeCloud validates the exact, bounded monitoring query and the
  // active Hosting channel. It has no write capability in this transport.
  async function send(method, url, body, kind) {
    check(kind === 'read' && (
      method === 'POST' && url === policy && same(body, {options:{requestedPolicyVersion:3}}) ||
      method === 'GET' && body === undefined && (url === nativeHostingUrl || url.startsWith(metrics))));
    return {status:200, body:await readJson(method, url, body)};
  }
  const {operator, cloud} = await createNativeCloud({operator:email, send, authorizeChange:() => false, clock});
  let prepared, observed, busy = false;
  let next = action === 'pilot' ? 'ENFORCED' : action === 'restore' ? 'OFF' : null;
  let activatedRevision;

  async function verifyOperator() {
    prepared = null;
    return guarded('owner', async () => {
      const at = clock();
      check(await cloud.verifyOperator() === operator);
      prepared = {at, credential:await bearer()};
      return operator;
    });
  }

  function validate(field, body) {
    check(body.name === nativeModeResource(field).name && !body.nextPageToken &&
      !body.unreachable?.length && !body.executionErrors?.length);
    if (field !== 'email') check(validEtag(body.etag));
    return body;
  }
  async function readFields(fields) {
    check(!busy);
    busy = true;
    observed = null;
    try {
      return await guarded('read', async () => {
        const at = clock();
        const all = await Promise.all(fields.map(async field =>
          [field, validate(field, await readJson('GET', nativeModeResource(field).url))]));
        const result = Object.fromEntries(all);
        const {etag, enforcementMode = 'OFF'} = result.firestore;
        observed = {at, etag, enforcementMode};
        return result;
      });
    } finally { busy = false; }
  }

  async function patch(command) {
    check(!busy);
    busy = true;
    let dispatched = false;
    try {
      return await guarded('patch', async () => {
        const mode = next, now = clock();
        check(mode && prepared && observed && fresh(prepared.at, now) && fresh(observed.at, now));
        check(observed.enforcementMode === (mode === 'OFF' ? 'ENFORCED' : 'OFF') &&
          (!activatedRevision || observed.etag === activatedRevision));
        const body = {name:service.name, etag:observed.etag, enforcementMode:mode};
        const exact = {name:service.name, updateMask:service.mask, body};
        check(same(command, exact));
        const init = options('PATCH', prepared.credential, body);
        // Consume before dispatch. Only a verified activation response permits
        // a second write in this session. No retries on a lost response.
        next = observed = prepared = null;
        check(typeof authorize === 'function' && authorize(exact) === true);
        dispatched = true;
        const response = await request(service.url + '?updateMask=' + service.mask, init);
        const ack = validate('firestore', await decode(response));
        check((ack.enforcementMode === undefined ? 'OFF' : ack.enforcementMode) === mode && ack.etag !== body.etag);
        if (mode === 'ENFORCED') {
          activatedRevision = ack.etag;
          next = 'OFF';
        }
        return ack;
      });
    } catch (error) {
      if (!dispatched) throw new NativeChangeNotSent('firestore-transport-unsent');
      throw error;
    } finally { busy = false; }
  }

  return Object.freeze({operator, verifyOperator, patch,
    read:() => readFields(['email','auth','firestore']),
    readFirestore:async () => (await readFields(['firestore'])).firestore,
    cloud:Object.freeze({hostingVersion:cloud.hostingVersion, readMetrics:cloud.readMetrics, verifyOperator}),
  });
}
