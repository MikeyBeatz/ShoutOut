// Runs from the verified DEV-only package in a persistent Cloud Shell home.
// Nothing happens on import, --help, an incomplete command or a local rehearsal.
import {randomBytes} from 'node:crypto';
import {lstatSync, mkdirSync, readFileSync, realpathSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {digest, target} from './registration_protection_state.mjs';
import {nativeAuditReport} from './registration_native_audit.mjs';
import {devFirestoreKind as kind, firestoreAudits, firestoreHosting, firestorePreview} from './registration_enforcement.mjs';
import {devReceipt, runDevFirestore} from './registration_firestore_recovery.mjs';
import {firestoreTransport} from './registration_firestore_transport.mjs';

const project = '--project=' + target.project;
const usage = [
  'preflight | inspect ' + project + ' --persistent-home',
  'pilot ' + project + ' --persistent-home --plan=<sha256> --issued=<ms> --exclusive --client-ready --clients-reviewed --cost-approved --apply',
  'restore ' + project + ' --persistent-home --plan=<sha256> --run-id=<id> --exclusive --original-stopped --apply',
  'Use only after separate authorization. Press Enter to return to OFF. Inspect after interruption. Never restart a pilot.',
];
const maxActive = 24 * 60 * 1000;
const hash = /^[a-f0-9]{64}$/;
function check(value, code = 'arguments') {
  if (!value) throw Error('firestore-window-' + code);
}

function parse([action,...args]) {
  const flags = new Set(args);
  check(flags.size === args.length && ['preflight','inspect','pilot','restore'].includes(action) &&
    flags.delete(project) && flags.delete('--persistent-home'));
  function take(prefix, allowed) {
    const key = [...flags].find(f => f.startsWith('--' + prefix + '='));
    check(key && flags.delete(key));
    const value = key.slice(prefix.length + 3);
    check(allowed.test(value));
    return value;
  }
  const input = {action};
  if (action === 'pilot' || action === 'restore') {
    check(flags.delete('--apply') && flags.delete('--exclusive'));
    input.planDigest = take('plan', hash);
    if (action === 'pilot') {
      check(flags.delete('--client-ready') && flags.delete('--clients-reviewed') && flags.delete('--cost-approved'));
      input.issued = Number(take('issued', /^\d{13}$/));
    } else {
      check(flags.delete('--original-stopped'));
      input.runId = take('run-id', /^[a-f0-9]{32}$/);
    }
  }
  check(!flags.size);
  return input;
}

function privateSlot(home) {
  check(home && realpathSync(home) === resolve(home), 'home');
  const root = join(home, '.shoutout-firestore-dev');
  mkdirSync(root, {mode:0o700, recursive:true});
  const info = lstatSync(root);
  check(info.isDirectory() && realpathSync(root) === root &&
    (!process.getuid || (info.uid === process.getuid() && !(info.mode & 0o077))), 'home');
  const file = join(root, devReceipt);
  function load() {
    const info = lstatSync(file, {throwIfNoEntry:false});
    if (!info) return null;
    check(info.isFile() && info.nlink === 1 && info.size <= 262144 &&
      (!process.getuid || (info.uid === process.getuid() && !(info.mode & 0o077))), 'receipt');
    const {operator, plan, receipt, checksum} = JSON.parse(readFileSync(file, 'utf8'));
    const {checksum:inner, ...state} = receipt;
    check(digest({operator, plan, receipt}) === checksum && digest(state) === inner &&
      state.kind === kind && state.field === 'firestore' && /^[a-f0-9]{32}$/.test(state.runId) &&
      plan.kind === kind && plan.project === target.project && state.planDigest === digest(plan) &&
      plan.operator === operator && hash.test(operator) &&
      ['prepared','starting','active','restoring','restored','closed'].includes(state.phase), 'receipt');
    return {operator, ...state};
  }
  function checkVacant() {
    for (const suffix of ['.lock','.open.json.lock']) {
      check(!lstatSync(file + suffix, {throwIfNoEntry:false}), 'locked');
    }
  }
  return {root, load, checkVacant};
}

// Return on Enter, terminal loss, signal or deadline. A lost process can be
// recovered by a different session through the same persistent slot.
export function terminal({report, deadline, clock, input = process.stdin, events = process}) {
  check(input.isTTY && input.readable && !input.readableEnded, 'terminal');
  const lines = createInterface({input, terminal:false});
  const control = new AbortController();
  const signals = ['SIGINT','SIGTERM','SIGHUP'];
  const stopped = Promise.withResolvers();
  let active = false;
  const halt = () => control.abort(Error('firestore-window-interrupted'));
  for (const signal of signals) events.on(signal, halt);
  lines.on('line', line => active && line === '' ? stopped.resolve(true) : halt());
  lines.on('close', halt);
  lines.on('error', halt);
  const timer = setTimeout(halt, Math.max(0, deadline - clock()));
  return {
    signal:control.signal,
    async wait() {
      active = true;
      report({event:'RETURN_ON_ENTER', deadline:new Date(deadline).toISOString()});
      return stopped.promise;
    },
    close() {
      clearTimeout(timer);
      for (const signal of signals) events.off(signal, halt);
      lines.close();
    },
  };
}

export async function firestoreCommand(args, {
  env = process.env, clock = Date.now, connect = firestoreTransport,
  controls = terminal, report = () => {},
} = {}) {
  if (args.length === 1 && args[0] === '--help') return {usage};
  const {action, planDigest, runId, issued} = parse(args);
  check(env.CLOUD_SHELL === 'true', 'cloud-shell');
  const slot = privateSlot(env.HOME);
  const saved = slot.load();
  const recovering = action === 'restore';
  if (recovering) check(saved && saved.planDigest === planDigest && saved.runId === runId, 'binding');
  if (action === 'preflight' || action === 'pilot') {
    check(!saved, 'restore-only');
    slot.checkVacant();
  }
  const start = clock();
  const deadline = start + maxActive;
  const id = runId ?? randomBytes(16).toString('hex');
  let gate;
  // Recheck the durable intent immediately before each conditional service update.
  function authorize({body}) {
    const current = slot.load();
    if (!current || current.operator !== transport.operator || current.planDigest !== planDigest ||
        current.runId !== id) return false;
    if (body.enforcementMode === 'OFF') return current.phase === 'restoring' &&
      current.revision === digest(body.etag);
    return action === 'pilot' && body.enforcementMode === 'ENFORCED' && current.phase === 'starting' &&
      gate && !gate.signal.aborted && clock() >= start && clock() - start <= 60000;
  }
  const transport = await connect({action, authorize, clock});
  const {operator, cloud} = transport;
  check(!saved || operator === saved.operator, 'owner');
  if (action === 'inspect') {
    const {enforcementMode = 'OFF', etag} = await transport.readFirestore();
    check(['OFF','ENFORCED','UNENFORCED'].includes(enforcementMode), 'mode');
    if (!saved) return {phase:'empty', enforcementMode};
    return {phase:saved.phase, enforcementMode, runId:saved.runId, planDigest:saved.planDigest,
      revisionMatches:saved.revision === digest(etag)};
  }

  const model = {...transport, kind};
  const common = {model, allowedRoot:slot.root, exclusive:true, operator, runId:id, planDigest};
  if (recovering) return runDevFirestore({...common, originalStopped:true}, true);

  const stamp = issued ?? start;
  check(stamp <= start && start - stamp <= 600000, 'stale');
  const [hosting, resources, reports] = await Promise.all([
    cloud.hostingVersion(), transport.read(),
    Promise.all(firestoreAudits.map(window => nativeAuditReport(cloud.readMetrics, window, start))),
  ]);
  const evidence = {operator, issued:stamp, reports, hosting};
  const plan = firestorePreview({...evidence, resources});
  check(clock() >= start && clock() - start <= 60000, 'stale');
  if (action === 'preflight') {
    return {project:target.project, hosting, issued:stamp, planDigest:digest(plan), authorizesLiveChanges:false};
  }
  check(planDigest === digest(plan), 'plan');
  gate = controls({deadline, clock, report});
  try {
    report({event:'PREPARED', runId:id, planDigest});
    const result = await runDevFirestore({...common, evidence, plan, signal:gate.signal,
      verifyOperations:() => gate.wait()}, false);
    check(await cloud.hostingVersion() === firestoreHosting, 'hosting');
    return result;
  } finally {
    gate.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = value => console.log(JSON.stringify(value));
  try {
    report(await firestoreCommand(process.argv.slice(2), {report}));
  } catch (e) {
    const code = /^(firestore-(window|transport|rehearsal)|rehearsal|journal)-[a-z-]+$/.test(e?.message)
      ? e.message : 'firestore-window-unconfirmed';
    report({error:code, inspectBeforeContinuing:true});
    process.exitCode = 1;
  }
}
