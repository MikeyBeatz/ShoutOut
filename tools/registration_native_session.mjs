// Credential sources are selected by the command, never by a downloaded record.
// Cloud Shell needs only Node + the operator's own gcloud session.
import {execFileSync} from 'node:child_process';
import {target, digest} from './registration_protection_state.mjs';
import {createNativePins} from './registration_native_pins.mjs';
import {createRecoveryTransport} from './registration_native_transport.mjs';
import {createTriggerReview} from './registration_native_reconciliation.mjs';

const scope = 'https://www.googleapis.com/auth/cloud-platform';
const bucket = 'https://storage.googleapis.com';
const firestore = 'https://firestore.googleapis.com';
const tokenInfo = 'https://oauth2.googleapis.com/tokeninfo';
function check(ok) {
  if (!ok) throw Error('native-private-session-unproven');
}

export async function bodyOf(response, limit) {
  const size = response.headers.get('content-length');
  check(size === null || (/^\d+$/.test(size) && +size <= limit));
  const chunks = [];
  let length = 0;
  if (response.body) {
    for await (const chunk of response.body) {
      check(chunk instanceof Uint8Array && (length += chunk.byteLength) <= limit);
      chunks.push(chunk);
    }
  }
  return Buffer.concat(chunks, length);
}

export async function cloudShellOperator({exec = execFileSync, request = fetch, clock = Date.now} = {}) {
  const cmd = (...args) => exec('gcloud', args, {encoding:'utf8', stdio:['ignore','pipe','ignore'],
    windowsHide:true, timeout:30000, maxBuffer:16384}).trim();
  const account = cmd('auth','list','--filter=status:ACTIVE','--format=value(account)');
  check(/^[^@\s]+@[^@\s]+$/.test(account) && !account.startsWith('-'));
  check(cmd('projects','describe',target.project,'--format=value(projectNumber)','--account='+account) === target.number);
  let current, renewAt = 0;
  async function bearer() {
    // Bind each new short-lived credential to the verified original principal.
    // Always use the explicit account, even if the global selection later changes.
    const now = clock();
    if (current && now < renewAt) return current;
    const token = cmd('auth','print-access-token','--account='+account);
    check(token && !/\s/.test(token));
    const reply = await request(tokenInfo, {method:'POST', redirect:'error', signal:AbortSignal.timeout(15000),
      headers:{authorization:'Bearer '+token, 'content-type':'application/x-www-form-urlencoded;charset=UTF-8'}});
    check(reply.status === 200 && !reply.redirected);
    const info = JSON.parse((await bodyOf(reply, 16384)).toString('utf8'));
    check(info.email === account && [true,'true'].includes(info.email_verified) &&
      typeof info.scope === 'string' && info.scope.split(' ').includes(scope) &&
      Number.isSafeInteger(+info.expires_in) && +info.expires_in > 60);
    renewAt = now + Math.min(300000, (+info.expires_in - 60) * 1000);
    current = token;
    return current;
  }
  await bearer();
  return {email:account, bearer};
}

function journalRequest(bearer, request) {
  return async (method, url, {body, contentType, media}) => {
    const origin = new URL(url).origin;
    check(origin === bucket || origin === firestore);
    const headers = {Authorization:'Bearer '+await bearer()};
    if (body !== undefined) headers['Content-Type'] = contentType ?? 'application/json';
    const response = await request(url, {method, headers, redirect:'error', signal:AbortSignal.timeout(15000),
      ...(body === undefined ? {} : {body:Buffer.isBuffer(body) ? body : JSON.stringify(body)})});
    const {status} = response;
    const date = Date.parse(response.headers.get('date'));
    check(!response.redirected && (status < 300 || status >= 400) &&
      Number.isFinite(date) && Math.abs(Date.now()-date) <= 60000);
    const bytes = await bodyOf(response, media ? 262144 : 2 * 1024 * 1024);
    if (media && status === 200) return {status, body:bytes};
    try {
      return {status, body:bytes.length ? JSON.parse(bytes.toString('utf8')) : {}};
    } catch {
      if (status >= 400) return {status, body:{}};
      throw Error('native-private-response-invalid');
    }
  };
}

// A rehearsal reads the real OFF configuration and records the elapsed time of
// the same checks. Its three mode writes are local only. No HTTP PATCH capability
// is given to the settings client or the simulated dispatch.
function simulatedSettings(send, email) {
  const config = 'https://identitytoolkit.googleapis.com/admin/v2/projects/'+target.project+'/config';
  const base = 'https://firebaseappcheck.googleapis.com/v1/projects/'+target.number+'/services/';
  const resources = new Map([[config,'AUDIT'],[base+'identitytoolkit.googleapis.com','UNENFORCED'],
    [base+'firestore.googleapis.com','UNENFORCED']]);
  const values = new Map();
  return {
    async read(method, url, body, kind) {
      check(kind === 'read');
      const result = await send(method,url,body,kind);
      if (result.status !== 200 || !resources.has(url)) return result;
      const copy = structuredClone(result);
      const data = url === config ? copy.body.recaptchaConfig : copy.body;
      const key = url === config ? 'emailPasswordEnforcementState' : 'enforcementMode';
      check(data && (!Object.hasOwn(data,key) || data[key] === 'OFF'));
      if (values.has(url)) data[key] = values.get(url);
      return copy;
    },
    async prepareWrite(method, url, body, kind) {
      const path = url.split('?')[0];
      const value = path === config ? body.recaptchaConfig.emailPasswordEnforcementState : body.enforcementMode;
      check(method === 'PATCH' && kind === 'write' && resources.has(path) &&
        (value === resources.get(path) || value === 'OFF'));
      return {operator:email, dispatch() {
        values.set(path,value);
        return {status:200,body:{}};
      }};
    },
  };
}

export async function bindRecoverySession({credentials, createCloud, options, recovery, request = fetch}) {
  const {email, bearer, send, prepareWrite} = credentials;
  const {mode, rehearsal, runId} = recovery;
  check(typeof rehearsal === 'boolean' && ['inspect','restore','start','cleanup'].includes(mode) &&
    (mode === 'start') === (options.recoveryOnly === false));
  if (mode === 'start' || mode === 'restore') {
    check(typeof options.confirmIntent === 'function' && typeof options.confirmVersion === 'function');
  }
  const operator = digest(email);
  const api = journalRequest(bearer, request);
  const settings = rehearsal && mode === 'start' ? simulatedSettings(send,email) : null;
  const allowed = !rehearsal && ['start','restore'].includes(mode);
  const session = await createCloud({...options, operator:email, send:settings?.read ?? send,
    prepareWrite:settings?.prepareWrite ?? (allowed ? prepareWrite : async () => { throw Error('native-read-only'); })});
  check(session.operator === operator);
  let review;
  if (recovery.primary !== undefined) {
    check(mode === 'cleanup' && !rehearsal && recovery.shell === false);
    review = createTriggerReview({primary:recovery.primary, cloud:session.cloud, runId, checksum:recovery.checksum});
  }
  const transport = createRecoveryTransport({operator, runId, mode, rehearsal, request:api, review});
  // Never start over a different kind of receipt. A drill must not block
  // emergency inspection, OFF or cleanup of an existing live receipt.
  if (rehearsal || mode === 'start' || (mode === 'inspect' && recovery.preflight === true)) {
    const other = createRecoveryTransport({operator,mode:'inspect',rehearsal:!rehearsal,request:api});
    check(await createNativePins(other).get() === null);
  }
  return Object.freeze({...session, recoverySend:transport, ...(review ? {review} : {})});
}
