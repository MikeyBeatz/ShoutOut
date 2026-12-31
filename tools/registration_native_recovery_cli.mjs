// Portable command. No start, release, disk journal or service-mode selection.
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {target} from './registration_protection_state.mjs';
import {inspectNativeRecovery} from './registration_native_recovery.mjs';
import {openNativeCloud} from './registration_native_cloud.mjs';
import {runNativePilot} from './registration_native_pilot.mjs';
import {cleanupNativeRecovery} from './registration_native_cleanup.mjs';
import {handoverPreflight} from './registration_native_window.mjs';

const project = '--project=' + target.project;
const usage = [
  'node tools/registration_native_recovery_cli.mjs preflight '+project+' (--pilot | --rehearsal) [--cloud-shell]',
  'node tools/registration_native_recovery_cli.mjs inspect '+project+' [--cloud-shell] [--rehearsal]',
  'restore | cleanup additionally require --run-id=<id> --checksum=<sha256> --exclusive --original-stopped --apply',
  'Keep the closed receipt until cleanup is verified. Recovery cannot activate a service.',
];
function requireArg(ok) {
  if (!ok) throw Error('native-recovery-arguments');
}

export async function recoveryCommand(args, {openCloud = openNativeCloud, report = () => {}, clock = Date.now} = {}) {
  const [action,...rest] = args;
  if (action === '--help' && !rest.length) return {usage};
  const mutating = action === 'restore' || action === 'cleanup';
  const preflight = action === 'preflight';
  requireArg(mutating || action === 'inspect' || preflight);
  const flags = new Set(rest);
  requireArg(flags.size === rest.length && flags.delete(project));
  const shell = flags.delete('--cloud-shell'), rehearsal = flags.delete('--rehearsal');
  if (preflight) requireArg(flags.delete('--pilot') !== rehearsal);
  let runId, checksum;
  if (mutating) {
    requireArg(flags.delete('--apply') && flags.delete('--exclusive') && flags.delete('--original-stopped'));
    const run = [...flags].find(f => /^--run-id=[a-f0-9]{32}$/.test(f));
    const hash = [...flags].find(f => /^--checksum=[a-f0-9]{64}$/.test(f));
    requireArg(run && hash && flags.delete(run) && flags.delete(hash));
    runId = run.split('=')[1];
    checksum = hash.split('=')[1];
  }
  requireArg(!flags.size);
  const label = {action, project:target.project, rehearsal};
  if (action === 'restore') {
    const result = await runNativePilot([action, project,'--private-recovery','--apply','--exclusive',
      '--original-stopped','--run-id='+runId,'--checksum='+checksum],
    {openCloud, privateSession:{shell,rehearsal}, report, clock});
    return {...label,...result};
  }
  const session = await openCloud({recoveryOnly:true, authorizeChange:()=>false,
    recovery:{mode:preflight ? 'inspect' : action, shell, rehearsal, runId, preflight}});
  if (preflight) {
    const {proof} = await handoverPreflight({...session, clock, rehearsal});
    return {...label, proof};
  }
  const {cloud,modes,recoverySend:send} = session;
  if (action === 'inspect') return {...label, ...await inspectNativeRecovery({send,cloud,rehearsal})};
  return {...label, ...await cleanupNativeRecovery({send,cloud,modes,runId,checksum,rehearsal})};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await recoveryCommand(process.argv.slice(2));
    console.log(JSON.stringify(result));
    if (result.action === 'restore' && (!result.closed || !result.protectedStateMatched)) process.exitCode = 1;
  } catch (error) {
    const code = /^native-[a-z-]+$/.test(error?.message) ? error.message : 'native-recovery-unconfirmed';
    console.error(JSON.stringify({error:code, doNotRestart:true}));
    process.exitCode = 1;
  }
}
