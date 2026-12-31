// Explicit DEV-only operator. No deploy, account creation or implicit activation.
// A preflight is never authorization. Off-host handover is limited to OFF.
import {createHash, randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {dirname, isAbsolute, join, resolve} from 'node:path';
import {createInterface} from 'node:readline';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {digest, target} from './registration_protection_state.mjs';
import {nativeAuditPlan} from './registration_native_audit.mjs';
import {probeNativeBackup} from './registration_native_backup.mjs';
import {openNativeCloud} from './registration_native_cloud.mjs';
import {openMirroredNativeStore, openNativeStore} from './registration_native_store.mjs';
import {openPrivateNativeStore} from './registration_native_recovery.mjs';
import {emergencyNativeRestore, handoverPreflight, nativePilotKind, startNativeWindow,
  verifyNativeRelease} from './registration_native_window.mjs';

const script = fileURLToPath(import.meta.url);
const repository = dirname(dirname(script));
const sha = /^[a-f0-9]{64}$/;
const version = /^[a-zA-Z0-9_-]{1,128}$/;
const releaseArgs = {'source-commit': /^[a-f0-9]{40}$/, 'ci-run': /^[1-9]\d{0,19}$/,
  'artifact-digest': sha, 'hosting-version': version};
const explicit = {apply:true, exclusive:true, 'backup-root': isAbsolute};
const actions = new Map([
  ['preflight', releaseArgs],
  ['start', {...releaseArgs, ...explicit, 'rollback-version':version, 'client-ready':true,
    'cost-approved':true, 'handover-verified':true}],
  ['restore', {...explicit, 'run-id':/^[a-f0-9]{32}$/, checksum:sha, 'original-stopped':true}],
]);

function parse([action, ...args], privateRecovery) {
  const values = Object.create(null);
  const schema = {project: value => value === target.project, ...actions.get(action)};
  if (!actions.has(action)) throw Error('native-command-required');
  if (privateRecovery) {
    if (action === 'preflight') throw Error('native-option-rejected');
    delete schema['backup-root'];
    schema['private-recovery'] = true;
    if (action === 'start') schema.preflight = sha;
  }
  for (const arg of args) {
    const [, name, value] = /^--([a-z-]+)(?:=(.+))?$/.exec(arg) ?? [];
    if (!Object.hasOwn(schema, name) || Object.hasOwn(values, name)) throw Error('native-option-rejected');
    const rule = schema[name];
    const valid = rule === true ? value === undefined :
      value !== undefined && (typeof rule === 'function' ? rule(value) : rule.test(value));
    if (!valid) throw Error('native-option-rejected');
    values[name] = value ?? true;
  }
  if (Object.keys(values).length !== Object.keys(schema).length ||
      (action === 'start' && values['hosting-version'] === values['rollback-version'])) {
    throw Error('native-confirmation-required');
  }
  return {action, values};
}

// The local manifest was checked against every build file. Pin the four public
// entry points to that same manifest, between two checks of the live channel.
export async function verifyPilotWeb({manifestPath, release, request = fetch}) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (digest(manifest) !== release.artifactDigest) throw Error('native-manifest-changed');
  for (const name of ['index.html', 'app-config.json', 'main.dart.js', 'auth-action.html']) {
    const response = await request('https://' + target.project + '.web.app/' + name,
      {redirect:'error', cache:'no-store', credentials:'omit', signal:AbortSignal.timeout(15000)});
    if (response.status !== 200 || response.redirected || !response.body) throw Error('native-web-unavailable');
    const hash = createHash('sha256');
    for await (const bytes of response.body) hash.update(bytes);
    if (hash.digest('hex') !== manifest.files[name]) throw Error('native-web-mismatch');
  }
}

async function pinRelease(root, values, cloud, verify, checkWeb) {
  const manifestPath = join(root, 'build', 'environments', 'dev.manifest.json');
  const release = await verify({root, directory:join(root, 'build', 'web-dev'), manifestPath,
    sourceCommit:values['source-commit'], ciRun:values['ci-run']});
  if (release.sourceCommit !== values['source-commit'] || release.ciRun !== values['ci-run'] ||
      release.artifactDigest !== values['artifact-digest'] || !sha.test(release.configDigest)) {
    throw Error('native-release-mismatch');
  }
  const hostingVersion = values['hosting-version'];
  const pinned = Object.freeze({...release, hostingVersion});
  // CI and local files are checked once before the timer starts. A changed
  // channel stops observation. Loss of Hosting must never prevent going OFF.
  async function current({restoring = false} = {}) {
    if (!restoring && await cloud.hostingVersion() !== hostingVersion) throw Error('native-channel-changed');
    return pinned;
  }
  await current();
  await checkWeb({manifestPath, release:pinned});
  await current();
  return current;
}

// A terminal command is counted before its corresponding manual step. Losing
// operator input or receiving anything unexpected stops the session.
export function terminalControls({input = process.stdin, signals = process, report}) {
  if (!input.isTTY || input.destroyed || input.readableEnded) throw Error('native-terminal-required');
  let ready = false, stop = false, userSteps = 0;
  const lines = createInterface({input, terminal:false});
  const halt = () => { stop = true; };
  lines.on('line', line => {
    if (!stop && ready && line === 'step' && userSteps < 20) {
      userSteps++;
      report({event:'step', userSteps, at:new Date().toISOString()});
    } else halt();
  });
  const interrupts = ['SIGINT', 'SIGTERM', 'SIGHUP'];
  for (const signal of interrupts) signals.on(signal, halt);
  lines.on('close', halt);
  lines.on('error', halt);
  return {
    halt,
    read(state) {
      if (!ready && !stop && state.ready) {
        ready = true;
        report({event:'ready', at:new Date(state.now).toISOString(), endsAt:new Date(state.end).toISOString()});
      }
      return {stop, userSteps};
    },
    close() {
      lines.close();
      for (const signal of interrupts) signals.off(signal, halt);
    },
  };
}

export function journalController({runId, clock, report, controls, restoring, expectedChecksum}) {
  let store, current, dispatched, checked, confirmed;
  function attach(raw) {
    // Recovery may act only after the emergency path has saved a fresh OFF intent.
    store = {...raw, async save(value) {
      if (restoring) {
        const previous = raw.load();
        if (previous?.checksum !== (current ?? expectedChecksum) || previous.checksum !== digest(previous.record)) {
          throw Error('native-handover-changed');
        }
      }
      await raw.save(value);
      raw.assertOwned();
      if (digest(raw.load()) !== digest(value)) throw Error('native-save-unconfirmed');
      current = value.checksum;
      const {pending, start, end, closed, lastPoll} = value.record;
      report({event:'receipt', runId, checksum:current, pending, start, end, closed:closed === true, lastPoll});
    }};
    return store;
  }
  async function confirmIntent() {
    const pending = current;
    if (!pending || dispatched === pending || await store.confirm() !== true || pending !== current) return false;
    checked = pending;
    return true;
  }
  async function confirmVersion() {
    const pending = current;
    if (!pending || pending !== checked || await store.confirmVersion() !== true || pending !== current) return false;
    confirmed = pending;
    return true;
  }
  function authorizeChange({field, value, operator}) {
    if (!store || !current || current === dispatched) return false;
    if (store.confirm && current !== confirmed) return false;
    store.assertOwned();
    const {record, checksum} = store.load();
    if (checksum !== current || digest(record) !== current || record.kind !== nativePilotKind ||
        record.project !== target.project || record.runId !== runId || record.operator !== operator ||
        record.closed || record.pending?.field !== field || record.pending.value !== value ||
        !record.attempted.includes(field) || record.restored.includes(field)) return false;
    if (value !== 'OFF') {
      const now = clock();
      if (restoring || !store.mirrored || record.unconfirmed !== field || record.reason ||
          !Number.isSafeInteger(now) || now < record.start || now >= record.start + 60000 ||
          controls.read({ready:false, now, end:record.end}).stop !== false) return false;
    } else if (restoring && !record.emergency) return false;
    dispatched = current;
    return true;
  }
  return {attach, authorizeChange, confirmIntent, confirmVersion};
}

// Inject the transport explicitly so a test never falls through to live APIs.
export async function runNativePilot(args, {openCloud, root = repository, clock = Date.now, pause = delay,
  verify = verifyNativeRelease, checkWeb = verifyPilotWeb, probe = probeNativeBackup,
  terminal = terminalControls, report = () => {}, recoverySend, privateSession}) {
  // An injected mock must never get paired with the real CLI settings client.
  const privateRecovery = recoverySend !== undefined || privateSession !== undefined;
  if ((recoverySend !== undefined && (privateSession || typeof recoverySend !== 'function' || openCloud === openNativeCloud)) ||
      (privateSession !== undefined && (typeof privateSession?.shell !== 'boolean' ||
        typeof privateSession.rehearsal !== 'boolean'))) {
    throw Error('native-option-rejected');
  }
  const {action, values} = parse(args, privateRecovery);
  const backupRoot = values['backup-root'];
  const restoring = action === 'restore';
  if (!restoring && (privateSession?.shell || privateSession?.rehearsal)) throw Error('native-option-rejected');
  const runId = restoring ? values['run-id'] : randomBytes(16).toString('hex');
  let controls, raw, outputLost = false;
  function publish(event) {
    // A disconnected console must not abort restoration halfway through.
    try { report(event); } catch { outputLost = true; controls?.halt(); }
  }
  try {
    if (action === 'start') {
      controls = terminal({report:publish});
    }
    const journal = journalController({runId, clock, report:publish, controls, restoring,
      expectedChecksum:values.checksum});
    const {cloud, modes, operator, recoverySend:boundSend} = await openCloud({recoveryOnly:action !== 'start',
      ...(privateSession ? {recovery:{mode:action, runId, shell:privateSession.shell, rehearsal:privateSession.rehearsal}} : {}),
      ...(privateRecovery ? {confirmIntent:journal.confirmIntent, confirmVersion:journal.confirmVersion} : {}),
      authorizeChange:action === 'preflight' ? () => false : journal.authorizeChange});
    if (!sha.test(operator) || await cloud.verifyOperator() !== operator) throw Error('native-owner-required');
    const ctx = {live:true, clock, runId, cloud, modes, rehearsal:privateSession?.rehearsal ?? false};
    const privateStore = () => openPrivateNativeStore({send:privateSession ? boundSend : recoverySend,
      rehearsal:privateSession?.rehearsal ?? false, cloud, operator, root,
      runId, restoring, expectedChecksum:values.checksum});
    let result;
    if (restoring) {
      raw = privateRecovery ? await privateStore() : openNativeStore(backupRoot, {recover:true, verifyHandover: entry => {
        const {record, checksum} = entry ?? {};
        return record?.kind === nativePilotKind && record.mirrored === true && record.operator === operator &&
          !Object.hasOwn(record, 'sequence') && !Object.hasOwn(record, 'stamp') &&
          checksum === values.checksum && checksum === digest(record) &&
          record.runId === runId && record.project === target.project;
      }});
      ctx.store = journal.attach(raw);
      result = await emergencyNativeRestore(ctx, {exclusiveAdministration:true, originalStopped:true,
        expectedChecksum:values.checksum});
    } else {
      ctx.release = await pinRelease(root, values, cloud, verify, checkWeb);
      if (action === 'preflight') {
        const preview = await nativeAuditPlan(cloud, clock);
        const release = await ctx.release();
        return {action, preview, sourceCommit:release.sourceCommit, ciRun:release.ciRun,
          hostingVersion:release.hostingVersion, artifactDigest:release.artifactDigest};
      }
      if (outputLost || controls.read({ready:false}).stop !== false) throw Error('native-input-stopped');
      if (privateRecovery) {
        const checks = await handoverPreflight({cloud, modes, operator, clock, rehearsal:false,
          recoverySend:privateSession ? boundSend : recoverySend});
        if (checks.proof !== values.preflight || checks.hostingVersion !== values['hosting-version']) {
          throw Error('native-preflight-mismatch');
        }
        if (outputLost || controls.read({ready:false}).stop !== false) throw Error('native-input-stopped');
        ctx.preflightBaseline = checks.baseline;
        raw = await privateStore();
      } else {
        const backup = probe(root, backupRoot);
        if (backup?.distinctVolumes !== true || backup.cleaned !== true || !sha.test(backup.probeDigest)) {
          throw Error('native-backup-required');
        }
        raw = openMirroredNativeStore(root, backupRoot, {exclusiveAdministration:true});
      }
      ctx.store = journal.attach(raw);
      ctx.pause = pause;
      ctx.control = state => controls.read(state);
      publish({event:'start', project:target.project, runId,
        hostingVersion:values['hosting-version'], rollbackVersion:values['rollback-version']});
      result = await startNativeWindow(ctx);
    }
    const {record, checksum} = ctx.store.load();
    if (!result.closed || record.closed !== true || checksum !== digest(record)) throw Error('native-restore-required');
    return {action, project:target.project, runId, checksum, ...result,
      userSteps:record.userSteps, startedAt:new Date(record.start).toISOString(),
      observationEnd:record.observationEnd > record.start ? new Date(record.observationEnd).toISOString() : null,
      closedAt:new Date(record.closedAt).toISOString(), outputLost};
  } finally {
    try { raw?.close(); } finally { controls?.close(); }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === script) {
  let lost = false;
  process.stdout.on('error', () => { lost = true; });
  function report(data) {
    if (lost || process.stdout.destroyed) throw Error('native-output-unavailable');
    process.stdout.write(JSON.stringify(data) + '\n');
  }
  try {
    const result = await runNativePilot(process.argv.slice(2), {openCloud:openNativeCloud, report,
      ...(process.argv.slice(2).includes('--private-recovery') ? {privateSession:{shell:false,rehearsal:false}} : {}),
      terminal: options => {
        if (!process.stdout.isTTY) throw Error('native-terminal-required');
        const control = terminalControls(options);
        return {...control, read(state) {
          if (lost || process.stdout.destroyed) control.halt();
          return control.read(state);
        }};
      }});
    report(result);
    if (result.closed && (!result.protectedStateMatched || result.outputLost ||
        (result.action === 'start' && !['operator-stop','window-ended'].includes(result.reason)))) process.exitCode = 1;
  } catch (error) {
    const code = /^native-[a-z-]+$/.test(error?.message) ? error.message : 'native-pilot-failed';
    console.error(JSON.stringify({error:code, closureConfirmed:false, doNotRestart:true}));
    process.exitCode = 1;
  }
}
