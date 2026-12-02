// Explicit local/operator entry point. No project aliases or implicit apply.
import { resolve, relative, isAbsolute } from 'node:path';
import { existsSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { capacityProjectId as p, capacityReleasePhase } from '../functions/capacity_profile.js';
import { capacityManagementBinding, createCapacityManagementPort, capacityOperatorEmail } from './cloud_capacity_management.mjs';
import { inspectTransitionRelease } from './feed_generation_transition.mjs';
import { planCapacityCloudInstallation, executeCapacityCloudInstallation } from './cloud_capacity_installation.mjs';
import { reconcileCapacityInstallation } from './cloud_capacity_recovery.mjs';
import { prepareCapacityServerArtifact } from './cloud_capacity_deployment.mjs';
import { deployCapacityFunctions } from './cloud_capacity_deploy_run.mjs';
import { capacityBuildPriceProof, createCapacityBuildBudget } from './cloud_capacity_build_cost.mjs';
import { capacityWorkManagementPort } from './cloud_capacity_supervision.mjs';
import { capacityProjectNumber as n, liveCapacityBounds, prepareCapacityCleanupEscrow } from './cloud_capacity_live.mjs';
import { createCapacityManifest, requireCapacity as check, CapacityBank, validateCapacityManifest } from './cloud_capacity_core.mjs';
import { createCapacityWriteRegistry } from './cloud_capacity_registry.mjs';
import { teardownCapacityProject } from './cloud_capacity_teardown.mjs';
import { runCapacityProject } from './cloud_capacity_run.mjs';
import { financeCapacityBootstrap } from './cloud_capacity_financing.mjs';
import { writeCapacityCheckpoint, readCapacityCheckpoint } from './cloud_capacity_runner.mjs';

const root = resolve(import.meta.dirname, '..');
export function parseCapacityCommand(argv) {
  const [action, ...args] = argv, options = {};
  check(['plan', 'install', 'recover', 'status', 'artifact', 'stop', 'deploy', 'cleanup', 'run'].includes(action) && args.length % 2 === 0, 'capacity-command-usage');
  for (let i = 0; i < args.length; i += 2) {
    check(['--project', '--project-number', '--ci-run', '--directory', '--approved-digest', '--build-catalog', '--catalog-directory'].includes(args[i]) &&
      !Object.hasOwn(options, args[i]) && typeof args[i + 1] === 'string' && !args[i + 1].startsWith('--'), 'capacity-command-option');
    options[args[i]] = args[i + 1];
  }
  check(options['--project'] === p && options['--project-number'] === n && options['--directory'], 'capacity-command-explicit-target');
  const directory = resolve(root, options['--directory']), inside = relative(resolve(root, 'build'), directory);
  check(inside && !inside.startsWith('..') && !isAbsolute(inside), 'capacity-command-private-build-directory');
  if (!['status', 'stop'].includes(action)) check(/^\d+$/.test(options['--ci-run'] ?? ''), 'capacity-command-exact-ci-required');
  if (['install', 'recover', 'deploy', 'cleanup', 'run'].includes(action)) check(/^[a-f0-9]{64}$/.test(options['--approved-digest'] ?? ''), 'capacity-command-plan-digest-required');
  if (action === 'deploy') {
    const catalog = resolve(root, options['--build-catalog'] ?? ''), inside = relative(resolve(root, 'build'), catalog);
    check(options['--build-catalog'] && inside && !inside.startsWith('..') && !isAbsolute(inside), 'capacity-command-private-build-catalog-required');
  }
  if (action === 'run') {
    const catalogs = resolve(root, options['--catalog-directory'] ?? ''), inside = relative(resolve(root, 'build'), catalogs);
    check(options['--catalog-directory'] && inside && !inside.startsWith('..') && !isAbsolute(inside), 'capacity-command-private-catalog-directory-required');
  }
  return { action, options, directory };
}

export async function capacityCommand(argv, dependencies = {}) {
  const releasePhase = dependencies.releasePhase ?? capacityReleasePhase;
  check(releasePhase === 'off' || releasePhase === capacityReleasePhase, 'capacity-command-release-escalation');
  const { action, options, directory } = parseCapacityCommand(argv), file = name => resolve(directory, name + '.json');
  if (action === 'stop') {
    check(existsSync(file('plan')), 'capacity-command-owned-directory-required');
    const plan = readCapacityCheckpoint(file('plan'));
    check(plan.projectId === p && plan.projectNumber === n, 'capacity-command-plan-target-mismatch');
    writeFileSync(resolve(directory, 'STOP'), 'STOP\n'); return { action, projectId: p, stopRequested: true, cloudWrites: 0 };
  }
  if (action === 'status') {
    check(existsSync(file('plan')), 'capacity-command-owned-directory-required');
    const plan = readCapacityCheckpoint(file('plan')), state = existsSync(file('installation')) ? readCapacityCheckpoint(file('installation')) : null;
    check(plan.projectId === p && plan.projectNumber === n, 'capacity-command-plan-target-mismatch');
    return { action, projectId: p, projectNumber: n, source: plan.source, planDigest: plan.digest,
      installationPhase: state?.phase ?? 'not-started', pendingPhase: state?.pending ?? null,
      stopRequested: existsSync(resolve(directory, 'STOP')), sourcePhase: capacityReleasePhase, cloudWrites: 0 };
  }
  // Refuse an off-source live install before OAuth/CLI account lookup. The
  // read-only recovery command can still reconcile an already owned operation.
  if (['install', 'deploy', 'cleanup', 'run'].includes(action)) check(releasePhase === 'active' || dependencies.port, 'capacity-command-release-off');
  const proof = (dependencies.inspectRelease ?? inspectTransitionRelease)(options), binding = capacityManagementBinding(proof);
  const expected = planCapacityCloudInstallation(binding);
  mkdirSync(directory, { recursive: true });
  if (action === 'plan') {
    if (existsSync(file('plan'))) check(readCapacityCheckpoint(file('plan')).digest === expected.digest, 'capacity-command-existing-plan-changed');
    else writeCapacityCheckpoint(file('plan'), expected);
    return { action, projectId: p, projectNumber: n, source: expected.source, planDigest: expected.digest,
      indexCount: expected.indexes.indexes.length, fieldCount: expected.indexes.fieldOverrides.length, cloudWrites: 0 };
  }
  const plan = readCapacityCheckpoint(file('plan'));
  check(plan.digest === expected.digest && (!options['--approved-digest'] || options['--approved-digest'] === plan.digest), 'capacity-command-plan-changed');
  if (action === 'artifact') {
    const installed = readCapacityCheckpoint(file('installation'));
    check(installed.phase === 'installed-not-deployed' && installed.planDigest === plan.digest, 'capacity-command-installation-required');
    const manifest = createCapacityManifest({ source: proof.commit, sessions: 100, projectNumber: n, appId: installed.private.appId,
      bounds: liveCapacityBounds(), ci: { ...proof.ci, mode: 'full', url: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/' + options['--ci-run'] } });
    if (existsSync(file('manifest'))) check(readCapacityCheckpoint(file('manifest')).digest === manifest.digest, 'capacity-command-manifest-changed');
    else writeCapacityCheckpoint(file('manifest'), manifest);
    const artifact = (dependencies.prepareArtifact ?? prepareCapacityServerArtifact)(root, proof,
      { appId: manifest.appId, uidPrefix: 'cap_' + manifest.digest.slice(0, 12) + '_' });
    writeCapacityCheckpoint(file('artifact'), artifact);
    return { action, source: proof.commit, manifestDigest: manifest.digest, artifactDigest: artifact.digest, cloudWrites: 0 };
  }
  const port = dependencies.port ?? createCapacityManagementPort(binding, file('management'),
    { operatorEmail: (dependencies.operatorEmail ?? capacityOperatorEmail)(), recoverDeadOwner: action === 'cleanup' });
  const work = capacityWorkManagementPort(port);
  try {
    if (action === 'run') {
      const catalogDir = resolve(root, options['--catalog-directory']);
      const catalogs = Object.fromEntries(readdirSync(catalogDir).filter(name => /^capacity-skus-[A-F0-9-]+-CZK\.json$/.test(name)).map(name => {
        const catalog = JSON.parse(readFileSync(resolve(catalogDir, name), 'utf8')); return [catalog.service?.serviceId, catalog];
      }));
      return await (dependencies.runProject ?? runCapacityProject)(root, proof, binding, plan, directory, port, catalogs);
    }
    if (action === 'cleanup') {
      const installation = readCapacityCheckpoint(file('installation')), settings = readCapacityCheckpoint(file('operator-settings'));
      check(installation.planDigest === plan.digest && installation.source === proof.commit &&
        installation.private?.database && (!installation.pending || installation.steps?.every(step => step.response)) &&
        settings.projectId === p && settings.projectNumber === n &&
        /^billingAccounts\/[A-F0-9-]+$/.test(settings.billingAccountName ?? ''),
        'capacity-command-existing-stage-cleanup-required');
      const manifest = existsSync(file('manifest')) ? validateCapacityManifest(readCapacityCheckpoint(file('manifest')), proof.commit) :
        createCapacityManifest({ source: proof.commit, sessions: 100, projectNumber: n, appId: installation.private.appId ?? null,
          bounds: liveCapacityBounds(), ci: { ...proof.ci, mode: 'full', url: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/' + options['--ci-run'] } });
      if (!existsSync(file('manifest'))) writeCapacityCheckpoint(file('manifest'), manifest);
      const newBank = !existsSync(file('bank'));
      const bank = new CapacityBank(manifest, file('bank'), { recoverDeadOwner: true });
      let escrow;
      try {
        escrow = prepareCapacityCleanupEscrow(manifest, bank, file('cleanup-escrow'), { recoverDeadOwner: true });
        if (newBank) financeCapacityBootstrap(bank, port.history());
        bank.stop('operator-cleanup');
        const ownership = createCapacityWriteRegistry(manifest, file('ownership')).snapshot();
        const deployment = existsSync(file('deployment')) ? readCapacityCheckpoint(file('deployment')) : null;
        const result = await (dependencies.teardownProject ?? teardownCapacityProject)(manifest, { directory, installation, ownership,
          port, escrow, billingAccountName: settings.billingAccountName, sourceMd5: deployment?.zipMd5 ?? null,
          cohort: existsSync(file('cohort')) ? readCapacityCheckpoint(file('cohort')) : null });
        check(result.complete === true && result.manifestDigest === manifest.digest, 'capacity-command-cleanup-incomplete');
        escrow.finish(); return { action, ...result };
      } finally { escrow?.close(); bank.close(); }
    }
    if (action === 'deploy') {
      const artifact = readCapacityCheckpoint(file('artifact'));
      const prices = capacityBuildPriceProof(JSON.parse(readFileSync(resolve(root, options['--build-catalog']), 'utf8')));
      const budget = createCapacityBuildBudget(proof.commit, prices, file('build-cost'));
      const result = await (dependencies.deployFunctions ?? deployCapacityFunctions)(root, artifact, proof, work, file('deployment'), {
        beforeCreate: name => budget.beforeCreate(name),
        onFunction: async fn => {
          const build = fn.buildConfig?.build;
          check(work.resources().builds.includes(build), 'capacity-command-owned-build-proof-required');
          const reply = await work.request({ id: 'build-cost/' + work.summary().requests, api: 'builds', path: '/v1/' + build });
          check(reply.status === 200, 'capacity-command-build-observation-required');
          budget.observe(fn.name.split('/').at(-1), reply.data, work.resources().builds);
        },
      });
      check(budget.summary().measuredStageAllowed, 'capacity-command-build-allowance-not-ready');
      return { action, ...result, buildCost: budget.summary() };
    }
    const persistence = { save: value => writeCapacityCheckpoint(file('installation'), value),
      load: () => existsSync(file('installation')) ? readCapacityCheckpoint(file('installation')) : null };
    if (action === 'recover') return { action, ...(await reconcileCapacityInstallation(plan, binding, work, persistence)) };
    return { action, ...(await executeCapacityCloudInstallation(plan, binding, work,
      { ...persistence, operatorEmail: (dependencies.operatorEmail ?? capacityOperatorEmail)() })) };
  } finally { if (!dependencies.port) port.close(); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  capacityCommand(process.argv.slice(2)).then(result => console.log(JSON.stringify(result))).catch(error => {
    console.error(JSON.stringify({ error: /^capacity-[a-z0-9-]+$/.test(error?.message ?? '') ? error.message : 'capacity-command-failed' }));
    process.exitCode = 1;
  });
}
