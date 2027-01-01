// PC-only retirement of the reviewed timestamp stop. No activation,
// restoration, shell credentials, arbitrary paths or configuration writes.
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {target} from './registration_protection_state.mjs';
import {verifyDrillSource} from './registration_native_release.mjs';
import {openNativeCloud} from './registration_native_cloud.mjs';
import {openNativeStore, archiveClosedNativeStore} from './registration_native_store.mjs';
import {cleanupNativeRecovery} from './registration_native_cleanup.mjs';

const script = fileURLToPath(import.meta.url);
const root = dirname(dirname(script));
function check(ok) {
  if (!ok) throw Error('native-retirement-unconfirmed');
}

export async function retireTriggerStop(args, {
  verify = verifyDrillSource, openStore = openNativeStore, openCloud = openNativeCloud,
  archive = archiveClosedNativeStore,
} = {}) {
  const [action, project, source, ci, run, hash, ...flags] = args;
  const preview = action === 'check';
  check(project === '--project=' + target.project && (preview ? !flags.length :
    action === 'retire' && flags.length === 3 && flags[0] === '--exclusive' &&
    flags[1] === '--original-stopped' && flags[2] === '--apply'));
  const sourceCommit = /^--source-commit=([a-f0-9]{40})$/.exec(source)?.[1];
  const ciRun = /^--ci-run=([1-9]\d{0,19})$/.exec(ci)?.[1];
  const runId = /^--run-id=([a-f0-9]{32})$/.exec(run)?.[1];
  const checksum = /^--checksum=([a-f0-9]{64})$/.exec(hash)?.[1];
  check(sourceCommit && ciRun && runId && checksum);
  verify({root, sourceCommit, ciRun});
  const primary = openStore(root);
  let result;
  try {
    const {cloud, modes, recoverySend:send, review} = await openCloud({
      recoveryOnly:true, authorizeChange:() => false,
      recovery:{mode:'cleanup', shell:false, rehearsal:false, runId, checksum, primary},
    });
    check(review && review.checksum === checksum && review.runId === runId);
    result = await cleanupNativeRecovery({send, cloud, modes, runId, checksum, review, preview});
    if (preview) return {action, project:target.project, ...result};
    check(result.clean === true && await review.verify() === true);
  } finally { primary.close(); }
  check(archive(root, {runId, checksum}).archived === true);
  return {action, project:target.project, ...result, archived:true};
}

if (process.argv[1] && resolve(process.argv[1]) === script) {
  try {
    console.log(JSON.stringify(await retireTriggerStop(process.argv.slice(2))));
  } catch (error) {
    const code = /^native-[a-z-]+$/.test(error?.message) ? error.message : 'native-retirement-unconfirmed';
    console.error(JSON.stringify({error:code, doNotStart:true}));
    process.exitCode = 1;
  }
}
