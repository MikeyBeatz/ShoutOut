// A single CLI session for the DEV storage handover drill. No live pilot,
// mode changes, rules publication, object listing or arbitrary upload.
import {createRequire} from 'node:module';
import {isDeepStrictEqual} from 'node:util';
import {digest, target} from './registration_protection_state.mjs';
import {createRegistrationCloud, registrationCloudResponseBody} from './registration_protection_cloud.mjs';
import {bindNativeOperator} from './registration_native_cloud.mjs';
import {drillEntry, drillUpload} from './registration_native_objects.mjs';
import {checkedPin} from './registration_native_pins.mjs';

const modes = ['check', 'enforce', 'prepare', 'cleanup'];
const bucket = target.project + '.firebasestorage.app';
const storage = 'https://storage.googleapis.com/storage/v1/b/' + bucket;
const upload = 'https://storage.googleapis.com/upload/storage/v1/b/' + bucket +
  '/o?uploadType=multipart&ifGenerationMatch=0&projection=full';
const rules = 'https://firebaserules.googleapis.com/v1/projects/' + target.project;
const documents = `projects/${target.project}/databases/(default)/documents/`;
const drill = documents + 'registrationNativeDrill/handoverV1';
const firestore = 'https://firestore.googleapis.com/v1/';
const documentUrl = firestore + drill;
const pilotUrl = firestore + documents + 'registrationNativeRecovery/pilotV1';
const iam = `https://cloudresourcemanager.googleapis.com/v3/projects/${target.number}:getIamPolicy`;
const scope = 'https://www.googleapis.com/auth/cloud-platform';
const policyReads = new Set([
  storage + '?fields=kind,name,projectNumber,metageneration,iamConfiguration,cors,retentionPolicy,' +
    'softDeletePolicy,versioning,defaultEventBasedHold,lifecycle',
  storage + '/iam?optionsRequestedPolicyVersion=3',
  storage + '/defaultObjectAcl?fields=kind,items(entity,role)',
  rules + '/releases/firebase.storage/' + bucket,
]);

function check(value) {
  if (!value) throw Error('native-drill-transport-rejected');
}

function validGeneration(value) {
  return /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n;
}

function version(url) {
  const prefix = documentUrl + '?currentDocument.updateTime=';
  const time = decodeURIComponent(url.slice(prefix.length));
  return url === prefix + encodeURIComponent(time) &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.(?:\d{3}|\d{6}(?:000)?))?Z$/.test(time) &&
    !time.startsWith('0000') && new Date(time).toISOString().slice(0, 19) === time.slice(0, 19);
}

function drillObject(name, operator) {
  const [, runId, index, checksum] =
    /^registrationNativeDrill\/v1\/([a-f0-9]{32})\/([12])-([a-f0-9]{64})\.json$/.exec(name) ?? [];
  const sequence = Number(index);
  check(runId && drillEntry(runId, sequence, operator).checksum === checksum);
  return {runId, sequence};
}

function objectRequest(mode, method, url, kind, operator) {
  const base = storage + '/o/';
  const [encoded, query] = url.slice(base.length).split('?');
  check(url === base + encoded + '?' + query);
  const name = decodeURIComponent(encoded);
  check(encodeURIComponent(name) === encoded);
  const ref = drillObject(name, operator);
  if (method === 'GET' && kind === 'object-metadata') {
    const prefix = 'projection=full&generation=';
    check(query === 'projection=full' || (query.startsWith(prefix) && validGeneration(query.slice(prefix.length))));
    return {};
  }
  const deleting = method === 'DELETE' && mode === 'cleanup' && kind === 'object-delete';
  check(deleting || (method === 'GET' && kind === 'object-media'));
  const prefix = deleting ? '' : 'alt=media&';
  const generation = /\bgeneration=([1-9]\d{0,18})&/.exec(query)?.[1];
  check(validGeneration(generation) && query === prefix + 'generation=' + generation + '&ifGenerationMatch=' + generation +
    '&ifMetagenerationMatch=1');
  return deleting ? ref : {media:true};
}

function createRequest(url, value, operator) {
  check(url === upload + '&predefinedAcl=private');
  check(Buffer.isBuffer(value?.bytes) && value.bytes.length <= 262144);
  const metadata = JSON.parse(value.bytes.toString('utf8').split('\r\n', 5)[3]);
  const ref = drillObject(metadata.name, operator);
  // Rebuild every byte, including both MIME parts. The transport must never
  // accept user content, a public ACL or a Firebase download token.
  const expected = drillUpload(ref.runId, ref.sequence, operator);
  check(isDeepStrictEqual(value, expected));
  return {...ref, body:expected.bytes, contentType:expected.contentType};
}

function publishRequest(url, value, operator) {
  const {runId, sequence, checksum, generation} = value.fields;
  const pin = checkedPin({runId:runId.stringValue, sequence:Number(sequence.integerValue),
    checksum:checksum.stringValue, generation:generation.stringValue});
  check(pin.sequence === 1 ? url === documentUrl + '?currentDocument.exists=false' :
    pin.sequence === 2 && version(url));
  check(pin.checksum === drillEntry(pin.runId, pin.sequence, operator).checksum);
  const body = {name:drill, fields:{
    runId:{stringValue:pin.runId}, sequence:{integerValue:String(pin.sequence)},
    checksum:{stringValue:pin.checksum}, generation:{stringValue:pin.generation},
  }};
  check(isDeepStrictEqual(value, body));
  return {body, runId:pin.runId, sequence:pin.sequence};
}

function route(mode, method, url, body, kind, operator) {
  check(typeof url === 'string' && typeof kind === 'string');
  if ((method === 'GET' || method === 'DELETE') && body === undefined) {
    if (url.startsWith(storage + '/o/')) return objectRequest(mode, method, url, kind, operator);
    if (method === 'DELETE') {
      check(mode === 'cleanup' && kind === 'delete' && version(url));
    } else if (kind === 'read') {
      check(url === documentUrl || url === pilotUrl);
    } else if (kind === 'object-bucket') {
      check(url === storage + '?fields=kind,name,projectNumber,iamConfiguration');
    } else {
      const prefix = rules + '/rulesets/';
      check(kind === 'policy-read' && (policyReads.has(url) ||
        (url.startsWith(prefix) && /^[A-Za-z0-9_-]{1,128}$/.test(url.slice(prefix.length)))));
    }
    return {};
  }
  if (mode === 'enforce' && method === 'PATCH' && kind === 'policy-enforce') {
    const prefix = storage + '?ifMetagenerationMatch=';
    const expected = {iamConfiguration:{publicAccessPrevention:'enforced'}};
    check(url.startsWith(prefix) && validGeneration(url.slice(prefix.length)) &&
      isDeepStrictEqual(body, expected));
    return {body:expected};
  }
  if (mode === 'prepare' && method === 'POST' && kind === 'object-create') return createRequest(url, body, operator);
  if (mode === 'prepare' && method === 'PATCH' && kind === 'write') return publishRequest(url, body, operator);
  throw Error('native-drill-transport-rejected');
}

async function receive({status, response, body}, media, deadline) {
  const limit = media ? 262144 : 2 * 1024 * 1024;
  // The CLI clears its fetch timeout as soon as it receives the headers.
  const timer = setTimeout(() => body.destroy(Error('native-drill-timeout')), deadline - performance.now());
  try {
    const length = response.headers.get('content-length');
    check(performance.now() < deadline && Number.isInteger(status) && status >= 200 && status <= 599 &&
      !(status >= 300 && status < 400) && !response.redirected &&
      (length === null || /^\d+$/.test(length) && Number(length) <= limit));
    const chunks = [];
    let size = 0;
    for await (const chunk of body) {
      check(chunk instanceof Uint8Array && (size += chunk.byteLength) <= limit);
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks, size);
    return {status, body:media && status === 200 ? bytes : registrationCloudResponseBody(bytes.toString('utf8'), status)};
  } finally {
    clearTimeout(timer);
    body.destroy();
  }
}

// Dependencies are explicit so tests cannot fall through to real credentials.
export async function createDrillTransport(mode, {login, Client, tokenInfo}) {
  try {
    check(modes.includes(mode));
    const account = login.getGlobalDefaultAccount(), refresh = account?.tokens?.refresh_token;
    check(typeof refresh === 'string' && refresh && typeof account.user?.email === 'string' && account.user.email);
    login.setActiveAccount({}, account);
    const expectedEmail = account.user.email;
    const {email, bearer} = await bindNativeOperator({
      refresh, async token() {
        const current = login.getGlobalDefaultAccount();
        check(current?.user?.email === expectedEmail && current.tokens?.refresh_token === refresh);
        return (await login.getAccessToken(refresh, [scope,'email','openid'])).access_token;
      },
      async identify(access) {
        const info = await tokenInfo(access);
        check([true,'true'].includes(info.email_verified) && Array.isArray(info.scopes) && info.scopes.includes(scope));
        return info.email;
      },
    });
    check(email === expectedEmail);
    const operator = digest(email);

    async function request(method, url, {body, contentType, media}) {
      const u = new URL(url);
      // Bind the verified bearer explicitly. The CLI's implicit auth can
      // select a cached account or fall back to the refresh token on error.
      const client = new Client({urlPrefix:u.origin, auth:false});
      const headers = {Authorization:'Bearer ' + await bearer()};
      if (body !== undefined) headers['Content-Type'] = contentType ?? 'application/json';
      const deadline = performance.now() + 15000;
      const result = await client.request({method, path:u.pathname, queryParams:u.searchParams, body, headers,
        responseType:'stream', skipLog:{body:true, resBody:true, queryParams:true}, ignoreQuotaProject:true,
        resolveOnHTTPError:true, redirect:'error', timeout:15000, retries:0});
      return receive(result, media, deadline);
    }

    // Same direct owner policy as openRegistrationCloud({apply:false}). This
    // internal read-only POST is never exposed on the drill's public send.
    const owner = createRegistrationCloud({operator:email, async send(method, url, body, kind) {
      check(method === 'POST' && url === iam && kind === 'read' &&
        isDeepStrictEqual(body, {options:{requestedPolicyVersion:3}}));
      const result = await request(method, url, {body});
      const policy = result.body;
      check(!policy.error && !policy.nextPageToken && Array.isArray(policy.bindings) &&
        policy.bindings.every(b => Array.isArray(b?.members) && (!Object.hasOwn(b,'condition') || b.condition)));
      return result;
    }});
    async function verifyOperator() {
      try {
        check(await owner.verifyOperator() === operator);
        return operator;
      } catch { throw Error('native-drill-owner-unproven'); }
    }
    await verifyOperator();
    const sent = new Set();
    let runId;
    async function send(method, url, value, kind) {
      try {
        check(arguments.length === 4);
        const operation = route(mode, method, url, value, kind, operator);
        if (method !== 'GET') {
          const key = kind + (operation.sequence ?? '');
          check(!sent.has(key) && (!runId || !operation.runId || operation.runId === runId));
          sent.add(key);
          runId ??= operation.runId;
          await verifyOperator();
        }
        return await request(method, url, operation);
      } catch { throw Error('native-drill-request-unconfirmed'); }
    }
    return Object.freeze({send, operator, verifyOperator});
  } catch { throw Error('native-drill-session-unavailable'); }
}

export async function openDrillTransport(mode) {
  try {
    check(arguments.length === 1 && modes.includes(mode) && !process.env.FIREBASE_AUTH_EMULATOR_HOST &&
      !process.env.FIRESTORE_EMULATOR_HOST && !process.env.FIREBASE_STORAGE_EMULATOR_HOST &&
      !process.env.STORAGE_EMULATOR_HOST && !process.env.GOOGLE_APPLICATION_CREDENTIALS &&
      !process.env.FIREBASE_SERVICE_ACCOUNT_PATH);
    const cli = createRequire(new URL('./package.json', import.meta.url));
    const sdk = createRequire(new URL('../functions/package.json', import.meta.url));
    const auth = new (sdk('google-auth-library').OAuth2Client)();
    return await createDrillTransport(mode, {login:cli('firebase-tools/lib/auth.js'),
      Client:cli('firebase-tools/lib/apiv2.js').Client, tokenInfo:access => auth.getTokenInfo(access)});
  } catch { throw Error('native-drill-session-unavailable'); }
}
