// Explicit, digest-bound DEV commands. Deployments remain separate Firebase CLI steps.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, relative, isAbsolute, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectTransitionRelease } from './feed_generation_transition.mjs';
import { assertPremiumRelease } from './business_premium_dev.mjs';
import { openIdentityOperator, collectIdentityTransitionPlan } from './business_identity_operator.mjs';
import { collectIdentityCloud, prepareIdentityArtifacts, assertIdentityArtifact, proveIdentityCloud, identityFunctions } from './business_identity_dev_release.mjs';
import { identityTransitionProject as project, identityTransitionHash as hash, buildBusinessIdentityTransitionPlan,
  applyBusinessIdentityTransition, auditBusinessIdentityTransition } from '../functions/business_identity_transition.js';
import { canonical } from '../functions/feed_block_index.js';
const root = resolve(import.meta.dirname, '..');
const local = path => { const result = resolve(root, path ?? ''), inside = relative(root, result);
  if (!inside || inside.startsWith('..') || isAbsolute(inside) || !inside.replaceAll('\\', '/').startsWith('build/')) throw Error('identity-dev-local-build-path-required'); return result; };
export function parseIdentityDevArgs(argv) {
  const [action, ...rest] = argv, options = {};
  if (!['baseline', 'plan', 'artifact', 'verify', 'apply', 'audit', 'activate-control'].includes(action)) throw Error('identity-dev-action-required');
  const allowed = ['--project', '--confirm-project', '--ci-run', '--output', '--baseline', '--plan', '--previous-plan', '--manifest', '--paused-proof', '--phase', '--plan-digest', '--approved-digest'];
  for (let i = 0; i < rest.length; i += 2) {
    if (!allowed.includes(rest[i]) || !rest[i + 1] || rest[i + 1].startsWith('--') || Object.hasOwn(options, rest[i])) throw Error('identity-dev-arguments-invalid');
    options[rest[i]] = rest[i + 1];
  }
  if (options['--project'] !== project || !/^\d+$/.test(options['--ci-run'] ?? '') || !options['--output']) throw Error('identity-dev-target-ci-output-required');
  if (['apply', 'activate-control'].includes(action) && (options['--confirm-project'] !== project || !/^[a-f0-9]{64}$/.test(options['--approved-digest'] ?? ''))) throw Error('identity-dev-explicit-write-confirmation-required');
  if (action === 'artifact' && (!options['--baseline'] || !['paused', 'active', 'rollback'].includes(options['--phase']) || !/^[a-f0-9]{64}$/.test(options['--plan-digest'] ?? ''))) throw Error('identity-dev-artifact-input-required');
  if (action === 'verify' && (!options['--baseline'] || !options['--manifest'])) throw Error('identity-dev-verification-input-required');
  if (['apply', 'audit', 'activate-control'].includes(action) && (!options['--plan'] || !options['--paused-proof'])) throw Error('identity-dev-controlled-plan-required');
  for (const field of ['--output', '--baseline', '--plan', '--previous-plan', '--manifest', '--paused-proof']) if (options[field]) local(options[field]);
  return { action, options };
}
export function assertIdentityPausedProof(value, sourceCommit) {
  const { digest, ...body } = value ?? {};
  const { digest: cloudDigest, ...cloud } = body.after ?? {};
  if (digest !== hash(body) || body.kind !== 'business-identity-deployed-proof' || body.projectId !== project || body.sourceCommit !== sourceCommit ||
      body.phase !== 'paused' || body.rulesVerified !== true || body.drain?.validated !== true || body.after?.projectId !== project || cloudDigest !== hash(cloud) ||
      canonical(body.checked) !== canonical(identityFunctions) || body.httpGuards?.length !== 2 || body.httpGuards.some(g => g.status !== 401)) throw Error('identity-dev-paused-proof-required');
  for (const name of identityFunctions) {
    const f = body.after.functions?.find(f => f.name === name);
    if (f?.state !== 'ACTIVE' || f.env?.SHOUTOUT_BUSINESS_IDENTITY_PHASE !== 'paused' ||
        f.env.SHOUTOUT_BUSINESS_IDENTITY_PLAN_DIGEST !== body.planDigest) throw Error('identity-dev-paused-proof-required');
  }
  if (canonical(body.httpGuards.map(g => g.name).sort()) !== canonical(['correctBusinessIdentity', 'reviewBusinessApplication'])) throw Error('identity-dev-paused-proof-required');
  return value;
}
export async function identityDevMain(argv, { inspectRelease = inspectTransitionRelease, openOperator = openIdentityOperator } = {}) {
  delete process.env.DEBUG;
  const { action, options: o } = parseIdentityDevArgs(argv), proof = inspectRelease(o); assertPremiumRelease(project, proof);
  const read = path => JSON.parse(readFileSync(local(path), 'utf8'));
  const write = value => { const path = local(o['--output']); mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' }); };
  if (action === 'artifact') {
    const before = read(o['--baseline']), result = prepareIdentityArtifacts(root, before, o['--phase'], o['--plan-digest']);
    assertIdentityArtifact(root, result, before, proof, result.digest); write(result);
    return { action, projectId: project, sourceCommit: proof.commit, phase: result.phase, digest: result.digest, selectors: identityFunctions, cloudWrites: 0 };
  }
  const port = await openOperator();
  try {
    if (action === 'baseline') { const result = await collectIdentityCloud(port.call); write(result); return { action, digest: result.digest, functions: result.functions.length, cloudWrites: 0 }; }
    if (action === 'plan') {
      const previous = o['--previous-plan'] ? read(o['--previous-plan']) : null;
      if (previous && (previous.sourceCommit !== proof.commit || previous.principal !== port.principal ||
          canonical(previous) !== canonical(buildBusinessIdentityTransitionPlan(previous)))) throw Error('identity-dev-previous-plan-changed');
      const result = await collectIdentityTransitionPlan(port.db, port.auth, { sourceCommit: proof.commit, principal: port.principal, clock: port.clock, operationKey: previous?.operationKey });
      write(result); return { action, digest: result.digest, sources: result.rows.length, sourceCommit: result.sourceCommit, cloudWrites: 0, authWrites: 0 };
    }
    if (action === 'verify') {
      const before = read(o['--baseline']), manifest = read(o['--manifest']); assertIdentityArtifact(root, manifest, before, proof, manifest.digest);
      const observed = await collectIdentityCloud(port.call);
      const result = await proveIdentityCloud(port.call, before, manifest, { expectedRules: observed.rules });
      const recorded = { ...result, digest: hash(result) }; write(recorded);
      return { action, sourceCommit: result.sourceCommit, phase: result.phase, verified: result.checked, digest: recorded.digest, drain: result.drain.validated, cloudWrites: 0 };
    }
    const plan = read(o['--plan']), paused = assertIdentityPausedProof(read(o['--paused-proof']), proof.commit);
    if (plan.sourceCommit !== proof.commit || plan.principal !== port.principal) throw Error('identity-dev-source-principal-changed');
    const verifyAuthority = async () => {
      const current = inspectRelease(o); assertPremiumRelease(project, current);
      if (current.commit !== plan.sourceCommit) throw Error('identity-dev-current-source-changed');
      const actual = await port.verify(), cloud = await collectIdentityCloud(port.call);
      if (cloud.digest !== paused.after.digest || canonical(cloud) !== canonical(paused.after)) throw Error('identity-dev-paused-deployment-changed');
      return { ...actual, sourceCommit: current.commit };
    };
    const opts = { approvedDigest: action === 'audit' ? plan.digest : o['--approved-digest'], verifyAuthority, clock: port.clock };
    const result = action === 'apply' ? await applyBusinessIdentityTransition(port.db, port.auth, plan, opts) :
      await auditBusinessIdentityTransition(port.db, port.auth, plan, { ...opts, activate: action === 'activate-control' });
    write({ action, sourceCommit: proof.commit, projectId: project, planDigest: plan.digest, result });
    return { action, projectId: project, sourceCommit: proof.commit, planDigest: plan.digest, result, authWrites: 0 };
  } finally { await port.close(); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) identityDevMain(process.argv.slice(2))
  .then(value => console.log(JSON.stringify(value))).catch(error => {
    console.error(JSON.stringify({ error: /^(identity-|business-identity-|feed-transition-|premium-)/.test(error?.message ?? '') ? error.message : 'identity-dev-command-failed',
      note: 'Inspect the existing output and live control before retrying; no automatic replay or cleanup was attempted.' })); process.exitCode = 1;
  });
