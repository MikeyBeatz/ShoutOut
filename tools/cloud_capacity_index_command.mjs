// Explicit bridge between a newly verified operator and an unchanged, already
// deployed payload worktree. Neither release can borrow the other's CI proof.
import { resolve, relative, isAbsolute } from 'node:path';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inspectTransitionRelease } from './feed_generation_transition.mjs';
import { capacityManagementBinding, createCapacityManagementPort, capacityOperatorEmail } from './cloud_capacity_management.mjs';
import { capacityWorkManagementPort } from './cloud_capacity_supervision.mjs';
import { executeCapacityIndexSupplement, validateCapacityIndexSupplement } from './cloud_capacity_indexes.mjs';
import { runCapacityProject } from './cloud_capacity_run.mjs';
import { prepareCapacityPreflightRecovery, cleanupCapacityStoppedPreflight } from './cloud_capacity_preflight_recovery.mjs';
import { verifyCapacityServerArtifact } from './cloud_capacity_deployment.mjs';
import { requireCapacity as check } from './cloud_capacity_core.mjs';
import { readCapacityCheckpoint as read, writeCapacityCheckpoint as write, runnerDigest as hash } from './cloud_capacity_runner.mjs';

export function parseCapacityIndexCommand(argv) {
  const [action, ...args] = argv, options = {};
  check(['indexes', 'run', 'resume-preflight', 'cleanup-preflight', 'cleanup-owned'].includes(action) && args.length === 14, 'capacity-index-command-usage');
  for (let i = 0; i < args.length; i += 2) {
    check(['--project', '--project-number', '--payload-root', '--directory', '--payload-ci', '--ci-run', '--approved-digest'].includes(args[i]) &&
      !Object.hasOwn(options, args[i]) && typeof args[i + 1] === 'string' && !args[i + 1].startsWith('--'), 'capacity-index-command-option');
    options[args[i]] = args[i + 1];
  }
  check(options['--project'] === 'shoutout-capacity-20261201' && options['--project-number'] === '256947301604' &&
    /^\d+$/.test(options['--ci-run'] ?? '') && /^\d+$/.test(options['--payload-ci'] ?? '') &&
    /^[a-f0-9]{64}$/.test(options['--approved-digest'] ?? '') && options['--payload-root'] && options['--directory'], 'capacity-index-command-target');
  const root = resolve(options['--payload-root']), directory = resolve(options['--directory']), inside = relative(resolve(root, 'build'), directory);
  check(inside && !inside.startsWith('..') && !isAbsolute(inside), 'capacity-index-command-private-directory');
  return { action, options, root, directory };
}

export async function capacityIndexCommand(argv) {
  const { action, options, root, directory } = parseCapacityIndexCommand(argv), file = name => resolve(directory, name + '.json');
  const operator = inspectTransitionRelease(options); capacityManagementBinding(operator);
  const { inspectTransitionRelease: inspectPayload } = await import(pathToFileURL(resolve(root, 'tools/feed_generation_transition.mjs')));
  const payload = inspectPayload({ '--ci-run': options['--payload-ci'] }), binding = capacityManagementBinding(payload);
  const base = read(file('plan')), original = read(file('original-release')), proposal = read(file('index-supplement-proposal')),
    installation = read(file('installation'));
  const profile = validateCapacityIndexSupplement(proposal, base, options['--approved-digest']);
  check(payload.commit === proposal.payloadSource && original.binding.digest === binding.digest && base.bindingDigest === binding.digest &&
    installation.planDigest === base.digest && installation.phase === 'installed-not-deployed' &&
    installation.private.database.uid === proposal.originalDatabase.uid && installation.private.database.createTime === proposal.originalDatabase.createTime,
    'capacity-index-command-original-release');
  write(file(['indexes', 'run'].includes(action) ? 'operator-index-proof' : 'operator-preflight-proof'), { operatorSource: operator.commit, operatorCiRun: options['--ci-run'], operatorCiDigest: hash(operator.ci),
    payloadSource: payload.commit, payloadCiRun: options['--payload-ci'], payloadCiDigest: hash(payload.ci),
    supplementDigest: proposal.digest, basePlanDigest: base.digest, checkedAt: new Date().toISOString() });
  const preflight = action.includes('preflight') || action === 'cleanup-owned';
  const port = createCapacityManagementPort(binding, file('management'), { operatorEmail: capacityOperatorEmail(),
    ...(preflight ? { cleanupFinancing: { manifestDigest: read(file('manifest')).digest,
      escrowFile: file('cleanup-escrow'), bankFile: file('bank') } } : {}) });
  try {
    if (action === 'indexes') return await executeCapacityIndexSupplement(proposal, base, capacityWorkManagementPort(port), {
      approvedDigest: options['--approved-digest'],
      load: () => { try { return read(file('index-supplement')); } catch (error) { if (error.code === 'ENOENT') return null; throw error; } },
      save: value => write(file('index-supplement'), value),
    });
    const catalogs = Object.fromEntries(readdirSync(resolve(directory, 'catalogs')).filter(name => /^capacity-skus-[A-F0-9-]+-CZK\.json$/.test(name))
      .map(name => { const catalog = JSON.parse(readFileSync(resolve(directory, 'catalogs', name), 'utf8')); return [catalog.service?.serviceId, catalog]; }));
    if (action.includes('preflight') || action === 'cleanup-owned') {
      const manifest = read(file('manifest')), artifact = read(file('artifact'));
      verifyCapacityServerArtifact(root, artifact, payload);
      if (action.startsWith('cleanup')) return await cleanupCapacityStoppedPreflight(manifest, installation, port, directory, { imported: action === 'cleanup-owned' });
      const recovery = await prepareCapacityPreflightRecovery(manifest, artifact, installation, profile, port, directory);
      return await runCapacityProject(root, payload, binding, base, directory, port, catalogs,
        { preflightRecovery: recovery.proof, recoveryReadiness: recovery.readiness });
    }
    return await runCapacityProject(root, payload, binding, base, directory, port, catalogs);
  } finally { port.close(); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  capacityIndexCommand(process.argv.slice(2)).then(result => console.log(JSON.stringify(result))).catch(error => {
    console.error(JSON.stringify({ error: /^capacity-[a-z0-9-]+$/.test(error.message ?? '') ? error.message : 'capacity-index-command-failed' }));
    process.exitCode = 1;
  });
}
