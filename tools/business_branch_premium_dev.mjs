// Explicit DEV artifact preparation and read-only pilot evidence. No deploy/data writes.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { canonical } from '../functions/feed_block_index.js';
import { branchPremiumState } from '../functions/business_branch_premium.js';
import { prepareFunctionArtifact } from './function_artifact.mjs';
import { premiumProject, branchPremiumFunctions, premiumEnvironment, assertPremiumRelease } from './business_premium_dev.mjs';
import { branchPremiumRulesCandidate } from './rules/business_branch_premium_candidate.mjs';
import { promoHash } from './business_promo_dev.mjs';
const phases = ['compatibility', 'active', 'rollback'];
const hash = value => createHash('sha256').update(value).digest('hex');
export const branchPremiumPilot = Object.freeze({ userId: 'it_business', paidLocationId: 'FGwMsiWW2UQYtopY7Hau', freeLocationId: 'initial', maxNewShouts: 2 });
export function branchPremiumEnvironment(env, phase) {
  if (!phases.includes(phase) || env?.SHOUTOUT_BUSINESS_PREMIUM_PHASE !== 'active') throw Error('branch-premium-active-parent-required');
  return premiumEnvironment(env, 'active').split('\n').filter(line => line && !line.startsWith('SHOUTOUT_BUSINESS_BRANCH_PREMIUM_PHASE='))
    .concat(`SHOUTOUT_BUSINESS_BRANCH_PREMIUM_PHASE=${phase}`, '').join('\n');
}
export function validateBranchCloudSnapshot(snapshot) {
  const { digest, ...body } = snapshot ?? {};
  if (body.projectId !== premiumProject || digest !== promoHash(body) || !Array.isArray(body.functions) ||
      branchPremiumFunctions.some(name => body.functions.filter(f => f.name === name).length !== 1)) throw Error('branch-premium-invalid-snapshot');
  for (const f of body.functions.filter(f => branchPremiumFunctions.includes(f.name))) {
    if (f.state !== 'ACTIVE' || f.runtime !== 'nodejs22' || f.cpu !== '1' || f.min !== 0 || f.max !== 1 ||
        f.concurrency !== 1 || f.timeout !== 15 || !['256Mi', '256MiB', '256M'].includes(f.memory) || !f.iamSha256)
      throw Error('branch-premium-existing-profile-drift');
    branchPremiumEnvironment(f.env, 'compatibility');
  }
}
export function prepareBranchPremiumArtifacts(root, snapshot, phase) {
  validateBranchCloudSnapshot(snapshot);
  if (!phases.includes(phase)) throw Error('branch-premium-invalid-phase');
  const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }).trim();
  const target = resolve(root, `build/business-branch-premium-release-${phase}`); mkdirSync(target, { recursive: true });
  const groups = {};
  for (const name of branchPremiumFunctions) {
    const old = snapshot.functions.find(f => f.name === name);
    const artifact = prepareFunctionArtifact(root, `functions-branch-premium-${phase}-${name.toLowerCase()}`, 'content.js');
    const envName = `.env.${premiumProject}`;
    writeFileSync(resolve(artifact.target, envName), branchPremiumEnvironment(old.env, phase));
    const deployConfig = resolve(target, `${name}.firebase.json`);
    writeFileSync(deployConfig, JSON.stringify({ functions: { source: artifact.target, codebase: 'default' } }, null, 2) + '\n');
    groups[name] = { source: artifact.target, deployConfig, names: [name], hashes: Object.fromEntries([...artifact.files, 'package.json', 'package-lock.json', envName]
      .map(file => [file, hash(readFileSync(resolve(artifact.target, file)))])) };
  }
  const rules = branchPremiumRulesCandidate(JSON.parse(readFileSync(resolve(root, 'config/dev.json'), 'utf8')), readFileSync(resolve(root, 'firestore.rules'), 'utf8'));
  const rulesPath = resolve(target, 'firestore.rules'); writeFileSync(rulesPath, rules);
  const rulesConfig = resolve(target, 'rules.firebase.json'); writeFileSync(rulesConfig, JSON.stringify({ firestore: { rules: rulesPath } }, null, 2));
  const value = { kind: 'business-branch-premium-dev', projectId: premiumProject, phase, sourceCommit: git(['rev-parse', 'HEAD']),
    dirty: git(['status', '--porcelain', '--untracked-files=all']) !== '', snapshotDigest: snapshot.digest, functions: groups,
    rulesPath, rulesConfig, rulesSha256: hash(rules) };
  const manifest = { ...value, digest: promoHash(value) };
  writeFileSync(resolve(target, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n'); return manifest;
}
export function assertBranchPremiumArtifact(root, manifest, before, proof, approvedDigest) {
  assertPremiumRelease(premiumProject, proof);
  const { digest, ...body } = manifest ?? {};
  if (digest !== approvedDigest || digest !== promoHash(body) || body.dirty || body.sourceCommit !== proof.commit ||
      canonical(manifest) !== canonical(prepareBranchPremiumArtifacts(root, before, body.phase))) throw Error('branch-premium-artifact-drift');
}
// Small, bounded inventory. Project checked before the first database read; no Auth or secrets API.
export async function readBranchPremiumPreflight(db) {
  if (db.projectId !== premiumProject) throw Error('branch-premium-dev-database-required');
  const profiles = await db.collection('businessProfiles').limit(51).get();
  if (profiles.size > 50) throw Error('branch-premium-inventory-budget');
  const rows = [];
  for (const profile of profiles.docs) {
    const legacy = await profile.ref.collection('entitlements').doc('premium').get();
    if (legacy.exists && legacy.get('active') !== false) throw Error('branch-premium-original-grant-needs-decision');
    const branches = await profile.ref.collection('locations').limit(51).get();
    if (branches.size > 50 || rows.reduce((n, r) => n + r.branches.length, 0) + branches.size > 50) throw Error('branch-premium-inventory-budget');
    const values = [];
    for (const branch of branches.docs) {
      const entitlement = await branch.ref.collection('entitlements').doc('premium').get();
      const state = branchPremiumState(entitlement.data(), profile.id, branch.id, profile.createTime, branch.createTime);
      if (state.active) throw Error('branch-premium-original-grant-needs-decision');
      values.push({ id: branch.id, createTime: branch.createTime.toDate().toISOString(), active: branch.get('active'), deleted: branch.get('deleted'), revision: state.revision });
    }
    rows.push({ id: profile.id, status: profile.get('status'), createTime: profile.createTime.toDate().toISOString(),
      legacyDigest: legacy.exists ? promoHash(legacy.data()) : null, branches: values });
  }
  const target = rows.find(row => row.id === branchPremiumPilot.userId);
  if (target?.status !== 'active' || [branchPremiumPilot.freeLocationId, branchPremiumPilot.paidLocationId].some(id =>
    !target.branches.some(b => b.id === id && b.active === true && b.deleted === false && b.revision === 0))) throw Error('branch-premium-pilot-parents-unavailable');
  const [role, marker, deletion, rate] = await db.getAll(db.doc('accountRoles/it_business'), db.doc('publicProfiles/it_business'),
    db.doc('accountDeletionRequests/it_business'), db.doc('rateLimits/it_business/actions/shout'));
  if (role.get('role') !== 'business' || role.get('level') !== 2 || role.get('accountStatus') === 'deleted' ||
      marker.get('accountStatus') === 'deleted' || deletion.exists) throw Error('branch-premium-pilot-account-unavailable');
  return { projectId: premiumProject, checkedAt: new Date().toISOString(), profiles: rows,
    rateDigest: rate.exists ? promoHash(rate.data()) : null, writes: 0 };
}
export function prepareBranchPremiumPilot(preflight, sourceCommit, clientReady = false) {
  if (!clientReady || preflight.projectId !== premiumProject || preflight.writes !== 0 || !/^[a-f0-9]{40}$/.test(sourceCommit) ||
      !Number.isFinite(Date.parse(preflight.checkedAt)) || Math.abs(Date.now() - Date.parse(preflight.checkedAt)) > 300000)
    throw Error('branch-premium-fresh-client-preflight-required');
  const parents = preflight.profiles.find(row => row.id === branchPremiumPilot.userId);
  if (!parents || [branchPremiumPilot.freeLocationId, branchPremiumPilot.paidLocationId].some(id =>
    !parents.branches.some(b => b.id === id && b.active === true && b.deleted === false && b.revision === 0))) throw Error('branch-premium-pilot-parents-unavailable');
  const value = { kind: 'business-branch-premium-pilot', projectId: premiumProject, sourceCommit, ...branchPremiumPilot,
    parentsDigest: promoHash(parents), suffix: sourceCommit.slice(0, 7), minimumIntervalMs: 120000,
    freeDurationMinutes: 2880, paidDurationMinutes: 4320, writes: 0 };
  return { ...value, digest: promoHash(value) };
}
export function verifyBranchPremiumPilotShouts(plan, shouts) {
  const { digest, ...body } = plan ?? {};
  if (digest !== promoHash(body) || body.kind !== 'business-branch-premium-pilot' || body.projectId !== premiumProject ||
      Object.entries(branchPremiumPilot).some(([k, v]) => body[k] !== v) || shouts.length !== 2 || new Set(shouts.map(s => s.id)).size !== 2)
    throw Error('branch-premium-pilot-scope');
  const sorted = [...shouts].sort((a, b) => a.createdAt - b.createdAt);
  for (const [index, shout] of sorted.entries()) {
    if (shout.authorId !== body.userId || shout.title !== `MVP branch ${index === 0 ? 'A' : 'B'} ${body.suffix}` ||
        shout.businessLocationId !== (index === 0 ? body.freeLocationId : body.paidLocationId) ||
        (shout.businessHighlighted === true) !== (index === 1) || (shout.businessSpotlight === true) !== (index === 1) ||
        !Number.isSafeInteger(shout.createdAt) || !Number.isSafeInteger(shout.expiresAt) ||
        shout.expiresAt - shout.createdAt !== (index === 0 ? 2880 : 4320) * 60000) throw Error('branch-premium-pilot-publication-mismatch');
  }
  if (sorted[1].createdAt - sorted[0].createdAt < 120000) throw Error('branch-premium-pilot-interval');
  return { verified: 2, ids: sorted.map(s => s.id), writes: 0 };
}
