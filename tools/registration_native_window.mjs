// Shared state machine. Live receipts are distinct from rehearsal receipts.
// The read-only preview is never a capability to start a window.
import {digest, target} from './registration_protection_state.mjs';
import {auditStopReason, collectAuditMetrics} from './registration_protection_audit.mjs';
import {nativeAuditPlan, verifyNativeInventory} from './registration_native_audit.mjs';
import {nativePilotKind} from './registration_native_record.mjs';
import {checkBucket} from './registration_native_objects.mjs';
import {createNativePins} from './registration_native_pins.mjs';
export {nativePilotKind};
export {verifyNativeRelease} from './registration_native_release.mjs';

const off = {email: 'OFF', auth: 'OFF', firestore: 'OFF'};
const observe = {email: 'AUDIT', auth: 'UNENFORCED', firestore: 'UNENFORCED'};
const fields = Object.keys(off);
const duration = 1800000;
const interval = 60000;
const rehearsalKind = 'local-native-window-v2';
// Only the transport may assert that a pending activation never left the host.
export class NativeChangeNotSent extends Error {}

// Fixed resource names and field masks. Never PUT an old config over new settings.
export function nativeModeResource(field) {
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

export function nativeModeAdapter(send) {
  async function read(field) {
    const {name, url} = nativeModeResource(field);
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
    const {name, url, mask} = nativeModeResource(field);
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
  return protectedInventoryDigest(view);
}

export function protectedInventoryDigest(view) {
  const {checkedAt, appCheckMode, auth, ...state} = view.state;
  const {emailMode, legacyHashes, ...protectedAuth} = auth;
  const {providers, tenantState, tenantCount} = view.inventory;
  return digest({state, protectedAuth, providers, tenantState, tenantCount});
}

// Compare the protected state across sessions, separately for each purpose.
// The session has already excluded the opposite receipt. An identical digest
// is not proof of origin, freshness or permission to change configuration.
export async function handoverPreflight({cloud, modes, operator, recoverySend, rehearsal, clock = Date.now}) {
  if (typeof rehearsal !== 'boolean') throw Error('native-preflight-purpose-required');
  const occupied = rehearsal ? 'native-rehearsal-occupied' : 'new-native-journal-required';
  const pins = createNativePins(recoverySend);
  if (!/^[a-f0-9]{64}$/.test(operator) || await cloud.verifyOperator() !== operator) {
    throw Error('native-owner-required');
  }
  if (await pins.get() !== null) throw Error(occupied);
  const uniform = await checkBucket(recoverySend);
  const hostingVersion = await cloud.hostingVersion();
  for (const field of fields) {
    let value;
    try { value = await modes.read(field); }
    catch { throw Error('native-' + field + '-mode-unproven'); }
    if (value !== off[field]) throw Error('native-baseline-not-ready');
  }
  const baseline = await inventory({cloud, clock}, off);
  if (await cloud.verifyOperator() !== operator) throw Error('native-owner-required');
  if (await pins.get() !== null) throw Error(occupied);
  return {hostingVersion, baseline, proof:digest({target, rehearsal, operator, uniform, hostingVersion, baseline})};
}

async function binding(ctx, restoring = false) {
  const {sourceCommit, ciRun, artifactDigest, configDigest, hostingVersion} = await ctx.release({restoring});
  const operator = await ctx.cloud.verifyOperator();
  if (!/^[a-f0-9]{40}$/.test(sourceCommit) || !/^[1-9]\d*$/.test(ciRun) ||
      [operator, artifactDigest, configDigest].some(v => !/^[a-f0-9]{64}$/.test(v))) {
    throw Error('native-release-required');
  }
  const identity = {target, sourceCommit, ciRun, artifactDigest, configDigest, operator};
  if (ctx.live) {
    if (typeof hostingVersion !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(hostingVersion)) {
      throw Error('native-hosting-required');
    }
    identity.hostingVersion = hostingVersion;
  }
  return {operator, hash: digest(identity)};
}

async function save(ctx, record) {
  if (ctx.store.stampRecord) record = ctx.store.stampRecord(record);
  await ctx.store.save({record, checksum: digest(record)});
}
function load(ctx) {
  const {record: r, checksum} = ctx.store.load() ?? {};
  if (!r || digest(r) !== checksum || r.kind !== (ctx.live ? nativePilotKind : rehearsalKind) ||
      Object.hasOwn(r, 'stamp') !== Boolean(ctx.store.stampRecord) ||
      Object.hasOwn(r, 'sequence') !== Boolean(ctx.store.stampRecord) ||
      (r.rehearsal === true) !== (ctx.rehearsal === true) ||
      r.project !== target.project || typeof r.mirrored !== 'boolean' || (ctx.live && !r.mirrored) ||
      !Number.isSafeInteger(r.start) || r.start < 0 || r.end !== r.start + duration ||
      r.runId !== ctx.runId || !/^[a-f0-9]{32}$/.test(r.runId) || !Array.isArray(r.attempted) ||
      !Array.isArray(r.restored) || r.attempted.length > fields.length ||
      r.attempted.some((v, i) => v !== fields[i]) ||
      ![r.operator, r.binding, r.baseline].every(v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)) ||
      new Set(r.restored).size !== r.restored.length ||
      r.restored.some(v => !r.attempted.includes(v)) ||
      (r.unconfirmed !== null && (!fields.includes(r.unconfirmed) ||
       r.unconfirmed !== r.attempted.at(-1) || r.restored.includes(r.unconfirmed))) ||
      (r.closed !== undefined && (r.closed !== true || r.pending !== null || r.unconfirmed !== null ||
       r.restored.length !== r.attempted.length || typeof r.protectedStateMatched !== 'boolean'))) {
    throw Error('invalid-native-journal');
  }
  return r;
}

// Only the process starting a fresh window can activate. Recovery can only go OFF.
// The caller holds one exclusive journal lock throughout each run or recovery.
export async function recoverNativeWindow(ctx) {
  const record = load(ctx);
  if (record.mirrored && !ctx.store.mirrored) throw Error('native-handover-required');
  return restore(ctx, async r => (await binding(ctx, true)).hash === r.binding, record);
}

// Explicit handover only. The independently retained latest receipt pins the
// complete journal (including the verified release, operator and exact intents).
// No activation, CLI login, GitHub lookup or access to the primary disk here.
export async function emergencyNativeRestore(ctx, handover) {
  const {exclusiveAdministration, originalStopped, expectedChecksum} = handover ?? {};
  const record = load(ctx);
  if (exclusiveAdministration !== true || originalStopped !== true || !record.mirrored || ctx.store.mirrored ||
      typeof ctx.store.assertOwned !== 'function' || digest(record) !== expectedChecksum ||
      await ctx.cloud.verifyOperator() !== record.operator) {
    throw Error('native-handover-required');
  }
  ctx.store.assertOwned();
  if (digest(load(ctx)) !== expectedChecksum) throw Error('native-handover-required');
  record.emergency = true;
  return restore(ctx, async r => await ctx.cloud.verifyOperator() === r.operator, record);
}

async function restore(ctx, authorized, r) {
  if (r.closed) {
    // Closed is historical evidence only. A late or unrelated change must
    // never allow an old receipt to change the project again.
    if (!await authorized(r) || (await Promise.all(fields.map(k => ctx.modes.read(k)))).some(v => v !== 'OFF')) {
      throw Error('native-restore-required');
    }
    return {closed: true, reason: r.reason, alreadyClosed: true,
      protectedStateMatched: r.protectedStateMatched, acceptance: 'manual-review-required'};
  }
  r.reason ??= 'interrupted';
  await save(ctx, r);
  for (const field of [...r.attempted].reverse()) {
    if (r.restored.includes(field)) continue;
    try {
      if (!await authorized(r)) throw Error('native-binding-changed');
      const current = await ctx.modes.read(field);
      // An OFF seen after an ambiguous activation might precede a late PATCH.
      // Keep that intent unresolved across restarts. Never retry activation.
      if (r.unconfirmed === field && current === 'OFF') {
        // A stopped rehearsal simulated the activation in process memory only.
        // Its separate journal and the recovery session must both attest that.
        if (!(r.rehearsal === true && ctx.rehearsal === true && r.emergency === true)) continue;
        r.unconfirmed = null;
        r.pending = null;
      }
      if (r.rehearsal === true && current !== 'OFF') throw Error('native-rehearsal-drift');
      if (current === observe[field]) {
        if (r.unconfirmed === field) r.unconfirmed = null;
        r.pending = {field, value: 'OFF'};
        await save(ctx, r);
        if (!await authorized(r) || await ctx.modes.read(field) !== observe[field]) continue;
        ctx.store.assertOwned?.();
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
  if (unresolved.length || !await authorized(r)) throw Error('native-restore-required');
  const protectedStateMatched = await inventory(ctx, off) === r.baseline;
  r.closed = true;
  r.protectedStateMatched = protectedStateMatched;
  r.closedAt = ctx.clock();
  await save(ctx, r);
  return {closed: true, reason: r.reason, protectedStateMatched, acceptance: 'manual-review-required'};
}

export async function rehearseNativeWindow(ctx) {
  if (ctx.live) throw Error('native-rehearsal-context-required');
  return runWindow(ctx);
}

export async function startNativeWindow(ctx) {
  if (ctx.rehearsal || ctx.live !== true || ctx.store.mirrored !== true || typeof ctx.store.assertOwned !== 'function') {
    throw Error('native-mirrored-store-required');
  }
  ctx.store.assertOwned();
  return runWindow(ctx);
}

// Only the rehearsal driver uses this entry point. Its session has no HTTP
// configuration writes. Stop after staging so another process can take over.
export async function stageNativeHandover(ctx) {
  if (!ctx.live || ctx.rehearsal !== true || !ctx.store.mirrored || !ctx.store.stampRecord) {
    throw Error('native-rehearsal-context-required');
  }
  ctx.store.assertOwned();
  return runWindow(ctx);
}

async function runWindow(ctx) {
  const kind = ctx.live ? nativePilotKind : rehearsalKind;
  const failed = ctx.live ? 'observation-failed' : 'rehearsal-failed';
  if (ctx.store.load() !== null || !/^[a-f0-9]{32}$/.test(ctx.runId)) throw Error('new-native-journal-required');
  const bound = await binding(ctx);
  const preview = await nativeAuditPlan(ctx.cloud, ctx.clock);
  const baseline = await inventory(ctx, off);
  if (ctx.live && ctx.store.stampRecord) {
    if (baseline !== ctx.preflightBaseline) throw Error('native-preflight-mismatch');
    if (ctx.control({ready:false}).stop !== false) throw Error('native-input-stopped');
  }
  const start = ctx.clock();
  if (!Number.isSafeInteger(start) || start < Date.parse(preview.checkedAt) ||
      start - Date.parse(preview.checkedAt) > interval) {
    throw Error('native-preview-stale');
  }
  const r = {kind, project: target.project, runId: ctx.runId, binding: bound.hash, operator: bound.operator, baseline,
    ...(ctx.rehearsal ? {rehearsal:true} : {}),
    mirrored: ctx.store.mirrored === true,
    start, end: start + duration, attempted: [], restored: [], unconfirmed: null, pending: null, userSteps: 0};
  await save(ctx, r);
  let last = start;
  function check(ready) {
    const now = ctx.clock();
    if (!Number.isSafeInteger(now) || now < last) throw Error('invalid-native-clock');
    last = now;
    if (!ready && now >= start + interval) return 'setup-overrun';
    const {stop, userSteps} = ctx.control({ready, now, end: r.end});
    if (typeof stop !== 'boolean' || !Number.isSafeInteger(userSteps) || userSteps < r.userSteps ||
        (!ready && userSteps > 0)) throw Error('invalid-native-control');
    r.userSteps = userSteps;
    if (now >= r.end) return 'window-ended';
    if (stop) return 'operator-stop';
    if (userSteps >= 20) return 'user-step-limit';
    return null;
  }

  async function observeWindow() {
    const expected = {...off};
    for (const field of fields) {
      if ((await binding(ctx)).hash !== bound.hash || await inventory(ctx, expected) !== baseline ||
          await ctx.modes.read(field) !== 'OFF') throw Error('native-setup-drift');
      const stop = check(false);
      if (stop) return stop;
      r.attempted.push(field);
      r.unconfirmed = field;
      r.pending = {field, value: observe[field]};
      await save(ctx, r);
      let interrupt;
      try {
        if (await ctx.cloud.verifyOperator() !== bound.operator || await ctx.modes.read(field) !== 'OFF') {
          throw Error('native-setup-drift');
        }
        interrupt = check(false);
        ctx.store.assertOwned?.();
      } catch {
        interrupt = failed;
      }
      if (!interrupt) {
        try {
          await ctx.modes.change(field, observe[field]);
        } catch (error) {
          if (!(error instanceof NativeChangeNotSent)) throw error;
          interrupt = failed;
        }
      }
      if (interrupt) {
        r.attempted.pop();
        r.unconfirmed = null;
        r.pending = null;
        await save(ctx, r);
        return interrupt;
      }
      if (await ctx.modes.read(field) !== observe[field]) throw Error('native-change-unconfirmed');
      expected[field] = observe[field];
      r.unconfirmed = null;
      r.pending = null;
      await save(ctx, r);
    }
    if (await inventory(ctx, observe) !== baseline || (await binding(ctx)).hash !== bound.hash) throw Error('native-setup-drift');
    let due = start + interval;
    if (ctx.clock() >= due) return 'setup-overrun';
    if (ctx.rehearsal) return 'staged';
    for (;;) {
      const stop = check(true);
      if (stop) return stop;
      if (last < due) {
        await ctx.pause(Math.min(1000, due - last, r.end - last));
        continue;
      }
      if (last >= due + interval || (await binding(ctx)).hash !== bound.hash ||
          await inventory(ctx, observe) !== baseline) throw Error('native-monitor-drift');
      const abort = check(true);
      if (abort) return abort;
      if (last >= due + interval) return 'monitor-overrun';
      const end = new Date(last).toISOString();
      const journal = {auditStartedAt: new Date(start).toISOString(), auditEndsAt: new Date(r.end).toISOString(),
        userSteps: r.userSteps};
      // Pagination and seven independent series can span many requests.
      // Stop between pages, not only after completing the whole collection.
      let interrupted;
      function checkpoint() {
        interrupted = check(true) ?? (last >= due + interval ? 'monitor-overrun' : null);
        if (interrupted) throw Error('native-monitor-interrupted');
      }
      let metrics;
      try {
        metrics = await collectAuditMetrics(async (...args) => {
          checkpoint();
          const page = await ctx.cloud.readMetrics(...args);
          checkpoint();
          return page;
        }, {start:journal.auditStartedAt, end}, {nativeReport:true});
      } catch (error) {
        if (interrupted) return interrupted;
        throw error;
      }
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
    r.reason = failed;
  }
  if (ctx.rehearsal) {
    const elapsedMs = ctx.clock() - start;
    return {reason:r.reason, elapsedMs, staged:r.reason === 'staged' && elapsedMs >= 0 && elapsedMs < interval};
  }
  // Recover from the durable intent, never from an unsaved in-memory attempt.
  const stored = load(ctx);
  stored.reason = r.reason;
  stored.userSteps = r.userSteps;
  if (ctx.live) {
    const stopped = ctx.clock();
    if (Number.isSafeInteger(stopped) && stopped >= last) stored.observationEnd = Math.min(stopped, r.end);
  }
  await save(ctx, stored);
  return recoverNativeWindow(ctx);
}
