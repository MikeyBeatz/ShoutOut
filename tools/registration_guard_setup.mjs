// Exact DEV resource setup. Secret bytes never enter plans, journals or errors.
import {randomBytes, createHash} from 'node:crypto';
import {registrationDevTarget as target} from '../functions/registration_guard_profile.js';
import {registrationGuardSecretName as secret} from '../functions/registration_guard_configuration.js';
import {registrationTransitionDigest as digest, RegistrationGuardNotSent} from './registration_guard_transition.mjs';

export const guardRuntimeId = 'shoutout-registration-guard';
export const guardRuntimeAccount = `${guardRuntimeId}@${target.projectId}.iam.gserviceaccount.com`;
export const guardRoleId = 'shoutoutRegistrationGuardRuntime';
export const guardRole = `projects/${target.projectId}/roles/${guardRoleId}`;
export const guardPermissions = Object.freeze(['datastore.databases.get', 'datastore.entities.create', 'datastore.entities.get', 'datastore.entities.update']);
export const guardSetupUrls = Object.freeze({role: `https://iam.googleapis.com/v1/${guardRole}`,
  roles: `https://iam.googleapis.com/v1/projects/${target.projectId}/roles`,
  accounts: `https://iam.googleapis.com/v1/projects/${target.projectId}/serviceAccounts`,
  account: `https://iam.googleapis.com/v1/projects/${target.projectId}/serviceAccounts/${encodeURIComponent(guardRuntimeAccount)}`,
  secret: `https://secretmanager.googleapis.com/v1/projects/${target.projectId}/secrets/${secret}`,
  secrets: `https://secretmanager.googleapis.com/v1/projects/${target.projectId}/secrets?secretId=${secret}`,
  projectPolicy: `https://cloudresourcemanager.googleapis.com/v3/projects/${target.number}`});
const urls = guardSetupUrls, fail = reason => {throw Error('registration-setup-' + reason);};
const equal = (a, b) => digest(a) === digest(b);
const exact = (row, keys) => row && equal(Object.keys(row).sort(), [...keys].sort());
const actions = ['role', 'account', 'secret', 'version', 'data-access', 'secret-access', 'actor-access'];
const policyBody = policy => {const result = structuredClone(policy);delete result.etag;
  result.bindings = (result.bindings ?? []).map(row => ({...row, members: [...row.members ?? []].sort()})).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  // getIamPolicy returns v1 for unconditional policies even when v3 was
  // requested/written. Compare their permissions, not this presentation field.
  result.version = result.bindings.some(row => row.condition) ? 3 : 1;return result;};
const marker = plan => `ShoutOut registration guard ${plan.digest}`;
const runtimeMember = `serviceAccount:${guardRuntimeAccount}`;
export const guardDatabaseCondition = Object.freeze({title: 'shoutout-registration-default-db',
  expression: `resource.name=="projects/${target.projectId}/databases/(default)"`});
export function makeRegistrationGuardSetupPlan({release, baselineDigest, nonce = randomBytes(16).toString('hex'), now = Date.now()}) {
  const body = {version: 1, kind: 'registration-guard-dev-setup', projectId: target.projectId, number: target.number,
    approval: 'registration-guard-dev-2026-12-18', release, baselineDigest, nonce, createdAt: now};
  return validateRegistrationGuardSetupPlan({...body, digest: digest(body)});
}
export function validateRegistrationGuardSetupPlan(plan) {
  if (!exact(plan, ['version', 'kind', 'projectId', 'number', 'approval', 'release', 'baselineDigest', 'nonce', 'createdAt', 'digest']) ||
      plan.version !== 1 || plan.kind !== 'registration-guard-dev-setup' || plan.projectId !== target.projectId || plan.number !== target.number ||
      plan.approval !== 'registration-guard-dev-2026-12-18' || !/^[a-f0-9]{64}$/.test(plan.baselineDigest ?? '') || !/^[a-f0-9]{32}$/.test(plan.nonce ?? '') || !Number.isSafeInteger(plan.createdAt) || plan.createdAt < 0 ||
      !exact(plan.release, ['sourceCommit', 'artifactDigest', 'operatorDigest', 'ciRun']) || !/^[a-f0-9]{40}$/.test(plan.release.sourceCommit ?? '') ||
      !['artifactDigest', 'operatorDigest'].every(key => /^[a-f0-9]{64}$/.test(plan.release[key] ?? '')) || !/^[1-9][0-9]*$/.test(String(plan.release.ciRun))) fail('plan');
  const {digest: expected, ...body} = plan;if (digest(body) !== expected) fail('plan-digest');return plan;
}
// Used by the transport as an additional exact target/method boundary. The
// setup core separately checks fresh ownership and the complete IAM delta.
export function registrationGuardSetupRoute(method, url, body) {
  const reads = [urls.role, urls.account, urls.secret, urls.secret + '/versions/1', urls.secret + '/versions/1:access',
    urls.secret + ':getIamPolicy?options.requestedPolicyVersion=3'];
  if (method === 'GET' && body === undefined && reads.includes(url)) return 'read';
  if (method !== 'POST') return null;
  if (url === urls.account + ':getIamPolicy?options.requestedPolicyVersion=3' && body === undefined) return 'read';
  if (url === urls.projectPolicy + ':getIamPolicy' && equal(body, {options: {requestedPolicyVersion: 3}}) ||
      url === urls.account + ':testIamPermissions' && equal(body, {permissions: ['iam.serviceAccounts.actAs']})) return 'read';
  if (url === urls.roles && body?.roleId === guardRoleId && equal(body.role?.includedPermissions, guardPermissions) ||
      url === urls.accounts && body?.accountId === guardRuntimeId || url === urls.secrets && body?.replication?.userManaged?.replicas?.[0]?.location === target.region ||
      url === urls.secret + ':addVersion' && exact(body, ['payload']) && exact(body.payload, ['data']) ||
      [urls.projectPolicy + ':setIamPolicy', urls.secret + ':setIamPolicy', urls.account + ':setIamPolicy'].includes(url) && exact(body, ['policy']) && body.policy?.version === 3 && Array.isArray(body.policy.bindings)) return 'write';
  return null;
}
function stateJournal(value, plan) {
  if (!value) return {version: 1, planDigest: plan.digest, pending: null, receipts: []};
  if (!exact(value, ['version', 'planDigest', 'pending', 'receipts']) || value.version !== 1 || value.planDigest !== plan.digest ||
      !Array.isArray(value.receipts) || value.receipts.length > 16 || value.receipts.some(row => !actions.includes(row.action)) ||
      value.pending !== null && (!actions.includes(value.pending?.action) || !Number.isSafeInteger(value.pending.startedAt))) fail('journal');
  return value;
}
export async function completeRegistrationGuardSetup({plan: input, store, port}) {
  const plan = validateRegistrationGuardSetupPlan(input), state = stateJournal(await store.load(), plan);
  // Resolve a lost acknowledgement at its actual step before visiting earlier
  // completed resources. Never restart the sequence by resending that step.
  if (state.pending) await port.step({plan, store, action: state.pending.action});
  for (const action of actions) await port.step({plan, store, action});
}
export function createRegistrationGuardSetup({send, apply = false, authorize, operatorMember, clock = Date.now, entropy = randomBytes}) {
  if (typeof send !== 'function' || typeof apply !== 'boolean' || !/^user:[^\s@]+@[^\s@]+$/.test(operatorMember ?? '')) fail('capability');
  const read = async url => {const result = await send('GET', url);if (result.status === 404) return null;if (result.status !== 200 || result.body?.nextPageToken) fail('metadata-http-' + result.status);return result.body;};
  async function owned(action, plan) {
    const url = action === 'role' ? urls.role : action === 'account' ? urls.account : urls.secret;
    const row = await read(url);if (!row) return null;
    if (action === 'role' && (row.name !== guardRole || row.description !== marker(plan) || row.stage !== 'GA' || row.deleted || !equal([...row.includedPermissions ?? []].sort(), guardPermissions)) ||
        action === 'account' && (row.email !== guardRuntimeAccount || row.projectId !== target.projectId || row.description !== marker(plan) || row.disabled || !/^[0-9]{16,24}$/.test(row.uniqueId ?? '')) ||
        action === 'secret' && (![target.projectId, target.number].some(id => row.name === `projects/${id}/secrets/${secret}`) ||
          row.annotations?.['shoutout-plan-digest'] !== plan.digest || !equal(row.replication, {userManaged: {replicas: [{location: target.region}]}}) || row.expireTime || row.ttl || row.rotation || row.topics?.length)) fail('foreign-' + action);
    return row;
  }
  const getPolicy = async url => {
    const response = url === urls.projectPolicy ? await send('POST', url + ':getIamPolicy', {options: {requestedPolicyVersion: 3}})
      : await send(url === urls.account ? 'POST' : 'GET', url + ':getIamPolicy?options.requestedPolicyVersion=3');
    if (response.status !== 200 || !response.body?.etag || !Array.isArray(response.body.bindings ?? [])) fail('iam-inventory');
    if (![undefined, 0, 1, 3].includes(response.body.version) || response.body.bindings?.some(row => row.condition) && response.body.version !== 3) fail('iam-version');
    return {...response.body, bindings: response.body.bindings ?? []};
  };
  async function version(plan, fingerprint, verifyValue) {
    if (!await owned('secret', plan)) fail('secret-missing');
    const row = await read(urls.secret + '/versions/1');if (!row) return null;
    if (![target.projectId, target.number].some(id => row.name === `projects/${id}/secrets/${secret}/versions/1`) || row.state !== 'ENABLED') fail('version-metadata');
    if (verifyValue) {
      // Only a lost addVersion acknowledgement permits this read, and only
      // after the exact newly owned parent and durable fingerprint match.
      const result = await read(urls.secret + '/versions/1:access');let bytes;
      try {const encoded = Buffer.from(result?.payload?.data ?? '', 'base64').toString('utf8');bytes = Buffer.from(encoded, 'base64');
        if (bytes.length !== 32 || bytes.toString('base64') !== encoded || createHash('sha256').update(bytes).digest('hex') !== fingerprint) fail('version-fingerprint');
      } finally {bytes?.fill(0);}
    }
    return {name: row.name, secretVersion: '1', keyFingerprint: fingerprint};
  }
  async function prepare(action, plan) {
    if (['role', 'account', 'secret'].includes(action)) {
      const current = await owned(action, plan);
      if (current) return {ready: action === 'account' ? {name: current.name, runtimeAccount: current.email, runtimeUniqueId: current.uniqueId} : {name: current.name}};
      const body = action === 'role' ? {roleId: guardRoleId, role: {title: 'ShoutOut registration guard runtime', description: marker(plan), stage: 'GA', includedPermissions: guardPermissions}} :
        action === 'account' ? {accountId: guardRuntimeId, serviceAccount: {displayName: 'ShoutOut DEV registration guard', description: marker(plan)}} :
        {replication: {userManaged: {replicas: [{location: target.region}]}}, annotations: {'shoutout-plan-digest': plan.digest}};
      return {url: action === 'role' ? urls.roles : action === 'account' ? urls.accounts : urls.secrets, body};
    }
    if (action === 'version') {
      if (!await owned('secret', plan) || await read(urls.secret + '/versions/1')) fail('version-not-fresh');
      if (!apply || typeof authorize !== 'function') throw new RegistrationGuardNotSent('setup-disabled');
      const bytes = entropy(32);if (!(bytes instanceof Uint8Array) || bytes.length !== 32) fail('entropy');
      const keyFingerprint = createHash('sha256').update(bytes).digest('hex'), encoded = Buffer.from(bytes).toString('base64');bytes.fill(0);
      return {url: urls.secret + ':addVersion', body: {payload: {data: Buffer.from(encoded).toString('base64')}}, keyFingerprint};
    }
    if (!await owned('account', plan) || !await owned('role', plan) || !await owned('secret', plan)) fail('resources-incomplete');
    if (action === 'actor-access') {
      const tested = await send('POST', urls.account + ':testIamPermissions', {permissions: ['iam.serviceAccounts.actAs']});
      if (tested.status !== 200) fail('actor-permission-read');
      if (tested.body.permissions?.includes('iam.serviceAccounts.actAs')) return {ready: {inheritedActAs: true}};
    }
    const url = action === 'data-access' ? urls.projectPolicy : action === 'secret-access' ? urls.secret : urls.account;
    const before = await getPolicy(url), binding = action === 'data-access' ? {role: guardRole, members: [runtimeMember], condition: guardDatabaseCondition} :
      action === 'secret-access' ? {role: 'roles/secretmanager.secretAccessor', members: [runtimeMember]} : {role: 'roles/iam.serviceAccountUser', members: [operatorMember]};
    const matching = before.bindings.filter(row => row.members?.includes(action === 'actor-access' ? operatorMember : runtimeMember));
    if (matching.some(row => !equal(row, binding))) fail('iam-unexpected-grant');
    if (matching.length === 1) return {ready: {policyDigest: digest(policyBody(before))}};
    const policy = {...before, version: 3, bindings: [...before.bindings, binding]};
    return {url: url + ':setIamPolicy', body: {policy}, expectedDigest: digest(policyBody(policy)), beforeDigest: digest(policyBody(before))};
  }
  async function observe(action, plan, pending, lost) {
    if (['role', 'account', 'secret'].includes(action)) {
      const row = await owned(action, plan);if (!row) fail('mutation-unconfirmed');
      return action === 'account' ? {name: row.name, runtimeAccount: row.email, runtimeUniqueId: row.uniqueId} : {name: row.name};
    }
    if (action === 'version') {const result = await version(plan, pending.keyFingerprint, lost);if (!result) fail('mutation-unconfirmed');return result;}
    const url = action === 'data-access' ? urls.projectPolicy : action === 'secret-access' ? urls.secret : urls.account;
    if (!await owned('account', plan) || !await owned('role', plan) || !await owned('secret', plan)) fail('resources-incomplete');
    const policy = await getPolicy(url);if (digest(policyBody(policy)) !== pending.expectedDigest) fail('iam-unconfirmed');
    return {policyDigest: pending.expectedDigest};
  }
  return {async step({plan: input, store, action}) {
    const plan = validateRegistrationGuardSetupPlan(input);if (!actions.includes(action)) fail('action');
    let state = stateJournal(await store.load(), plan);
    const now = clock();if (!Number.isSafeInteger(now) || now < plan.createdAt) fail('clock');
    if (state.pending) {
      if (state.pending.action !== action) fail('pending-other-action');
      if (action === 'version') {if (!apply || typeof authorize !== 'function') throw new RegistrationGuardNotSent('key-recovery-disabled');await authorize(action, plan);}
      const proof = await observe(action, plan, state.pending, true);
      await store.save({...state, pending: null, receipts: [...state.receipts, {action, at: now, proof, reconciled: true}]});return proof;
    }
    const completed = state.receipts.find(row => row.action === action);
    if (completed) {
      if (action === 'version') {const current = await version(plan, completed.proof.keyFingerprint, false);if (!current) fail('receipt-drift');return current;}
      const current = await prepare(action, plan);if (!current.ready) fail('receipt-drift');return current.ready;
    }
    let request;try {request = await prepare(action, plan);
      if (request.ready) {await store.save({...state, receipts: [...state.receipts, {action, at: now, proof: request.ready, observed: true}]});return request.ready;}
      if (!apply || typeof authorize !== 'function') throw Error('disabled');await authorize(action, plan);
    } catch (error) {if (error.message.startsWith('registration-setup-')) throw error;throw new RegistrationGuardNotSent('setup-preflight');}
    const pending = {action, startedAt: now, ...(request.keyFingerprint ? {keyFingerprint: request.keyFingerprint} : {}),
      ...(request.expectedDigest ? {expectedDigest: request.expectedDigest, beforeDigest: request.beforeDigest} : {})};
    await store.save({...state, pending});state = stateJournal(await store.load(), plan);if (!equal(state.pending, pending)) fail('checkpoint-drift');
    // No retry once the request leaves the process. Reopening only observes.
    try {const result = await send('POST', request.url, request.body);if (result.status < 200 || result.status >= 300) fail('mutation-unconfirmed');}
    finally {if (request.body?.payload) request.body.payload.data = '';}
    const proof = await observe(action, plan, pending, false);
    const after = stateJournal(await store.load(), plan);if (!equal(after.pending, pending)) fail('checkpoint-drift');
    await store.save({...after, pending: null, receipts: [...after.receipts, {action, at: clock(), proof}]});return proof;
  }};
}
