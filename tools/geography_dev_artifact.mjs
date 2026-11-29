// Reproducible materialization only; deployments are explicit and name-filtered.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { prepareFunctionArtifact } from './function_artifact.mjs';
import { archiveWebConfig } from './web_environment.mjs';
import { geographyDevDeploymentPhase } from '../functions/geography_configuration.js';
import { geographyContentFunctions, geographyAccountFunctions, geographyNewFunctions, geographyProject as project } from './geography_dev_release.mjs';
import { canonical } from '../functions/feed_block_index.js';
export const geographyBytesHash = bytes => createHash('sha256').update(bytes).digest('hex');
export const geographyArtifactEnvironment = (phase, account) => `SHOUTOUT_ARCHIVE_RELEASE_PHASE=active\nSHOUTOUT_MODERATION_QUEUE_PHASE=active\nSHOUTOUT_BUSINESS_LOGO_PHASE=active\nSHOUTOUT_GEOGRAPHY_RELEASE_PHASE=${phase}\nSHOUTOUT_GEOGRAPHY_RUNTIME_ACCOUNT=${account}\n`;
export function prepareGeographyDevArtifact(root, phase, runtimeAccount) {
  if (!['compatibility', 'active', 'rollback'].includes(phase) ||
      !(phase === geographyDevDeploymentPhase || geographyDevDeploymentPhase === 'active' && phase === 'rollback')) throw Error('geography-artifact-committed-phase-required');
  if (!/^\d+-compute@developer\.gserviceaccount\.com$/.test(runtimeAccount ?? '') &&
      !/^[a-z][a-z0-9-]{4,28}@shoutout-dev-46c81\.iam\.gserviceaccount\.com$/.test(runtimeAccount ?? '')) throw Error('geography-artifact-existing-account-required');
  const target = resolve(root, `build/geography-release-${phase}`); mkdirSync(target, { recursive: true });
  const config = archiveWebConfig(JSON.parse(readFileSync(resolve(root, 'config/dev.json'), 'utf8')), 'active');
  if (!config.serverBusinessLogo || !config.serverModerationQueue) throw Error('geography-artifact-preserve-client-gates');
  const configPath = resolve(target, 'app-config.json'); writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n');
  const definitions = phase === 'compatibility' ? [
    ['content', 'content.js', geographyContentFunctions, 'default'], ['accounts', 'account_deletion_dev.js', geographyAccountFunctions, 'default'],
  ] : [['content', 'content.js', ['cleanupOperationReceipts'], 'default'], ['geography', 'geography_host.js', geographyNewFunctions, 'geography']];
  const groups = {}, effectivePhase = phase === 'rollback' ? 'compatibility' : phase;
  for (const [key, entry, names, codebase] of definitions) {
    const artifact = prepareFunctionArtifact(root, `functions-geography-${phase}-${key}`, entry), env = `.env.${project}`;
    writeFileSync(resolve(artifact.target, env), geographyArtifactEnvironment(effectivePhase, runtimeAccount));
    const deployConfig = resolve(target, `${key}.firebase.json`);
    writeFileSync(deployConfig, JSON.stringify({ functions: { source: artifact.target, codebase } }, null, 2) + '\n');
    groups[key] = { source: artifact.target, names, codebase, deployConfig, hashes: Object.fromEntries([...artifact.files, 'package.json', 'package-lock.json', env]
      .map(name => [name, geographyBytesHash(readFileSync(resolve(artifact.target, name)))])) };
  }
  const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }).trim();
  const manifest = { kind: 'geography-dev-release', projectId: project, phase, effectivePhase, runtimeAccount,
    sourceCommit: git(['rev-parse', 'HEAD']), dirty: git(['status', '--porcelain', '--untracked-files=all']) !== '',
    configSha256: geographyBytesHash(readFileSync(configPath)), functions: groups };
  writeFileSync(resolve(target, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  return { target, config: configPath, manifest };
}
export function assertGeographyArtifact(root, manifest) {
  if (!manifest || manifest.dirty || canonical(prepareGeographyDevArtifact(root, manifest.phase, manifest.runtimeAccount).manifest) !== canonical(manifest)) throw Error('geography-artifact-source-drift');
}
export function assertGeographyCompatibilityArtifact(root, manifest, compatibilityCommit, runtimeAccount) {
  const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true });
  if (!/^[a-f0-9]{40}$/.test(compatibilityCommit ?? '') || manifest?.sourceCommit !== compatibilityCommit || manifest.dirty || manifest.phase !== 'compatibility' ||
      manifest.effectivePhase !== 'compatibility' || manifest.projectId !== project || manifest.runtimeAccount !== runtimeAccount) throw Error('geography-compatible-artifact-required');
  const changes = git(['diff', '--name-only', compatibilityCommit, 'HEAD', '--', '.', ':!docs/**']).trim().split('\n').filter(Boolean);
  if (changes.some(name => name !== 'functions/geography_configuration.js')) throw Error('geography-compatible-source-drift');
  const old = git(['show', `${compatibilityCommit}:functions/geography_configuration.js`]);
  if (!old.includes("geographyDevDeploymentPhase = 'compatibility'")) throw Error('geography-compatible-phase-required');
  const current = git(['show', 'HEAD:functions/geography_configuration.js']);
  if (current !== old.replace("geographyDevDeploymentPhase = 'compatibility'", "geographyDevDeploymentPhase = 'active'")) throw Error('geography-compatible-phase-only-required');
  const expectedConfig = archiveWebConfig(JSON.parse(readFileSync(resolve(root, 'config/dev.json'), 'utf8')), 'active');
  if (manifest.configSha256 !== geographyBytesHash(JSON.stringify(expectedConfig, null, 2) + '\n') || Object.keys(manifest.functions ?? {}).sort().join(',') !== 'accounts,content') throw Error('geography-compatible-config-drift');
  for (const [key, entry, names] of [['content', 'content.js', geographyContentFunctions], ['accounts', 'account_deletion_dev.js', geographyAccountFunctions]]) {
    const group = manifest.functions[key], artifact = prepareFunctionArtifact(root, `functions-geography-proof-${key}`, entry), env = `.env.${project}`;
    if (group.codebase !== 'default' || canonical(group.names) !== canonical(names)) throw Error('geography-compatible-selectors');
    const expected = Object.fromEntries([...artifact.files, 'package.json', 'package-lock.json'].map(name => {
      const bytes = readFileSync(resolve(artifact.target, name));
      const oldBytes = bytes.includes(Buffer.from('\r\n')) ? old.replace(/\r?\n/g, '\r\n') : old;
      return [name, geographyBytesHash(name === 'geography_configuration.js' ? oldBytes : bytes)];
    }));
    expected[env] = geographyBytesHash(geographyArtifactEnvironment('compatibility', runtimeAccount));
    if (canonical(expected) !== canonical(group.hashes)) throw Error('geography-compatible-source-hash-drift');
  }
}
