// Local rehearsal only. No CLI, credentials, timers in the cloud or live transport.
// The read-only preview is never a capability to start a window.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {digest, target} from './registration_protection_state.mjs';
import {verifyReleaseGate} from './registration_protection_cloud.mjs';
import {auditStopReason, collectAuditMetrics} from './registration_protection_audit.mjs';
import {nativeAuditPlan, verifyNativeInventory} from './registration_native_audit.mjs';
import {archiveWebConfig, businessIdentityWebConfig, loadConfig, nicknameBuildConfig,
  registrationProtectionWebConfig} from './web_environment.mjs';

const off = {email: 'OFF', auth: 'OFF', firestore: 'OFF'};
const observe = {email: 'AUDIT', auth: 'UNENFORCED', firestore: 'UNENFORCED'};
const fields = Object.keys(off);
const duration = 1800000;
const interval = 60000;
const kind = 'local-native-window-v1';

export function verifyNativeRelease(input) {
  const gate = verifyReleaseGate(input);
  const manifest = JSON.parse(readFileSync(input.manifestPath, 'utf8'));
  const config = nicknameBuildConfig(registrationProtectionWebConfig(
    businessIdentityWebConfig(archiveWebConfig(loadConfig('dev')), 'active'),
    'compatible', {preload: true}), ['--nickname=active']);
  const deployedConfig = JSON.parse(readFileSync(join(input.directory, 'app-config.json'), 'utf8'));
  if (digest(manifest) !== gate.artifactDigest || digest(config) !== digest(manifest.config) ||
      digest(deployedConfig) !== digest(config) || !manifest.files['main.dart.js'] ||
      !manifest.files['index.html'] || !manifest.files['app-config.json'] ||
      Object.keys(manifest.files).some(p => /^__dev[\\/]/.test(p))) {
    throw Error('native-preload-artifact-required');
  }
  return {...gate, configDigest: digest(config)};
}

// Fixed resource names and field masks. Never PUT an old config over new settings.
export function nativeModeAdapter(send) {
  function resource(field) {
    if (!fields.includes(field)) throw Error('invalid-native-field');
    if (field === 'email') return {
      name: `projects/${target.number}/config`,
      url: `https://identitytoolkit.googleapis.com/admin/v2/projects/${target.project}/config`,
      mask: 'recaptchaConfig.emailPasswordEnforcementState',
    };
    const service = field === 'auth' ? 'identitytoolkit' : 'firestore';
    const name = `projects/${target.number}/services/${service}.googleapis.com`;
    return {name, url: 'https://firebaseappcheck.googleapis.com/v1/' + name, mask: 'enforcementMode'};
  }
  async function read(field) {
    const {name, url} = resource(field);
    const {status, body} = await send('GET', url);
    if (status !== 200 || body?.name !== name || body.error || body.nextPageToken ||
        (field === 'email' && (body.subtype !== 'IDENTITY_PLATFORM' ||
         !Array.isArray(body.recaptchaConfig?.recaptchaKeys)))) throw Error('native-resource-unproven');
    const container = field === 'email' ? body.recaptchaConfig : body;
    const key = field === 'email' ? 'emailPasswordEnforcementState' : 'enforcementMode';
    // The API omits default enum values. Explicit null/unknown values are not defaults.
    const value = Object.hasOwn(container, key) ? container[key] : 'OFF';
    if (value !== off[field] && value !== observe[field]) throw Error('foreign-native-mode');
    return value;
  }
  return {read, async change(field, value) {
    const {name, url, mask} = resource(field);
    if (value !== off[field] && value !== observe[field]) throw Error('foreign-native-mode');
    const body = field === 'email' ? {recaptchaConfig: {emailPasswordEnforcementState: value}}
      : {name, enforcementMode: value};
    const response = await send('PATCH', url + '?updateMask=' + mask, body, 'write');
    if (response.status !== 200 || response.body?.error) throw Error('native-write-unconfirmed');
  }};
}

// Exclude observation times, owned modes and service-generated update metadata.
// Keep only a digest, never the raw config, account identities or tokens.
async function inventory(ctx, expected) {
  const start = ctx.clock();
  const view = await ctx.cloud.nativeInventory();
  verifyNativeInventory(view, expected, start, ctx.clock());
  const {checkedAt, appCheckMode, auth, ...state} = view.state;
  const {emailMode, legacyHashes, ...protectedAuth} = auth;
  const {providers, tenantState, tenantCount} = view.inventory;
  return digest({state, protectedAuth, providers, tenantState, tenantCount});
}

async function binding(ctx) {
  const {sourceCommit, ciRun, artifactDigest, configDigest} = await ctx.release();
  const operator = await ctx.cloud.verifyOperator();
  if (!/^[a-f0-9]{40}$/.test(sourceCommit) || !/^[1-9]\d*$/.test(ciRun) ||
      [operator, artifactDigest, configDigest].some(v => !/^[a-f0-9]{64}$/.test(v))) {
    throw Error('native-release-required');
  }
  return digest({target, sourceCommit, ciRun, artifactDigest, configDigest, operator});
}

async function save(ctx, record) {
  await ctx.store.save({record, checksum: digest(record)});
}
function load(ctx) {
  const {record: r, checksum} = ctx.store.load() ?? {};
  if (!r || digest(r) !== checksum || r.kind !== kind || r.project !== target.project ||
      !Number.isSafeInteger(r.start) || r.start < 0 || r.end !== r.start + duration ||
      r.runId !== ctx.runId || !/^[a-f0-9]{32}$/.test(r.runId) || !Array.isArray(r.attempted) ||
      !Array.isArray(r.restored) || r.attempted.length > fields.length ||
      r.attempted.some((v, i) => v !== fields[i]) ||
      r.restored.some(v => !r.attempted.includes(v))) throw Error('invalid-native-journal');
  return r;
}

// Only the process starting a fresh window can activate. Recovery can only go OFF.
// The caller holds one exclusive journal lock throughout each run or recovery.
export async function recoverNativeWindow(ctx) {
  const r = load(ctx);
  if (r.closed) return {closed: true, reason: r.reason, alreadyClosed: true,
    protectedStateMatched: r.protectedStateMatched, acceptance: 'manual-review-required'};
  r.reason ??= 'interrupted';
  await save(ctx, r);
  for (const field of [...r.attempted].reverse()) {
    if (r.restored.includes(field)) continue;
    try {
      if (await binding(ctx) !== r.binding) throw Error('native-binding-changed');
      const current = await ctx.modes.read(field);
      if (current === observe[field]) {
        r.pending = {field, value: 'OFF'};
        await save(ctx, r);
        try { await ctx.modes.change(field, 'OFF'); } catch { /* reconcile by GET below */ }
      }
      if (await ctx.modes.read(field) !== 'OFF') continue;
      r.restored.push(field);
      r.pending = null;
      await save(ctx, r);
    } catch {
      // Failure on one resource must not skip the other independent restores.
      // The final check below must still account for every resource.
    }
  }
  const confirmed = await Promise.allSettled(fields.map(k => ctx.modes.read(k)));
  const unresolved = fields.filter((k, i) => confirmed[i].value !== 'OFF' ||
    (r.attempted.includes(k) && !r.restored.includes(k)));
  if (unresolved.length || await binding(ctx) !== r.binding) throw Error('native-restore-required');
  const protectedStateMatched = await inventory(ctx, off) === r.baseline;
  r.closed = true;
  r.protectedStateMatched = protectedStateMatched;
  r.closedAt = ctx.clock();
  await save(ctx, r);
  return {closed: true, reason: r.reason, protectedStateMatched, acceptance: 'manual-review-required'};
}

export async function rehearseNativeWindow(ctx) {
  if (ctx.store.load() !== null || !/^[a-f0-9]{32}$/.test(ctx.runId)) throw Error('new-native-journal-required');
  const bound = await binding(ctx);
  const preview = await nativeAuditPlan(ctx.cloud, ctx.clock);
  const baseline = await inventory(ctx, off);
  const start = ctx.clock();
  if (!Number.isSafeInteger(start) || start < Date.parse(preview.checkedAt) ||
      start - Date.parse(preview.checkedAt) > interval) {
    throw Error('native-preview-stale');
  }
  const r = {kind, project: target.project, runId: ctx.runId, binding: bound, baseline,
    start, end: start + duration, attempted: [], restored: [], pending: null, userSteps: 0};
  await save(ctx, r);
  let last = start;
  function check(ready) {
    const now = ctx.clock();
    if (!Number.isSafeInteger(now) || now < last) throw Error('invalid-native-clock');
    last = now;
    if (now >= r.end) return 'window-ended';
    const {stop, userSteps} = ctx.control({ready, now, end: r.end});
    if (typeof stop !== 'boolean' || !Number.isSafeInteger(userSteps) || userSteps < r.userSteps ||
        (!ready && userSteps > 0)) throw Error('invalid-native-control');
    r.userSteps = userSteps;
    if (stop) return 'operator-stop';
    if (userSteps >= 20) return 'user-step-limit';
    return null;
  }

  async function observeWindow() {
    const expected = {...off};
    for (const field of fields) {
      if (await binding(ctx) !== bound || await inventory(ctx, expected) !== baseline ||
          await ctx.modes.read(field) !== 'OFF') throw Error('native-setup-drift');
      const stop = check(false);
      if (stop) return stop;
      r.attempted.push(field);
      r.pending = {field, value: observe[field]};
      await save(ctx, r);
      const interrupt = check(false);
      if (interrupt) {
        r.attempted.pop();
        r.pending = null;
        await save(ctx, r);
        return interrupt;
      }
      await ctx.modes.change(field, observe[field]);
      if (await ctx.modes.read(field) !== observe[field]) throw Error('native-change-unconfirmed');
      expected[field] = observe[field];
      r.pending = null;
      await save(ctx, r);
    }
    if (await inventory(ctx, observe) !== baseline || await binding(ctx) !== bound) throw Error('native-setup-drift');
    let due = start + interval;
    if (ctx.clock() >= due) return 'setup-overrun';
    for (;;) {
      const stop = check(true);
      if (stop) return stop;
      if (last < due) {
        await ctx.pause(Math.min(1000, due - last, r.end - last));
        continue;
      }
      if (last >= due + interval || await binding(ctx) !== bound ||
          await inventory(ctx, observe) !== baseline) throw Error('native-monitor-drift');
      const abort = check(true);
      if (abort) return abort;
      if (last >= due + interval) return 'monitor-overrun';
      const end = new Date(last).toISOString();
      const journal = {auditStartedAt: new Date(start).toISOString(), auditEndsAt: new Date(r.end).toISOString(),
        userSteps: r.userSteps};
      const metrics = await collectAuditMetrics(ctx.cloud.readMetrics, {start: journal.auditStartedAt, end},
        {nativeReport: true});
      const reason = auditStopReason(journal, metrics, ctx.clock());
      r.lastPoll = {end, tokens: metrics.tokens.count, verdicts: metrics.verdicts.count};
      await save(ctx, r);
      if (reason) return reason;
      due += interval;
      if (ctx.clock() >= due) return 'monitor-overrun';
    }
  }

  try {
    r.reason = await observeWindow();
  } catch {
    r.reason = 'rehearsal-failed';
  }
  // Recover from the durable intent, never from an unsaved in-memory attempt.
  const stored = load(ctx);
  stored.reason = r.reason;
  stored.userSteps = r.userSteps;
  await save(ctx, stored);
  return recoverNativeWindow(ctx);
}
