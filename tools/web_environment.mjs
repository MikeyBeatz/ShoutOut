import { productionContract, validateProductionWebProfile } from '../functions/production_profile.js';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { archiveDeploymentProfile, archiveDevDeploymentPhase } from '../functions/archive_deployment.js';
import { moderationQueueDeploymentProfile } from '../functions/moderation_queue_deployment.js';
import { businessLogoDeploymentProfile } from '../functions/business_logo_deployment.js';
import { businessPremiumDevWebEnabled, businessBranchPremiumDevWebEnabled } from '../functions/business_premium_deployment.js';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const devProject = 'shoutout-dev-46c81';
export const prodProject = 'shoutout-production-a1b34';
export const presentationSite = prodProject;
export function assertDevelopmentProject(project) {
  if (project !== devProject) throw new Error('Development tools only support shoutout-dev-46c81.');
}
export function archiveWebConfig(config, phase = archiveDevDeploymentPhase) {
  if (config.environment !== 'dev' || config.firebase.projectId !== devProject || config.hostingSite !== devProject ||
      !['capture', 'active', 'rollback'].includes(phase)) throw new Error('archive-web-explicit-dev-profile-required');
  const profile = archiveDeploymentProfile({ GCLOUD_PROJECT: devProject }, phase);
  const result = { ...config, archiveDisclosureEnabled: true, legalVersion: '2026-11-27',
    serverContentLifecycle: profile.reader, serverArchiveIdentity: profile.reader,
    serverModerationQueue: profile.reader && moderationQueueDeploymentProfile({ GCLOUD_PROJECT: devProject }).enabled,
    serverBusinessLogo: profile.reader && businessLogoDeploymentProfile({ GCLOUD_PROJECT: devProject }).clientEnabled,
    serverBusinessPremium: profile.reader && businessPremiumDevWebEnabled,
    serverBusinessBranchPremium: profile.reader && businessPremiumDevWebEnabled && businessBranchPremiumDevWebEnabled };
  validateConfig(result, 'dev'); return result;
}

export function productionWebConfig(config, { phase, planDigest, appCheckSiteKey } = {}) {
  validateConfig(config, 'prod');
  const features = Object.fromEntries(productionContract.features.map(k => [k, !(phase === 'rollback' && productionContract.rollbackDisabledFeatures.includes(k))]));
  const result = { ...config, ...features, runtimeProfile: productionContract.profile, productionReleasePhase: phase,
    productionPlanDigest: planDigest, appCheckSiteKey, legalVersion: productionContract.legalVersion };
  validateConfig(result, 'prod'); return result;
}

export function businessIdentityWebConfig(config, phase = 'off') {
  if (!['off', 'paused', 'active', 'rollback'].includes(phase)) throw new Error('invalid-business-identity-web-phase');
  const result = { ...config, serverBusinessIdentityClaims: ['active', 'rollback'].includes(phase), serverBusinessIdentityCorrections: phase === 'active' };
  validateConfig(result, 'dev'); return result;
}

export function validateConfig(config, environment) {
  if (Object.hasOwn(config, 'serverTechnicalLogs') && typeof config.serverTechnicalLogs !== 'boolean') throw Error('serverTechnicalLogs must be a boolean.');
  if (config.serverTechnicalLogs && (environment !== 'dev' || !config.appCheckSiteKey)) throw Error('Technical logs require a checked DEV App Check profile.');
  if (config.serverNickname !== undefined && typeof config.serverNickname !== 'boolean') throw Error('serverNickname must be a boolean.');
  if (config.serverNickname === true && (environment !== 'dev' || !config.appCheckSiteKey)) throw Error('Nickname authority requires an explicit DEV App Check profile.');
  const registrationPhase = config.registrationProtectionPhase ?? 'off';
  if ((config.registrationRecaptchaPreload !== undefined && typeof config.registrationRecaptchaPreload !== 'boolean') ||
      (config.registrationRecaptchaPreload === true && config.registrationProtectionClient !== true)) {
    throw Error('invalid-registration-preload');
  }
  if (!['off', 'compatible', 'observe'].includes(registrationPhase) ||
      config.registrationProtectionClient !== undefined && typeof config.registrationProtectionClient !== 'boolean' ||
      (config.registrationProtectionClient === true) !== (registrationPhase !== 'off') ||
      config.registrationProtectionClient === true && (environment !== 'dev' || !config.appCheckSiteKey)) throw Error('invalid-registration-protection-profile');
  const productionManaged = validateProductionWebProfile(config);
  const managedEnvironment = environment === 'dev' || productionManaged;
  const archiveDisclosure = config.archiveDisclosureEnabled === undefined ? false : config.archiveDisclosureEnabled,
    policyVersion = config.legalVersion === undefined ? '2026-07-25' : config.legalVersion;
  const policyDate = typeof policyVersion === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(policyVersion) ? new Date(policyVersion + 'T00:00:00.000Z') : null;
  if (typeof archiveDisclosure !== 'boolean' || !policyDate || !Number.isFinite(policyDate.getTime()) ||
      policyDate.toISOString().slice(0, 10) !== policyVersion ||
      (archiveDisclosure ? !managedEnvironment || policyVersion === '2026-07-25' : policyVersion !== '2026-07-25')) throw new Error('invalid-legal-policy');
  if (config.serverContentLifecycle !== undefined && typeof config.serverContentLifecycle !== 'boolean') throw new Error('serverContentLifecycle must be a boolean.');
    if (config.serverArchiveIdentity !== undefined && typeof config.serverArchiveIdentity !== 'boolean') throw new Error('serverArchiveIdentity must be a boolean.');
    if (config.serverArchiveIdentity === true && (!managedEnvironment || config.serverContentLifecycle !== true || !archiveDisclosure)) throw new Error('Archive identity requires DEV lifecycle and archive disclosure.');
  if (config.serverContentLifecycle === true && (!managedEnvironment || !config.appCheckSiteKey || config.serverContentReports !== true || config.serverSpatialFeed !== true)) throw new Error('Content lifecycle requires DEV managed reports, spatial pages and App Check.');
  if (config.serverFeedMovement !== undefined && typeof config.serverFeedMovement !== 'boolean') throw new Error('serverFeedMovement must be a boolean.');
  if (config.serverFeedMovement === true && (!managedEnvironment || config.serverDeltaFeed !== true || config.serverFeedNews !== true)) throw new Error('Feed movement requires DEV delta feed and news.');
  if (config.serverDeltaFeed !== undefined && typeof config.serverDeltaFeed !== 'boolean') throw new Error('serverDeltaFeed must be a boolean.');
  if (config.serverCompactFeed !== undefined && typeof config.serverCompactFeed !== 'boolean') throw new Error('serverCompactFeed must be a boolean.');
  if (config.serverCompactFeed === true && (!managedEnvironment || config.serverDeltaFeed !== true)) throw new Error('Compact feed requires checked DEV delta feed.');
  if (config.serverFeedNews !== undefined && typeof config.serverFeedNews !== 'boolean') throw new Error('serverFeedNews must be a boolean.');
  if (config.serverFeedNews === true && (!managedEnvironment || config.serverDeltaFeed !== true)) throw new Error('Feed news requires DEV delta feed.');
  if (config.serverDeltaFeed === true && (!managedEnvironment || config.serverSpatialFeed !== true || config.serverUnreadFeed !== true || config.serverCommentCreation !== true || config.serverCommentDeletion !== true || config.serverShoutSaves !== true)) throw new Error('Delta feed requires DEV spatial/unread feed and server count writers.');
  if (config.serverUnreadFeed !== undefined && typeof config.serverUnreadFeed !== 'boolean') {
    throw new Error('serverUnreadFeed must be a boolean.');
  }
  if (config.serverUnreadFeed === true && (!managedEnvironment ||
      config.serverSpatialFeed !== true || config.serverReadSynchronization !== true)) {
    throw new Error('Unread feed requires DEV spatial feed and read sync.');
  }
  if (config.serverReadSynchronization !== undefined && typeof config.serverReadSynchronization !== 'boolean') {
    throw new Error('serverReadSynchronization must be a boolean.');
  }
  if (config.serverReadSynchronization === true && (!managedEnvironment ||
      config.localReadTracking !== true || !config.appCheckSiteKey)) {
    throw new Error('Read synchronization requires DEV local tracking and App Check.');
  }
  if (config.localReadTracking !== undefined && typeof config.localReadTracking !== 'boolean') {
    throw new Error('localReadTracking must be a boolean.');
  }
  if (config.serverSpatialFeed !== undefined && typeof config.serverSpatialFeed !== 'boolean') {
    throw new Error('serverSpatialFeed must be a boolean.');
  }
  if (config.serverSpatialFeed === true && (!config.appCheckSiteKey ||
      config.serverShoutCreation !== true || config.serverShoutReactions !== true ||
      config.serverShoutDeletion !== true || config.serverAccountDeletionFinalization !== true)) {
    throw new Error('Spatial feed requires server gateways and App Check.');
  }
  if (config.serverAccountDeletionFinalization !== undefined && typeof config.serverAccountDeletionFinalization !== 'boolean') {
    throw new Error('serverAccountDeletionFinalization must be a boolean.');
  }
  if (config.serverAccountDeletionFinalization === true && (!config.appCheckSiteKey || config.serverAccountDeletionPreparation !== true)) {
    throw new Error('Server account deletion finalization requires preparation and App Check.');
  }
  if (config.serverAccountDeletionPreparation !== undefined && typeof config.serverAccountDeletionPreparation !== 'boolean') {
    throw new Error('serverAccountDeletionPreparation must be a boolean.');
  }
  if (config.serverAccountDeletionPreparation === true && !config.appCheckSiteKey) {
    throw new Error('Server account deletion preparation requires web App Check.');
  }
  if (config.serverArchivedReportLookup !== undefined && typeof config.serverArchivedReportLookup !== 'boolean') {
    throw new Error('serverArchivedReportLookup must be a boolean.');
  }
  if (config.serverArchivedReportLookup === true && !config.appCheckSiteKey) {
    throw new Error('Archived report lookup requires web App Check.');
  }
  if (config.serverShoutDeletion !== undefined && typeof config.serverShoutDeletion !== 'boolean') {
    throw new Error('serverShoutDeletion must be a boolean.');
  }
  if (config.serverShoutDeletion === true && !config.appCheckSiteKey) {
    throw new Error('Server Shout deletion requires web App Check.');
  }
  if (config.serverCommentDeletion !== undefined && typeof config.serverCommentDeletion !== 'boolean') {
    throw new Error('serverCommentDeletion must be a boolean.');
  }
  if (config.serverCommentDeletion === true && !config.appCheckSiteKey) {
    throw new Error('Server comment deletion requires web App Check.');
  }
  if (Object.hasOwn(config, 'serverPrivateReportRemoval') && typeof config.serverPrivateReportRemoval !== 'boolean') {
    throw new Error('serverPrivateReportRemoval must be a boolean.');
  }
  if (Object.hasOwn(config, 'serverContentReportDecisions') && typeof config.serverContentReportDecisions !== 'boolean') {
    throw new Error('serverContentReportDecisions must be a boolean.');
  }
  if (Object.hasOwn(config, 'serverPublicReportRemoval') && typeof config.serverPublicReportRemoval !== 'boolean') {
    throw new Error('serverPublicReportRemoval must be a boolean.');
  }
  if (Object.hasOwn(config, 'serverContentSanctions') && typeof config.serverContentSanctions !== 'boolean') {
    throw new Error('serverContentSanctions must be a boolean.');
  }
  if (Object.hasOwn(config, 'serverBusinessPremium') && typeof config.serverBusinessPremium !== 'boolean') {
    throw new Error('serverBusinessPremium must be a boolean.');
  }
  if (Object.hasOwn(config, 'serverBusinessBranchPremium') && typeof config.serverBusinessBranchPremium !== 'boolean') {
    throw new Error('serverBusinessBranchPremium must be a boolean.');
  }
  if (config.serverBusinessBranchPremium === true && config.serverBusinessPremium !== true) {
    throw new Error('Branch premium requires managed Business premium.');
  }
  if (config.serverBusinessPremium === true && (!managedEnvironment || !config.appCheckSiteKey ||
      config.serverShoutCreation !== true || config.serverBusinessReview !== true)) {
    throw new Error('Business premium requires DEV managed publication, Business review and App Check.');
  }
  if (Object.hasOwn(config, 'serverBusinessReview') && typeof config.serverBusinessReview !== 'boolean') {
    throw new Error('serverBusinessReview must be a boolean.');
  }
  if (Object.hasOwn(config, 'serverBusinessIdentityClaims') && typeof config.serverBusinessIdentityClaims !== 'boolean') {
    throw new Error('serverBusinessIdentityClaims must be a boolean.');
  }
  if (Object.hasOwn(config, 'serverBusinessIdentityCorrections') && typeof config.serverBusinessIdentityCorrections !== 'boolean') {
    throw new Error('serverBusinessIdentityCorrections must be a boolean.');
  }
  if (config.serverBusinessIdentityCorrections === true && config.serverBusinessIdentityClaims !== true) {
    throw new Error('Business identity corrections require managed identity claims.');
  }
  if (config.serverBusinessIdentityClaims === true && (!managedEnvironment || config.serverBusinessReview !== true || !config.appCheckSiteKey)) {
    throw new Error('Business identity claims require DEV Business review and App Check.');
  }
  if (Object.hasOwn(config, 'serverBusinessLogo') && typeof config.serverBusinessLogo !== 'boolean') {
    throw new Error('serverBusinessLogo must be a boolean.');
  }
  if (config.serverBusinessLogo === true && (!managedEnvironment || !config.appCheckSiteKey)) {
    throw new Error('Server Business logos require checked DEV App Check.');
  }
  if (Object.hasOwn(config, 'serverModerationQueue') && typeof config.serverModerationQueue !== 'boolean') {
    throw new Error('serverModerationQueue must be a boolean.');
  }
  if (config.serverModerationQueue === true && (!managedEnvironment || !config.appCheckSiteKey ||
      !config.serverContentLifecycle || !config.serverContentSanctions || !config.serverContentReportDecisions || !config.serverPublicReportRemoval)) {
    throw new Error('Moderation queue requires the complete checked DEV server path.');
  }
  if (config.serverBusinessReview === true && !config.appCheckSiteKey) {
    throw new Error('Server Business review requires web App Check.');
  }
  if (config.serverContentSanctions === true && !config.appCheckSiteKey) {
    throw new Error('Server content sanctions require web App Check.');
  }
  if (config.serverPublicReportRemoval === true && !config.appCheckSiteKey) {
    throw new Error('Server public report removal requires web App Check.');
  }
  if (config.serverContentReportDecisions === true && !config.appCheckSiteKey) {
    throw new Error('Server report decisions require web App Check.');
  }
  if (config.serverPrivateReportRemoval === true && !config.appCheckSiteKey) {
    throw new Error('Server private report removal requires web App Check.');
  }
  if (Object.hasOwn(config, 'serverPrivateReplyDeletion') && typeof config.serverPrivateReplyDeletion !== 'boolean') {
    throw new Error('serverPrivateReplyDeletion must be a boolean.');
  }
  if (config.serverPrivateReplyDeletion === true && !config.appCheckSiteKey) {
    throw new Error('Server private reply deletion requires web App Check.');
  }
  if (config.serverContentReports !== undefined && typeof config.serverContentReports !== 'boolean') {
    throw new Error('serverContentReports must be a boolean.');
  }
  if (config.serverContentReports === true && !config.appCheckSiteKey) {
    throw new Error('Server content reports require web App Check.');
  }
  if (config.serverShoutSaves !== undefined && typeof config.serverShoutSaves !== 'boolean') {
    throw new Error('serverShoutSaves must be a boolean.');
  }
  if (config.serverShoutSaves === true && !config.appCheckSiteKey) {
    throw new Error('Server Shout saves require web App Check.');
  }
  if (config.serverCommentReactions !== undefined && typeof config.serverCommentReactions !== 'boolean') {
    throw new Error('serverCommentReactions must be a boolean.');
  }
  if (config.serverCommentReactions === true && !config.appCheckSiteKey) {
    throw new Error('Server comment reactions require web App Check.');
  }
  if (config.serverShoutReactions !== undefined && typeof config.serverShoutReactions !== 'boolean') {
    throw new Error('serverShoutReactions must be a boolean.');
  }
  if (config.serverShoutReactions === true && !config.appCheckSiteKey) {
    throw new Error('Server Shout reactions require web App Check.');
  }
  if (config.appCheckSiteKey !== undefined &&
      (typeof config.appCheckSiteKey !== 'string' || !/^[A-Za-z0-9_-]{20,200}$/.test(config.appCheckSiteKey))) {
    throw new Error('Invalid reCAPTCHA Enterprise site key.');
  }
  if (config.serverShoutCreation !== undefined && typeof config.serverShoutCreation !== 'boolean') {
    throw new Error('serverShoutCreation must be a boolean.');
  }
  if (config.serverShoutCreation === true && !config.appCheckSiteKey) {
    throw new Error('Server Shout creation requires web App Check.');
  }
  if (config.serverCommentCreation !== undefined && typeof config.serverCommentCreation !== 'boolean') {
    throw new Error('serverCommentCreation must be a boolean.');
  }
  if (config.serverCommentCreation === true && !config.appCheckSiteKey) {
    throw new Error('Server comment creation requires web App Check.');
  }
  if (config.serverPrivateReplyCreation !== undefined && typeof config.serverPrivateReplyCreation !== 'boolean') {
    throw new Error('serverPrivateReplyCreation must be a boolean.');
  }
  if (config.serverPrivateReplyCreation === true && !config.appCheckSiteKey) {
    throw new Error('Server private replies require web App Check.');
  }
  if (!['dev', 'prod'].includes(environment) || config.environment !== environment) {
    throw new Error('Choose a matching dev or prod configuration.');
  }
  const f = config.firebase ?? {};
  for (const key of ['apiKey', 'appId', 'projectId', 'messagingSenderId', 'authDomain', 'storageBucket']) {
    if (typeof f[key] !== 'string' || !f[key].trim()) throw new Error(`Missing Firebase field: ${key}`);
  }
  if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(f.projectId) ||
      !/^1:\d+:web:[a-zA-Z0-9]+$/.test(f.appId) ||
      !f.appId.startsWith(`1:${f.messagingSenderId}:web:`) ||
      f.authDomain !== `${f.projectId}.firebaseapp.com` ||
      ![`${f.projectId}.firebasestorage.app`, `${f.projectId}.appspot.com`].includes(f.storageBucket) ||
      typeof config.hostingSite !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(config.hostingSite)) {
    throw new Error('Inconsistent Firebase project, app or Hosting site.');
  }
  if (environment === 'dev') {
    assertDevelopmentProject(f.projectId);
    if (config.appUrl !== `https://${devProject}.web.app` || config.hostingSite !== devProject) {
      throw new Error('Development URL and Hosting site must match the dev project.');
    }
  } else if (f.projectId !== prodProject ||
      f.messagingSenderId === '696035472864' ||
      [devProject, presentationSite].includes(config.hostingSite) ||
      config.appUrl !== 'https://go.shoutout-app.eu') {
    throw new Error('Production must use the shared production project, a separate app Hosting site and go domain.');
  }
  return config;
}

function readJson(path) { return JSON.parse(readFileSync(path, 'utf8')); }
function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}
export function loadConfig(environment) {
  if (!['dev', 'prod'].includes(environment)) throw new Error('Expected dev or prod.');
  const path = join(root, 'config', `${environment}.json`);
  if (!existsSync(path)) throw new Error(`Missing config/${environment}.json; configure this environment before building.`);
  return validateConfig(readJson(path), environment);
}

export function registrationProtectionWebConfig(config, phase, {preload = false} = {}) {
  if (config.environment !== 'dev' || config.firebase?.projectId !== devProject || !['off','compatible','observe'].includes(phase)) throw Error('registration-dev-profile-required');
  if (typeof preload !== 'boolean') throw Error('invalid-registration-preload');
  return validateConfig({...config, registrationProtectionPhase:phase, registrationProtectionClient:phase !== 'off',
    ...(preload ? {registrationRecaptchaPreload: true} : {})},'dev');
}
export function fingerprint(directory) {
  const result = {};
  for (const entry of readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error('Build must not contain symlinks.');
    if (entry.isDirectory()) {
      for (const [name, hash] of Object.entries(fingerprint(path))) result[`${entry.name}/${name}`] = hash;
    } else {
      result[entry.name] = createHash('sha256').update(readFileSync(path)).digest('hex');
    }
  }
  return result;
}
export function verifyBuild(config, manifest, project, directory) {
  validateConfig(config, config.environment);
  if (config.registrationRecaptchaPreload === true) throw Error('registration-preload-native-verification-required');
  if (config.environment === 'prod' && !validateProductionWebProfile(config)) throw Error('production-managed-release-required');
  if (!project || project !== config.firebase.projectId) throw new Error('Deployment project does not match build environment.');
  if (manifest.mode !== 'release' || JSON.stringify(manifest.config) !== JSON.stringify(config)) {
    throw new Error('A matching release build is required.');
  }
  if (config.registrationProtectionClient === true) {
    const source = spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'});
    const dirty = spawnSync('git',['status','--porcelain','--untracked-files=all'],{cwd:root,encoding:'utf8'});
    if (source.status !== 0 || dirty.status !== 0 || dirty.stdout.trim() || manifest.dirty !== false || manifest.sourceCommit !== source.stdout.trim()) throw Error('registration-release-source-mismatch');
  }
  if (JSON.stringify(manifest.files) !== JSON.stringify(fingerprint(directory))) {
    throw new Error('Build files changed; rebuild before deployment.');
  }
}

export function nicknameClientCandidate(config, phase) {
  if (!['off', 'compatibility', 'active', 'rollback'].includes(phase) || config?.environment !== 'dev' ||
      config.firebase?.projectId !== 'shoutout-dev-46c81' || config.hostingSite !== 'shoutout-dev-46c81') throw Error('nickname-client-explicit-dev-required');
  const candidate = { ...config, serverNickname: ['active', 'rollback'].includes(phase) };
  validateConfig(candidate, 'dev');
  return candidate;
}

export function nicknameBuildConfig(config, flags) {
  const switches = flags.filter(flag => flag.startsWith('--nickname='));
  if (!switches.length && config.serverNickname !== true) return config;
  if (switches.length !== 1 || !config.serverArchiveIdentity || !config.serverBusinessIdentityCorrections ||
      config.registrationProtectionPhase !== 'compatible' || config.registrationProtectionClient !== true) {
    throw Error('nickname-build-requires-compatible-dev');
  }
  return nicknameClientCandidate(config, switches[0].slice('--nickname='.length));
}

export function technicalLogsBuildConfig(config, flags) {
  const count = flags.filter(flag => flag === '--technical-logs').length;
  if (!count && !config.serverTechnicalLogs) return config;
  if (count !== 1 || config.environment !== 'dev' || config.firebase?.projectId !== devProject ||
      config.hostingSite !== devProject ||
      (config.registrationRecaptchaPreload === true) !== flags.includes('--registration-preload') ||
      config.legalVersion !== '2026-11-27' || config.serverNickname !== true ||
      !flags.includes('--nickname=active') || flags.includes('--app-check-probe')) {
    throw Error('technical-logs-active-dev-required');
  }
  nicknameBuildConfig(config, flags);
  return validateConfig({ ...config, serverTechnicalLogs: true }, 'dev');
}

function assertPreloadEvidence(evidence, requireDigest) {
  if (typeof evidence?.sourceCommit !== 'string' || !/^[0-9a-f]{40}$/.test(evidence.sourceCommit) ||
      typeof evidence.ciRun !== 'string' || !/^[1-9]\d{0,19}$/.test(evidence.ciRun) ||
      ((requireDigest || evidence.artifactDigest !== undefined) &&
       (typeof evidence.artifactDigest !== 'string' || !/^[0-9a-f]{64}$/.test(evidence.artifactDigest)))) {
    throw Error('registration-preload-exact-evidence-required');
  }
}

export function buildHostingConfig(config, hosting, {
  archive = false, identityPhase = null, registrationPhase = null, nicknamePhase = null, preloadEvidence = null,
} = {}) {
  validateConfig(config, config.environment);
  const nicknameFlag = nicknamePhase === null ? '' : `--nickname=${nicknamePhase}`;
  if (nicknamePhase !== null || config.serverNickname === true) {
    const checked = nicknameBuildConfig(config, nicknameFlag ? [nicknameFlag] : []);
    if (!archive || identityPhase !== 'active' || registrationPhase !== 'compatible' ||
        checked.serverNickname !== config.serverNickname) throw Error('nickname-hosting-profile-mismatch');
  }
  const logsFlag = config.serverTechnicalLogs ? ' --technical-logs' : '';
  if (logsFlag) {
    const flags = [nicknameFlag, '--technical-logs'];
    if (config.registrationRecaptchaPreload) flags.push('--registration-preload');
    technicalLogsBuildConfig(config, flags);
  }
  let preloadFlags = '';
  if (config.registrationRecaptchaPreload === true || preloadEvidence !== null) {
    if (config.registrationRecaptchaPreload !== true || config.serverTechnicalLogs !== true || nicknamePhase !== 'active' ||
        archiveDevDeploymentPhase !== 'active') throw Error('registration-preload-hosting-profile-mismatch');
    // Firebase runs the hook through a shell. Only validated, pinned values
    // belong here. The hook must get the actual project from GCLOUD_PROJECT.
    assertPreloadEvidence(preloadEvidence, true);
    const {sourceCommit, ciRun, artifactDigest} = preloadEvidence;
    preloadFlags = ` --registration-preload --source-commit=${sourceCommit} --ci-run=${ciRun} --artifact-digest=${artifactDigest}`;
  }
  // Never inherit a presentation or development target from another config.
  const { target, ...settings } = hosting;
  return { hosting: {
    ...settings, public: `build/web-${config.environment}`,
    site: config.hostingSite,
    predeploy: [`node tools/web_environment.mjs check ${config.environment}${archive ? ' --archive' : ''}${identityPhase === null ? '' : ` --business-identity=${identityPhase}`}${registrationPhase === null ? '' : ` --registration-protection=${registrationPhase}`}${nicknameFlag ? ` ${nicknameFlag}` : ''}${logsFlag}${preloadFlags}`],
  } };
}

function run(program, args) {
  // Windows .bat/.cmd launchers require cmd.exe; all arguments are quoted using
  // Windows command-line rules. Configuration JSON is passed through a file.
  let result;
  if (process.platform === 'win32') {
    const found = spawnSync('where.exe', [program], { encoding: 'utf8' });
    const launcher = found.stdout?.split(/\r?\n/).find(path => /\.(bat|cmd|exe)$/i.test(path));
    if (!launcher) throw new Error(`Cannot locate ${program} on PATH.`);
    for (const value of [launcher, ...args]) {
      if (/["%\r\n]/.test(value)) throw new Error('Unsupported command argument.');
    }
    result = spawnSync(process.env.ComSpec ?? 'cmd.exe',
      ['/d', '/v:off', '/s', '/c', `"${[launcher, ...args].map(value => `"${value}"`).join(' ')}"`],
      { cwd: root, stdio: 'inherit', windowsVerbatimArguments: true });
  } else {
    result = spawnSync(program, args, { cwd: root, stdio: 'inherit' });
  }
  if (result.error || result.status !== 0) throw new Error(`${program} failed (${result.status}).`);
}

const preloadEvidenceOption = /^--(source-commit|ci-run|artifact-digest)=/;
const activeRegistrationFlags = Object.freeze(['--archive', '--business-identity=active',
  '--registration-protection=compatible', '--nickname=active', '--technical-logs']);
const registrationProfileUsage = 'node tools/web_environment.mjs prepare|build dev --registration-profile=candidate|rollback';

// Expand only local shortcuts. Hosting and its hook still require explicit flags and evidence.
function expandRegistrationProfile(command, environment, flags) {
  const profile = flags.find(flag => flag.startsWith('--registration-profile='));
  if (!profile) return flags;
  if (environment !== 'dev' || archiveDevDeploymentPhase !== 'active' ||
      !['prepare', 'build'].includes(command) || flags.length !== 1 ||
      !['--registration-profile=candidate', '--registration-profile=rollback'].includes(profile)) {
    throw Error(`Usage: ${registrationProfileUsage} (active DEV only, no other flags)`);
  }
  return profile === '--registration-profile=candidate'
    ? [...activeRegistrationFlags, '--registration-preload'] : activeRegistrationFlags;
}

function preloadReleaseOptions(command, environment, flags, project) {
  const keys = flags.map(flag => flag.split('=')[0]);
  if (environment !== 'dev' || archiveDevDeploymentPhase !== 'active' ||
      !activeRegistrationFlags.every(flag => flags.includes(flag)) ||
      flags.includes('--debug') || flags.includes('--app-check-probe') ||
      new Set(keys).size !== flags.length) {
    throw Error('registration-preload-local-prepare-only-outside-exact-dev-profile');
  }
  const value = key => flags.find(flag => flag.startsWith(key + '='))?.slice(key.length + 1);
  if (command === 'build') {
    if (flags.some(flag => preloadEvidenceOption.test(flag)) || keys.includes('--project')) {
      throw Error('registration-preload-unexpected-build-option');
    }
    return null;
  }
  assertDevelopmentProject(project);
  if (command === 'check' && process.env.GCLOUD_PROJECT) assertDevelopmentProject(process.env.GCLOUD_PROJECT);
  const evidence = { sourceCommit: value('--source-commit'), ciRun: value('--ci-run'),
    artifactDigest: value('--artifact-digest') };
  const hostingHook = command === 'check' && !keys.includes('--project');
  assertPreloadEvidence(evidence, flags.includes('--apply') || hostingHook);
  return evidence;
}

function preloadBuildSource() {
  const source = spawnSync('git', ['rev-parse', 'HEAD'], {cwd:root, encoding:'utf8'});
  const state = spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], {cwd:root, encoding:'utf8'});
  if (source.status !== 0 || !/^[0-9a-f]{40}$/.test(source.stdout.trim()) ||
      state.status !== 0 || state.stdout.trim()) throw Error('registration-release-requires-clean-source');
  return {sourceCommit: source.stdout.trim(), dirty: false};
}

export function main(args) {
  const [command, environment, ...options] = args;
  const flags = expandRegistrationProfile(command, environment, options);
  const identityFlags = flags.filter(flag => flag.startsWith('--business-identity='));
  const identityPhase = identityFlags.length ? identityFlags[0].slice('--business-identity='.length) : null;
  const registrationFlags = flags.filter(flag => flag.startsWith('--registration-protection='));
  const registrationPhase = registrationFlags.length ? registrationFlags[0].slice('--registration-protection='.length) : null;
  const preload = flags.includes('--registration-preload');
  if (preload && (environment !== 'dev' || !['compatible','observe'].includes(registrationPhase) ||
      flags.filter(x => x === '--registration-preload').length !== 1)) {
    throw Error('registration-preload-local-prepare-only');
  }
  const preloadRelease = preload && command !== 'prepare';
  const project = flags.find(flag => flag.startsWith('--project='))?.slice(10) ??
    (command === 'check' ? process.env.GCLOUD_PROJECT : undefined);
  const preloadEvidence = preloadRelease ? preloadReleaseOptions(command, environment, flags, project) : null;
  const nicknamePhase = flags.find(flag => flag.startsWith('--nickname='))?.slice('--nickname='.length) ?? null;
  if (!['prepare', 'build', 'check', 'deploy'].includes(command) ||
      nicknamePhase !== null && (environment !== 'dev' || identityPhase !== 'active' || registrationPhase !== 'compatible') ||
      flags.some(flag => !(preloadRelease && preloadEvidenceOption.test(flag)) &&
        !['--debug', '--apply', '--app-check-probe', '--archive', '--registration-preload', '--technical-logs'].includes(flag) && !/^--project=[a-z0-9-]+$/.test(flag) && !/^--business-identity=(off|paused|active|rollback)$/.test(flag) && !/^--registration-protection=(off|compatible|observe)$/.test(flag) && !/^--nickname=(off|compatibility|active|rollback)$/.test(flag)) ||
      registrationFlags.length > 1 || registrationPhase !== null && environment !== 'dev' ||
      identityFlags.length > 1 || identityPhase !== null && (environment !== 'dev' || !flags.includes('--archive')) ||
      (flags.includes('--app-check-probe') && (command !== 'build' || environment !== 'dev')) ||
      (command !== 'build' && flags.includes('--debug')) ||
      (command !== 'deploy' && flags.includes('--apply'))) {
    throw new Error('Usage: node tools/web_environment.mjs prepare|build|check|deploy dev|prod [--debug] [--project=ID] [--apply] [--archive (DEV only)] [--business-identity=off|paused|active|rollback (DEV archive only)] [--registration-protection=off|compatible|observe (DEV only)] [--nickname=off|compatibility|active|rollback (DEV only)] [--technical-logs (active DEV only)] [--registration-preload (DEV only, check/deploy require --source-commit=SHA --ci-run=ID, --apply also requires --artifact-digest=SHA256)] [--app-check-probe (build dev only)]' +
      `\nOr: ${registrationProfileUsage}`);
  }
  const baseConfig = flags.includes('--archive') ? archiveWebConfig(loadConfig(environment)) : loadConfig(environment);
  const identityConfig = identityPhase === null ? baseConfig : businessIdentityWebConfig(baseConfig, identityPhase);
  if (identityConfig.registrationRecaptchaPreload === true) throw Error('registration-preload-local-prepare-only');
  const registered = registrationPhase === null ? identityConfig : registrationProtectionWebConfig(identityConfig, registrationPhase, {preload});
  const config = technicalLogsBuildConfig(nicknameBuildConfig(registered, flags), flags);
  if (command === 'build' && environment === 'prod' && !flags.includes('--debug') && !validateProductionWebProfile(config)) {
    throw Error('production-managed-release-required');
  }
  const directory = join(root, 'build', `web-${environment}`);
  const manifestPath = join(root, 'build', 'environments', `${environment}.manifest.json`);
  const definesPath = join(root, 'build', 'environments',
    preload ? 'dev.registration-preload.defines.json' : `${environment}.defines.json`);
  if (command === 'prepare' || command === 'build') {
    const before = preloadRelease ? preloadBuildSource() : null;
    if (!before && command === 'build' && !flags.includes('--debug') && config.registrationProtectionClient) {
      const state = spawnSync('git',['status','--porcelain','--untracked-files=all'],{cwd:root,encoding:'utf8'});
      if (state.status !== 0 || state.stdout.trim()) throw Error('registration-release-requires-clean-source');
    }
    writeJson(definesPath, { SHOUTOUT_CONFIG: JSON.stringify(config) });
    console.log(`Prepared ${environment}: ${config.firebase.projectId} → ${config.appUrl}`);
    if (command === 'prepare') return;
    if (existsSync(manifestPath)) rmSync(manifestPath);
    const geoPath = join(root, environment === 'dev' ? '.geoapify.json' : '.geoapify.prod.json');
    const geo = existsSync(geoPath) ? readJson(geoPath) : {};
    if (!geo || typeof geo !== 'object' || Object.keys(geo).some(key => key !== 'GEOAPIFY_API_KEY')) {
      throw new Error('Geoapify file must contain only GEOAPIFY_API_KEY.');
    }
    const debug = flags.includes('--debug');
    if (!debug && (typeof geo.GEOAPIFY_API_KEY !== 'string' || !geo.GEOAPIFY_API_KEY.trim())) {
      throw new Error('Release requires the environment-specific Geoapify file.');
    }
    // Flutter can preserve unrelated old files in --output. Rebuild this exact
    // validated environment directory so diagnostics never enter a release.
    if (![join(root, 'build', 'web-dev'), join(root, 'build', 'web-prod')].includes(directory)) {
      throw new Error('Refusing to clean an unexpected build output.');
    }
    if (existsSync(directory)) rmSync(directory, { recursive: true, force: true });
    const buildArgs = ['build', 'web', debug ? '--debug' : '--release',
      '--output', directory, `--dart-define-from-file=${definesPath}`];
    if (existsSync(geoPath)) buildArgs.push(`--dart-define-from-file=${geoPath}`);
    run('flutter', buildArgs);
    writeJson(join(directory, 'app-config.json'), config);
    if (flags.includes('--app-check-probe')) {
      mkdirSync(join(directory, '__dev'), { recursive: true });
      copyFileSync(join(root, 'tools/app_check_probe.html'), join(directory, '__dev/app-check.html'));
    }
    const source = before ? preloadBuildSource() : config.registrationProtectionClient ? {
      sourceCommit: spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).stdout.trim(),
      dirty: spawnSync('git',['status','--porcelain','--untracked-files=all'],{cwd:root,encoding:'utf8'}).stdout.trim() !== '',
    } : {};
    if (before && source.sourceCommit !== before.sourceCommit) throw Error('registration-release-source-mismatch');
    writeJson(manifestPath, { mode: debug ? 'debug' : 'release', config, ...source, files: fingerprint(directory) });
    return;
  }
  const finish = () => finishHosting(command, config, project, flags.includes('--apply'),
    { archive: flags.includes('--archive'), identityPhase, registrationPhase, nicknamePhase, preloadEvidence });
  if (preloadEvidence) {
    // Load only for this candidate. The native verifier itself imports the
    // web profile builders and checks source, release bytes and full CI.
    return import('./registration_native_release.mjs').then(({verifyNativeRelease}) => {
      const release = verifyNativeRelease({root, directory, manifestPath, ...preloadEvidence});
      if (preloadEvidence.artifactDigest !== undefined && preloadEvidence.artifactDigest !== release.artifactDigest) {
        throw Error('registration-preload-artifact-digest-mismatch');
      }
      console.log(`Verified ${release.sourceCommit} / CI ${release.ciRun} / --artifact-digest=${release.artifactDigest}`);
      return finish();
    });
  }
  verifyBuild(config, readJson(manifestPath), project, directory);
  return finish();
}

function finishHosting(command, config, project, apply, options) {
  const environment = config.environment;
  if (command === 'check') {
    if (process.env.RESOURCE_DIR && resolve(process.env.RESOURCE_DIR) !== join(root, 'build', `web-${environment}`)) {
      throw new Error('Hosting resource directory does not match verified build.');
    }
    console.log(`Verified release for ${project}.`);
    return;
  }
  console.log(`Hosting only: ${project} / ${config.hostingSite} → ${config.appUrl}`);
  if (!apply) {
    console.log('Preview only. Add --apply after deployment approval.');
    return;
  }
  const hosting = readJson(join(root, 'firebase.json')).hosting;
  const deploymentConfig = join(root, `.firebase-hosting-${environment}.json`);
  writeJson(deploymentConfig, buildHostingConfig(config, hosting, options));
  run('firebase', ['deploy', '--only', 'hosting', '--project', project, '--config', deploymentConfig]);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  Promise.resolve().then(() => main(process.argv.slice(2))).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
