// Shared state machine without credentials or network access. Local rehearsals
// and the two single-service DEV windows have incompatible plans and receipts.
import {isDeepStrictEqual as same} from 'node:util';
import {registrationDevEndpointUri} from '../functions/registration_guard_profile.js';
import {nativeSnapshotConfig} from './registration_protection_cloud.mjs';
import {digest, target} from './registration_protection_state.mjs';
import {NativeChangeNotSent, nativeModeResource} from './registration_native_window.mjs';
import {nativeWebConfig} from './registration_native_release.mjs';
import {checkReportWindow} from './registration_native_audit.mjs';

export const kind = 'local-enforcement-rehearsal-v1';
export const devFirestoreKind = 'dev-firestore-window-v1';
export const devAuthKind = 'dev-auth-window-v1';
export const firestoreHosting = 'e2ebc91716f3bfd0';
// Fixed windows from the Chrome and Safari audits. Never combine overlapping
// series. Each DEV window checks its own service in both original reports.
export const firestoreAudits = Object.freeze([
  Object.freeze({start:'2027-01-01T16:00:29.123Z', end:'2027-01-01T16:09:42.047Z'}),
  Object.freeze({start:'2027-01-01T18:41:35.737Z', end:'2027-01-01T18:51:10.212Z'}),
]);
const fields = ['firestore', 'email', 'auth'];
const observe = {firestore:'UNENFORCED', email:'AUDIT', auth:'UNENFORCED'};
const enabled = {firestore:'ENFORCED', email:'ENFORCE', auth:'ENFORCED'};

function check(ok, reason) {
  if (!ok) throw Error('rehearsal-' + reason);
}

function checkSample(field, report, now) {
  checkReportWindow(report, now);
  check(report.project === target.project && report.readOnly === true &&
    report.authorizesLiveChanges === false && report.acceptance === 'manual-review-required' &&
    same(report.overlap, []), 'audit-window');
  function observed(counter) {
    check(counter?.status === 'observed' && counter.other === '0' &&
      typeof counter.expected === 'string' && /^[1-9]\d*$/.test(counter.expected), 'audit-sample');
  }
  if (field === 'email') {
    check(same(report.unclassified, {tokens:'0', verdicts:'0'}), 'audit-unclassified');
    const risk = report.risk;
    check(risk?.status === 'observed' && Number.isSafeInteger(risk.points) && risk.points > 0 &&
      Array.isArray(risk.distributions) && risk.distributions.length > 0 &&
      risk.distributions.every(d => Array.isArray(d.bucketCounts) &&
        d.bucketCounts.every(n => typeof n === 'string' && /^\d+$/.test(n))) &&
      risk.distributions.some(d => d.bucketCounts.some(n => BigInt(n) > 0n)), 'risk-sample');
    for (const flow of ['signUpPassword', 'signInWithPassword', 'getOobCode']) {
      const row = report.auth?.[flow];
      observed(row?.tokens);
      observed(row?.verdicts);
      check(row.tokens.expected === row.verdicts.expected, 'incomplete-verdicts');
    }
  } else {
    // The three Firestore series overlap. Check each separately, never add them.
    const keys = field === 'auth' ? ['auth'] : ['firestoreService','firestoreResource','firestoreVerdict'];
    for (const key of keys) observed(report.appCheck?.[key]);
  }
}

// The model supplies REST-shaped snapshots. Only digests and modes leave this boundary.
function inspect(field, input) {
  const {name} = nativeModeResource(field);
  check(input?.name === name && !('error' in input) && !input.nextPageToken &&
    !input.unreachable?.length && !input.executionErrors?.length, 'resource');
  const email = field === 'email';
  const data = structuredClone(email ? nativeSnapshotConfig(input).snapshotConfig : input);
  const config = email ? data.recaptchaConfig : data;
  const key = email ? 'emailPasswordEnforcementState' : 'enforcementMode';
  if (email) {
    check(data.blockingFunctions?.triggers?.beforeCreate?.functionUri === registrationDevEndpointUri &&
      data.subtype === 'IDENTITY_PLATFORM' && data.signIn?.email?.enabled === true &&
      data.emailPrivacyConfig?.enableImprovedEmailPrivacy === true &&
      !data.client?.permissions?.disabledUserSignup && !data.client?.permissions?.disabledUserDeletion &&
      data.signIn.email.passwordRequired === true && Array.isArray(config?.recaptchaKeys) &&
      config.recaptchaKeys.some(k => k.type === 'WEB' && typeof k.key === 'string' &&
        k.key.startsWith('projects/' + target.number + '/keys/') && k.key.split('/')[3]), 'email-config');
    if (data.passwordPolicyConfig) delete data.passwordPolicyConfig.lastUpdateTime;
  } else {
    check(typeof data.etag === 'string' && data.etag.trim() && data.etag === data.etag.trim(), 'etag');
    delete data.etag;
    delete data.updateTime;
  }
  const mode = Object.hasOwn(config, key) ? config[key] : 'OFF';
  check(['OFF', observe[field], enabled[field]].includes(mode), 'mode');
  delete config[key];
  return {mode, settings:digest(data), revision:email ? null : digest(input.etag)};
}

function snapshot(resources) {
  return Object.fromEntries(fields.map(field => [field, inspect(field, resources[field])]));
}

// The CLI, not the receipt, selects a fixed service. Neither window releases
// or switches a web build. Auth requires the newer verified web release.
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const firestoreWindow = {
  kind:devFirestoreKind, field:'firestore',
  keys:['firestoreService','firestoreResource','firestoreVerdict'],
  counts:[['116','113','110'],['206','206','203']],
  web:({hosting}) => hosting === firestoreHosting,
};
const authWindow = {
  kind:devAuthKind, field:'auth', keys:['auth'], counts:[['8'],['7']],
  web:({hosting, release}) => typeof hosting === 'string' && /^[a-f0-9]{16}$/.test(hosting) &&
    hosting !== firestoreHosting && hash(release),
};
function servicePreview(window, {resources, reports, hosting, operator, issued, release}) {
  const {field} = window;
  check(window.web({hosting, release}) && hash(operator) &&
    Number.isSafeInteger(issued) && issued > 0 && Array.isArray(reports) &&
    reports.length === firestoreAudits.length, field + '-preview');
  const baseline = snapshot(resources);
  check(fields.every(key => baseline[key].mode === 'OFF'), field + '-baseline');
  const samples = firestoreAudits.map(({start, end}, i) => {
    const report = reports[i];
    check(report?.start === start && report.end === end, 'audit-window');
    checkSample(field, report, issued);
    const counts = window.keys.map(key => report.appCheck[key].expected);
    check(same(counts, window.counts[i]), 'audit-counts');
    return digest({start, end, counts});
  });
  return {kind:window.kind, field, project:target.project, authorizesLiveChanges:false,
    operator, issued, hosting, ...(window === authWindow ? {release} : {}), samples, baseline};
}

export const firestorePreview = evidence => servicePreview(firestoreWindow, evidence);
export const authPreview = evidence => servicePreview(authWindow, evidence);

export function previewEnforcement({field, resources, report, candidate, rollback, reviewedRules}) {
  check(fields.includes(field), 'field');
  check(same(candidate, nativeWebConfig(true)) && same(rollback, nativeWebConfig(false)) &&
    candidate.firebase.appId === target.app, 'web-pair');
  checkSample(field, report);
  const baseline = snapshot(resources);
  check(baseline[field].mode !== enabled[field], 'already-enabled');
  if (field === 'email') {
    // Never select, add or modify a risk threshold as a side effect of changing mode.
    const rules = resources.email.recaptchaConfig.managedRules;
    const rule = rules?.[0];
    check(Array.isArray(rules) && rules.length === 1 && rule?.action === 'BLOCK' &&
      Number.isFinite(rule.endScore) && rule.endScore >= 0 && rule.endScore <= 1 &&
      same(rule, {action:'BLOCK', endScore:rule.endScore}) && same(reviewedRules, rules), 'reviewed-rule');
  }
  return {kind, project:target.project, authorizesLiveChanges:false, field, baseline,
    candidate:digest(candidate), rollback:digest(rollback), sample:digest(report)};
}

function change(field, mode, current) {
  const {name, mask} = nativeModeResource(field);
  const body = field === 'email' ? {recaptchaConfig:{emailPasswordEnforcementState:mode}}
    : {name, etag:current.etag, enforcementMode:mode};
  return {name, updateMask:mask, body};
}

function context({plan, planDigest, runId, exclusive, journal, model, sessionKind = kind}) {
  const {field, baseline} = plan;
  const window = sessionKind === devAuthKind ? authWindow : sessionKind === devFirestoreKind ? firestoreWindow : null;
  check(sessionKind === kind || (window && field === window.field && window.web(plan) &&
    fields.every(key => baseline[key]?.mode === 'OFF')), 'kind');
  check(exclusive === true && typeof runId === 'string' && /^[a-f0-9]{32}$/.test(runId) &&
    model?.kind === sessionKind && plan.kind === sessionKind && plan.project === target.project &&
    plan.authorizesLiveChanges === false && fields.includes(field) &&
    ['OFF', observe[field]].includes(baseline[field].mode) && digest(plan) === planDigest, 'binding');
  const identity = {kind:sessionKind, runId, planDigest, field};
  const appCheck = field !== 'email';
  function verify(phase, revision) {
    const versioned = appCheck && ['active','restoring','restored','closed'].includes(phase);
    check(versioned ? hash(revision) : revision === null, 'revision');
    const value = {...identity, phase, revision};
    check(same(journal.load(), {...value, checksum:digest(value)}), 'receipt');
  }
  async function record(phase, revision = null) {
    const value = {...identity, phase, revision};
    await journal.save({...value, checksum:digest(value)});
    verify(phase, revision);
  }
  return {field, appCheck, window, baseline, record, verify};
}

function checkState(actual, baseline, field, mode) {
  for (const key of fields) {
    const expected = key === field ? {...baseline[key], mode, revision:actual[key].revision} : baseline[key];
    check(same(actual[key], expected), 'drift');
  }
}

function appCheckAck(field, response, before, mode) {
  const ack = inspect(field, response);
  check(ack.mode === mode && ack.settings === before.settings && ack.revision !== before.revision, 'revision');
  return ack.revision;
}

// Recovery cannot activate anything. Never retry a write with an unknown outcome.
// A lost activation ACK and a still-unchanged read might mean a pending request.
async function restore(ctx) {
  const {field, appCheck, window, baseline, record, verify} = context(ctx);
  const {phase, revision} = ctx.journal.load() ?? {};
  const restored = appCheck && phase === 'restored';
  check(restored || ['prepared','starting','active','restoring','closed'].includes(phase), 'phase');
  verify(phase, revision);
  // Only the affected App Check service is needed to roll back. Closing
  // the receipt still requires verification of all three services.
  async function readTarget() {
    if (field === 'auth' && ctx.model.readAuth) return {auth:await ctx.model.readAuth()};
    if (field === 'firestore' && ctx.model.readFirestore) return {firestore:await ctx.model.readFirestore()};
    return ctx.model.read();
  }
  const current = ['active','starting','restoring'].includes(phase) ? await readTarget() : await ctx.model.read();
  const actual = inspect(field, current[field]);
  const original = baseline[field].mode;
  async function confirmRestored(resources, state, expectedRevision) {
    const observed = snapshot(resources);
    checkState(observed, baseline, field, original);
    check(observed[field].revision === expectedRevision, 'revision');
    verify(state, expectedRevision);
    if (state !== 'closed') await record('closed', expectedRevision);
  }
  if (phase === 'prepared') {
    check(same(snapshot(current), baseline), 'preview-changed');
    verify(phase, null);
    return record('closed', actual.revision);
  }
  if (phase === 'closed' || restored) return confirmRestored(current, phase, revision);
  check(actual.settings === baseline[field].settings, 'settings-changed');
  if (actual.mode === enabled[field]) {
    check(phase !== 'restoring', 'restore-pending');
    // An observed mode alone cannot identify the writer of an App Check change.
    check(!appCheck || phase !== 'starting', 'activation-unresolved');
    check(phase === 'starting' || actual.revision === revision, 'revision');
    verify(phase, revision);
    // For conditional PATCH keep the active revision recoverable through
    // the last read. The unversioned email setting needs a read after intent.
    if (!appCheck) await record('restoring', actual.revision);
    const latest = (await readTarget())[field];
    check(same(actual, inspect(field, latest)), 'restore-drift');
    if (appCheck) {
      verify(phase, revision);
      await record('restoring', actual.revision);
    }
    verify('restoring', actual.revision);
    let response;
    try {
      response = await ctx.model.patch(change(field, original, latest));
    } catch (error) {
      if (window && error instanceof NativeChangeNotSent) {
        verify('restoring', actual.revision);
        await record('active', actual.revision);
        throw error;
      }
      // Only a subsequent observation can establish that the write took effect.
    }
    if (appCheck && response !== undefined) {
      const restoredRevision = appCheckAck(field, response, actual, original);
      verify('restoring', actual.revision);
      await record('restored', restoredRevision);
      return confirmRestored(await ctx.model.read(), 'restored', restoredRevision);
    }
  } else {
    check(actual.mode === original && phase === 'restoring', 'activation-unresolved');
  }
  const final = snapshot(await ctx.model.read());
  checkState(final, baseline, field, original);
  const activeRevision = phase === 'restoring' ? revision : actual.revision;
  if (appCheck) {
    check(final[field].revision !== activeRevision, 'revision');
    if (phase === 'restoring') check(final[field].revision === actual.revision, 'revision');
  }
  verify('restoring', activeRevision);
  await record('closed', final[field].revision);
}

// The file lock covers other processes. Also exclude overlapping calls made
// through the same open handle, including recovery during an active check.
const busy = new WeakSet();
async function run(ctx, operation) {
  check(!busy.has(ctx.journal), 'busy');
  busy.add(ctx.journal);
  try { return await operation(ctx); }
  finally { busy.delete(ctx.journal); }
}

export const restoreEnforcement = ctx => run(ctx, restore);
export const rehearseEnforcement = ctx => run(ctx, exercise);

async function verifyWhileActive({signal, verifyOperations}, field) {
  signal?.throwIfAborted();
  if (!signal) return verifyOperations(field);
  let stop;
  const interrupted = new Promise((_, reject) => {
    stop = () => reject(signal.reason);
    signal.addEventListener('abort', stop, {once:true});
  });
  try {
    return await Promise.race([interrupted, Promise.resolve().then(() => verifyOperations(field, signal))]);
  } finally {
    signal.removeEventListener('abort', stop);
  }
}

async function exercise(ctx) {
  const {field, appCheck, window, baseline, record, verify} = context(ctx);
  const {model, plan, signal} = ctx;
  check(ctx.journal.load() === null, 'restore-only');
  signal?.throwIfAborted();
  const current = await model.read();
  const evidence = {...ctx.evidence, field, resources:current};
  check(same(plan, window ? servicePreview(window, evidence) : previewEnforcement(evidence)), 'preview-changed');
  signal?.throwIfAborted();
  await record('prepared');
  verify('prepared', null);
  if (signal?.aborted) {
    await restore(ctx);
    signal.throwIfAborted();
  }
  await record('starting');
  let latest;
  try {
    latest = await model.read();
    check(same(baseline, snapshot(latest)), 'preview-changed');
    signal?.throwIfAborted();
  } catch (error) {
    verify('starting', null);
    await record('prepared');
    throw error;
  }
  verify('starting', null);
  try {
    let response;
    try {
      response = await model.patch(change(field, enabled[field], latest[field]));
    } catch (error) {
      if (window && error instanceof NativeChangeNotSent) {
        verify('starting', null);
        await record('prepared');
      }
      throw error;
    }
    if (appCheck) {
      // Persist the acknowledged etag before any readback. A different writer
      // can reapply the same mode before the next request or during a crash.
      const revision = appCheckAck(field, response, baseline[field], enabled[field]);
      verify('starting', null);
      await record('active', revision);
    }
    const active = snapshot(await model.read());
    checkState(active, baseline, field, enabled[field]);
    if (appCheck) verify('active', active[field].revision);
    else {
      verify('starting', null);
      await record('active', active[field].revision);
    }
    check(await verifyWhileActive(ctx, field) === true, 'operations');
    signal?.throwIfAborted();
  } finally {
    await restore(ctx);
  }
  return {kind:plan.kind, field, restored:true, authorizesLiveChanges:false};
}
