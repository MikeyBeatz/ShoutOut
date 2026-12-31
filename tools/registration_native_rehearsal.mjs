// An isolated, one-shot DEV handover with the actual journal, never an audit.
// Reads live configuration. The authenticated settings client cannot dispatch
// PATCH, even if an activation were requested by the shared state machine.
import {randomBytes} from 'node:crypto';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {target, digest} from './registration_protection_state.mjs';
import {openNativeCloud} from './registration_native_cloud.mjs';
import {verifyDrillSource} from './registration_native_release.mjs';
import {openPrivateNativeStore} from './registration_native_recovery.mjs';
import {handoverPreflight, stageNativeHandover} from './registration_native_window.mjs';
import {journalController} from './registration_native_pilot.mjs';

const script = fileURLToPath(import.meta.url);
const repository = dirname(dirname(script));

export async function rehearseHandover(args, {root = repository, open = openNativeCloud,
  verify = verifyDrillSource, clock = Date.now, report = () => {}} = {}) {
  const options = new Set(args);
  const source = args.find(v => /^--source-commit=[0-9a-f]{40}$/.test(v));
  const ci = args.find(v => /^--ci-run=[1-9]\d{0,19}$/.test(v));
  const preflight = args.find(v => /^--preflight=[a-f0-9]{64}$/.test(v));
  if (args.length !== 6 || !source || !ci || !preflight || !options.has('--apply') || !options.has('--exclusive') ||
    !options.has('--project='+target.project)) throw Error('native-rehearsal-arguments');
  const sourceCommit = source.split('=')[1], ciRun = ci.split('=')[1];
  const proof = verify({root, sourceCommit, ciRun});
  if (proof.sourceCommit !== sourceCommit || proof.ciRun !== ciRun) throw Error('native-source-mismatch');
  const runId = randomBytes(16).toString('hex');
  let stop = false;
  const halt = () => { stop = true; };
  const controls = {read:() => ({stop,userSteps:0})};
  const journal = journalController({runId, clock, report, controls, restoring:false});
  const {cloud, modes, operator, recoverySend:send} = await open({recoveryOnly:false,
    authorizeChange:journal.authorizeChange, confirmIntent:journal.confirmIntent, confirmVersion:journal.confirmVersion,
    recovery:{mode:'start', rehearsal:true, shell:false, runId}});
  const {hostingVersion, baseline, proof:current} = await handoverPreflight({
    cloud, modes, operator, recoverySend:send, clock, rehearsal:true});
  if (preflight !== '--preflight=' + current) throw Error('native-preflight-mismatch');
  // This binding is deliberately unusable as a deployment/Hosting proof.
  const rehearsal = {sourceCommit, ciRun, hostingVersion, rehearsal:true};
  const release = async () => {
    if (await cloud.hostingVersion() !== hostingVersion) throw Error('native-channel-changed');
    return {...rehearsal, artifactDigest:digest(rehearsal), configDigest:digest({rehearsal})};
  };
  if (await cloud.verifyOperator() !== operator) throw Error('native-owner-required');
  const raw = await openPrivateNativeStore({send, cloud, operator, root, runId, restoring:false, rehearsal:true});
  const signals = ['SIGINT','SIGTERM','SIGHUP'];
  try {
    for (const signal of signals) process.on(signal,halt);
    report({event:'rehearsal',runId,sourceCommit,ciRun});
    const result = await stageNativeHandover({runId, clock, live:true, rehearsal:true, preflightBaseline:baseline,
      store:journal.attach(raw), release, cloud, modes, control:controls.read});
    const {record, checksum} = raw.load();
    if (record.rehearsal !== true || record.runId !== runId || digest(record) !== checksum) {
      throw Error('native-rehearsal-mismatch');
    }
    const ready = result.staged && !stop && record.sequence === 7 &&
      !record.pending && record.unconfirmed === null && record.attempted.length === 3;
    return {project:target.project, rehearsal:true, runId, checksum, sequence:record.sequence,
      ready, reason:stop ? 'operator-stop' : result.reason, elapsedMs:result.elapsedMs};
  } finally {
    for (const signal of signals) process.off(signal,halt);
    raw.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === script) {
  try {
    const result = await rehearseHandover(process.argv.slice(2), {report:entry=>console.log(JSON.stringify(entry))});
    console.log(JSON.stringify(result));
    if (!result.ready) process.exitCode = 1;
  } catch (error) {
    const code = /^native-[a-z-]+$/.test(error?.message) ? error.message : 'native-rehearsal-unconfirmed';
    console.error(JSON.stringify({error:code, doNotRestart:true}));
    process.exitCode = 1;
  }
}
