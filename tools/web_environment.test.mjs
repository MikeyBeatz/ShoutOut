import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import childProcess, { spawnSync } from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { pathToFileURL } from 'node:url';
import { digest } from './registration_protection_state.mjs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import { businessIdentityWebConfig, nicknameBuildConfig, registrationProtectionWebConfig,
  technicalLogsBuildConfig } from './web_environment.mjs';

test('technical oversight pins the full DEV profile and the predeploy hook, with explicit rollback', () => {
  const base = businessIdentityWebConfig(archiveWebConfig(loadConfig('dev')), 'active');
  const prior = nicknameBuildConfig(registrationProtectionWebConfig(base, 'compatible'), ['--nickname=active']);
  const flag = '--technical-logs';
  const flags = ['--nickname=active', flag];
  const current = technicalLogsBuildConfig(prior, flags);
  assert.deepEqual(current, { ...prior, serverTechnicalLogs: true });
  assert.equal(technicalLogsBuildConfig(prior, []), prior);
  const options = { archive: true, identityPhase: 'active', registrationPhase: 'compatible', nicknamePhase: 'active' };
  const hook = c => buildHostingConfig(c, {}, options).hosting.predeploy[0];
  assert.equal(hook(current), hook(prior) + ' ' + flag);
  for (const bad of [[flag], [...flags, flag], ['--nickname=rollback', flag], [...flags, '--app-check-probe']]) {
    assert.throws(() => technicalLogsBuildConfig(prior, bad), /technical-logs/);
  }
  for (const bad of [{ environment: 'prod' }, { registrationRecaptchaPreload: true },
    { serverNickname: false }, { legalVersion: 'other' }, { hostingSite: 'other' }]) {
    assert.throws(() => technicalLogsBuildConfig({ ...prior, ...bad }, flags));
  }
  assert.throws(() => buildHostingConfig(current, {}, { ...options, nicknamePhase: 'rollback' }));
});

test('technical oversight is off by default and requires the DEV App Check profile', () => {
  const dev = loadConfig('dev');
  assert.notEqual(dev.serverTechnicalLogs, true);
  const active = { ...dev, serverTechnicalLogs: true };
  validateConfig(active, 'dev');
  for (const value of ['true', 1, null]) assert.throws(() => validateConfig({ ...dev, serverTechnicalLogs: value }, 'dev'));
  assert.throws(() => validateConfig({ ...active, appCheckSiteKey: null }, 'dev'));
  assert.throws(() => validateConfig({ ...loadConfig('prod'), serverTechnicalLogs: true }, 'prod'), /Technical logs/);
});

test('company identity UI is off by default and requires strict DEV review/App Check', () => {
  const dev = loadConfig('dev'); assert.notEqual(dev.serverBusinessIdentityClaims, true);
  validateConfig({ ...dev, serverBusinessIdentityClaims: true }, 'dev');
  for (const patch of [{ serverBusinessIdentityClaims: null }, { serverBusinessIdentityClaims: 'true' },
    { serverBusinessIdentityClaims: true, serverBusinessReview: false }, { serverBusinessIdentityClaims: true, appCheckSiteKey: null }]) {
    assert.throws(() => validateConfig({ ...dev, ...patch }, 'dev'));
  }
  assert.throws(() => validateConfig({ ...loadConfig('prod'), serverBusinessIdentityClaims: true }, 'prod'));
});

test('branch premium stays opt-in and cannot bypass its existing managed DEV dependencies',()=>{
  const dev=loadConfig('dev');assert.notEqual(dev.serverBusinessBranchPremium,true);
  validateConfig({...dev,serverBusinessPremium:true,serverBusinessBranchPremium:true},'dev');
  for(const patch of [{serverBusinessBranchPremium:'true'},{serverBusinessBranchPremium:true,serverBusinessPremium:false},
    {serverBusinessBranchPremium:true,serverBusinessPremium:true,serverShoutCreation:false}])assert.throws(()=>validateConfig({...dev,...patch},'dev'));
});

test('manual premium is an off-by-default strict DEV flag requiring managed publication and Business review',()=>{
  const dev=loadConfig('dev');assert.equal(dev.serverBusinessPremium,false);
  assert.equal(archiveWebConfig(dev).serverBusinessPremium,true);
  assert.equal(archiveWebConfig(dev).serverBusinessBranchPremium,true);
  assert.equal(archiveWebConfig(dev,'capture').serverBusinessBranchPremium,false);
  assert.equal(archiveWebConfig(dev,'rollback').serverBusinessBranchPremium,true);
  assert.equal(dev.serverBusinessBranchPremium,undefined);
  assert.equal(archiveWebConfig(dev,'capture').serverBusinessPremium,false);
  assert.equal(archiveWebConfig(dev,'rollback').serverBusinessPremium,true);
  validateConfig({...dev,serverBusinessPremium:true},'dev');
  for(const patch of [{serverBusinessPremium:'true'},{serverBusinessPremium:true,serverShoutCreation:false},
    {serverBusinessPremium:true,serverBusinessReview:false},{serverBusinessPremium:true,appCheckSiteKey:null}]) {
    assert.throws(()=>validateConfig({...dev,...patch},'dev'));
  }
});
import { archiveWebConfig, assertDevelopmentProject, buildHostingConfig, devProject, prodProject, presentationSite, fingerprint, loadConfig, root, validateConfig, verifyBuild, productionWebConfig, main } from './web_environment.mjs';
import { productionContract, validateProductionWebProfile } from '../functions/production_profile.js';

const actualDev = loadConfig('dev');

const preloadFlags = ['--archive', '--business-identity=active', '--registration-protection=compatible',
  '--nickname=active', '--technical-logs', '--registration-preload'];
const pilotSha = 'a'.repeat(40);
const pilotChecks = ['--project=' + devProject, '--source-commit=' + pilotSha, '--ci-run=123'];

test('local registration profiles match both explicit DEV builds and differ only in preload', async t => {
  const {dir, out, manifest, read, run, state, web} = await preloadFixture(t);
  const candidate = '--registration-profile=candidate';
  const rollback = '--registration-profile=rollback';
  const rollbackFlags = preloadFlags.slice(0, -1);
  const defines = name => read(join(dir, 'build/environments', name)).SHOUTOUT_CONFIG;
  web.main(['prepare', 'dev', candidate]);
  web.main(['prepare', 'dev', rollback]);
  const withPreload = defines('dev.registration-preload.defines.json');
  const withoutPreload = defines('dev.defines.json');
  assert.equal(JSON.parse(withoutPreload).registrationRecaptchaPreload, undefined);
  assert.deepEqual(JSON.parse(withPreload), {...JSON.parse(withoutPreload), registrationRecaptchaPreload:true});
  run('prepare');
  web.main(['prepare', 'dev', ...rollbackFlags]);
  assert.equal(defines('dev.registration-preload.defines.json'), withPreload);
  assert.equal(defines('dev.defines.json'), withoutPreload);
  assert.equal(state.launches.length, 0);

  state.dirty = '?? untracked.txt';
  for (const profile of [candidate, rollback]) {
    assert.throws(() => web.main(['build', 'dev', profile]), /clean-source/);
  }
  state.dirty = '';
  web.main(['build', 'dev', candidate]);
  assert.deepEqual(read(manifest).config, JSON.parse(withPreload));
  const checkRollback = () => web.main(['check', 'dev', ...rollbackFlags, '--project=' + devProject]);
  assert.throws(checkRollback, /matching release/);
  await run('check', ...pilotChecks);

  state.expectedDefines = 'dev.defines.json';
  web.main(['build', 'dev', rollback]);
  assert.deepEqual(read(manifest).config, JSON.parse(withoutPreload));
  assert.deepEqual(read(join(out, 'app-config.json')), JSON.parse(withoutPreload));
  checkRollback();
  await assert.rejects(run('check', ...pilotChecks), /native-preload-artifact/);
  assert.equal(state.launches.length, 2);
});

test('local registration profiles reject production, release commands and extra flags before any launch', async t => {
  const {web, dir, state} = await preloadFixture(t);
  const reject = (...args) => assert.throws(() => web.main(args), /registration-profile=.*no other flags/);
  for (const profile of ['--registration-profile=candidate', '--registration-profile=rollback']) {
    for (const command of ['prepare', 'build']) {
      reject(command, 'prod', profile);
      for (const extra of [...preloadFlags, ...pilotChecks, '--debug', '--app-check-probe', '--apply', profile]) {
        reject(command, 'dev', profile, extra);
      }
    }
    reject('check', 'dev', profile);
    reject('deploy', 'dev', profile);
    reject('deploy', 'dev', ...pilotChecks, '--apply', profile);
  }
  reject('prepare', 'dev', '--registration-profile=observe');
  reject('prepare', 'dev', '--registration-profile=rollback', '--registration-profile=candidate');
  assert.equal(existsSync(join(dir, 'build')), false);
  assert.equal(state.launches.length, 0);
  assert.equal(state.calls, 0);
});

test('preload release rejects incomplete profiles, invalid evidence and ambiguous targets before any launch', async t => {
  const {web:{main}, state} = await preloadFixture(t);
  for (const flags of [
    ['--debug'], ['--app-check-probe'], ['--archive'], ['--registration-preload'], ['--technical-logs'], ['--nickname=rollback'],
    ['--project=' + prodProject], ['--source-commit=' + pilotSha],
  ]) assert.throws(() => main(['build', 'dev', ...preloadFlags, ...flags]), /registration-preload/);
  for (const flag of preloadFlags.slice(0, -1)) {
    assert.throws(() => main(['build', 'dev', ...preloadFlags.filter(item => item !== flag)]), /registration-preload/);
  }
  const stale = preloadFlags.filter(flag => flag !== '--technical-logs');
  for (const command of ['check', 'deploy']) {
    assert.throws(() => main([command, 'dev', ...stale, ...pilotChecks]), /registration-preload/);
  }
  for (const flag of pilotChecks) {
    assert.throws(() => main(['deploy', 'dev', ...preloadFlags, ...pilotChecks.filter(item => item !== flag)]));
  }
  for (const flags of [
    ['--apply'], ['--artifact-digest=short'], ['--ci-run=2'], ['--project=' + devProject], ['--apply', '--apply'],
  ]) assert.throws(() => main(['deploy', 'dev', ...preloadFlags, ...pilotChecks, ...flags]));
  assert.throws(() => main(['deploy', 'prod', ...preloadFlags, ...pilotChecks]), /registration-preload/);
  assert.throws(() => main(['deploy', 'dev', ...preloadFlags.slice(0, -1), ...pilotChecks]), /Usage/);
  assert.throws(() => main(['deploy', 'dev', ...preloadFlags, '--project=' + prodProject,
    ...pilotChecks.slice(1)]), /Development tools only/);
  assert.equal(state.launches.length, 0);
  assert.equal(state.calls, 0);
});

// Keep build, Hosting files and all fake processes in an isolated checkout.
// No real Flutter, Firebase, GitHub or private local inputs are used.
async function preloadFixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'shoutout-preload-'));
  const {GCLOUD_PROJECT, RESOURCE_DIR} = process.env;
  t.after(() => {
    for (const [key, value] of Object.entries({GCLOUD_PROJECT, RESOURCE_DIR})) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    t.mock.restoreAll();
    syncBuiltinESMExports();
    rmSync(dir, {recursive:true, force:true});
  });
  delete process.env.GCLOUD_PROJECT;
  delete process.env.RESOURCE_DIR;
  for (const name of ['tools/web_environment.mjs', 'tools/registration_native_release.mjs',
    'tools/registration_protection_state.mjs', 'config/dev.json', 'firebase.json',
    'functions/production_profile.js', 'functions/production_profile_contract.js', 'functions/capacity_profile.js',
    'functions/archive_deployment.js', 'functions/moderation_queue_deployment.js',
    'functions/business_logo_deployment.js', 'functions/business_premium_deployment.js']) {
    mkdirSync(join(dir, dirname(name)), {recursive:true});
    copyFileSync(join(root, name), join(dir, name));
  }
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
  writeFileSync(join(dir, '.geoapify.json'), '{"GEOAPIFY_API_KEY":"synthetic"}');
  const out = join(dir, 'build/web-dev'), manifest = join(dir, 'build/environments/dev.manifest.json');
  const workflow = readFileSync(join(root, '.github/workflows/flutter.yml'), 'utf8');
  const success = {status:'completed', conclusion:'success'};
  const steps = [...workflow.matchAll(/^      - name: (.+)$/gm)].map(([,name]) => ({name:name.trim(), ...success}));
  const state = {head:pilotSha, dirty:'', launches:[], steps, calls:0, lines:[]};
  const exec = (command, args) => {
    if (command === 'git') {
      if (args[0] === 'rev-parse') return state.head;
      if (args[0] === 'status') return state.dirty;
      assert.equal(args[0], 'show');
      return workflow;
    }
    if (args[0] === 'run') {
      state.calls++;
      return JSON.stringify({...success, headSha:pilotSha,
        url:'https://github.com/MikeyBeatz/ShoutOut/actions/runs/123', jobs:[{name:'verify', ...success, steps}]});
    }
    assert.equal(args[0], 'api');
    return JSON.stringify({path:'.github/workflows/flutter.yml', headSha:pilotSha});
  };
  t.mock.method(console, 'log', line => state.lines.push(line));
  t.mock.method(childProcess, 'execFileSync', exec);
  t.mock.method(childProcess, 'spawnSync', (program, args, options) => {
    if (program === 'where.exe') return {status:0, stdout:args[0] + '.exe'};
    assert.equal(options.cwd, dir);
    if (program === 'git') return {status:0, stdout:exec(program, args)};
    const command = [program, ...args].join(' ').replaceAll('"', '');
    state.launches.push(command);
    if (command.includes('build web --release')) {
      const defines = state.expectedDefines ?? 'dev.registration-preload.defines.json';
      assert(command.includes('--dart-define-from-file=' + join(dir, 'build/environments', defines)));
      mkdirSync(out, {recursive:true});
      for (const file of ['main.dart.js', 'auth-action.html', 'index.html']) writeFileSync(join(out, file), 'sample');
      state.onBuild?.();
    } else assert(command.includes('deploy --only hosting --project ' + devProject));
    return {status:0};
  });
  syncBuiltinESMExports();
  const web = await import(pathToFileURL(join(dir, 'tools/web_environment.mjs')));
  assert.equal(web.root, dir);
  const read = path => JSON.parse(readFileSync(path, 'utf8'));
  return {dir, out, manifest, state, read, run:(command, ...extras) => web.main([command, 'dev', ...preloadFlags, ...extras]), web};
}

test('DEV preload pins the exact web and CI again in the Hosting hook, with preview as default', async t => {
  const {dir, out, manifest, read, run, state, web} = await preloadFixture(t);
  const defines = join(dir, 'build/environments/dev.registration-preload.defines.json');
  web.main(['prepare', 'dev', '--registration-protection=observe', '--registration-preload']);
  assert.equal(JSON.parse(read(defines).SHOUTOUT_CONFIG).registrationProtectionPhase, 'observe');
  assert.notEqual(JSON.parse(read(defines).SHOUTOUT_CONFIG).serverTechnicalLogs, true);
  run('prepare');
  assert.equal(JSON.parse(read(defines).SHOUTOUT_CONFIG).serverTechnicalLogs, true);
  assert.equal(state.launches.length, 0);
  run('build');
  const config = read(manifest).config;
  assert.equal(config.registrationRecaptchaPreload, true);
  assert.equal(config.serverTechnicalLogs, true);
  assert.equal(config.serverNickname, true);
  assert.equal(config.serverBusinessIdentityCorrections, true);
  assert.deepEqual(config, JSON.parse(read(defines).SHOUTOUT_CONFIG));
  assert.throws(() => web.verifyBuild(config, read(manifest), devProject, out), /native-verification-required/);
  const pin = '--artifact-digest=' + digest(read(manifest));
  const hostingPath = join(dir, '.firebase-hosting-dev.json');
  await run('check', ...pilotChecks);
  await run('deploy', ...pilotChecks);
  assert(state.lines.some(line => line.includes(pin)));
  assert.equal(state.launches.length, 1);
  assert.equal(existsSync(hostingPath), false);
  await run('deploy', ...pilotChecks, pin, '--apply');
  assert.equal(state.launches.length, 2);
  const {hosting} = read(hostingPath);
  assert.equal(hosting.site, devProject);
  assert.equal(hosting.public, 'build/web-dev');
  assert.deepEqual(hosting.predeploy,
    [['node tools/web_environment.mjs check dev', ...preloadFlags, ...pilotChecks.slice(1), pin].join(' ')]);
  const hook = () => web.main(hosting.predeploy[0].split(' ').slice(2));
  process.env.GCLOUD_PROJECT = prodProject;
  assert.throws(hook, /Development tools only/);
  process.env.GCLOUD_PROJECT = devProject;
  process.env.RESOURCE_DIR = out;
  assert.throws(() => web.main(hosting.predeploy[0].split(' ').slice(2, -1)), /exact-evidence/);
  assert.throws(() => web.main(hosting.predeploy[0].split(' ').slice(2).filter(flag => flag !== '--technical-logs')),
    /registration-preload/);
  await hook();
  assert.equal(state.calls, 4);
  process.env.RESOURCE_DIR = dir;
  await assert.rejects(hook, /resource directory/);
  process.env.RESOURCE_DIR = out;
  writeFileSync(join(out, 'index.html'), 'replaced');
  await assert.rejects(hook, /exact-registration-artifact/);
  const replaced = {...read(manifest), files:web.fingerprint(out)};
  writeFileSync(manifest, JSON.stringify(replaced));
  await assert.rejects(hook, /artifact-digest-mismatch/);
  // Even a new pin for a self-consistent older profile must not disable oversight.
  delete replaced.config.serverTechnicalLogs;
  writeFileSync(join(out, 'app-config.json'), JSON.stringify(replaced.config));
  replaced.files = web.fingerprint(out);
  writeFileSync(manifest, JSON.stringify(replaced));
  const repinned = hosting.predeploy[0].split(' ').slice(2, -1).concat('--artifact-digest=' + digest(replaced));
  await assert.rejects(web.main(repinned), /native-preload-artifact/);
  assert.equal(state.launches.length, 2);
});

test('dirty or changed source, skipped CI and untrusted predeploy values block the preload release', async t => {
  const {manifest, read, run, state, web} = await preloadFixture(t);
  state.dirty = '?? untracked.txt';
  assert.throws(() => run('build'), /clean-source/);
  state.dirty = '';
  state.onBuild = () => { state.head = 'b'.repeat(40); };
  assert.throws(() => run('build'), /source-mismatch/);
  assert.equal(existsSync(manifest), false);
  state.head = pilotSha;
  state.onBuild = undefined;
  run('build');
  const evidence = {sourceCommit:pilotSha, ciRun:'123', artifactDigest:digest(read(manifest))};
  const options = {archive:true, identityPhase:'active', registrationPhase:'compatible', nicknamePhase:'active'};
  const stale = read(manifest).config;
  delete stale.serverTechnicalLogs;
  assert.throws(() => web.buildHostingConfig(stale, {}, {...options, preloadEvidence:evidence}), /preload-hosting-profile/);
  for (const patch of [{sourceCommit:'a'}, {ciRun:'123 & echo wrong'}, {artifactDigest:'wrong'}]) {
    assert.throws(() => web.buildHostingConfig(read(manifest).config, {},
      {...options, preloadEvidence:{...evidence, ...patch}}), /exact-evidence/);
  }
  assert.throws(() => web.buildHostingConfig(read(manifest).config, {}, options), /exact-evidence/);
  state.steps.find(item => item.name === 'Build web').conclusion = 'skipped';
  await assert.rejects(run('deploy', ...pilotChecks, '--artifact-digest=' + evidence.artifactDigest, '--apply'),
    /complete-exact-ci/);
  assert.equal(state.launches.length, 2);
});

test('archive web builds bind the committed DEV phase through deploy precheck; prod and old artifacts fail closed', () => {
  const capture = archiveWebConfig(actualDev, 'capture');
  assert.equal(capture.legalVersion, '2026-11-27'); assert.equal(capture.serverContentLifecycle, false);
  assert.equal(archiveWebConfig(actualDev, 'active').serverContentLifecycle, true);
  assert.equal(archiveWebConfig(actualDev).serverContentLifecycle, true);
  assert.equal(archiveWebConfig(actualDev, 'rollback').legalVersion, capture.legalVersion);
  assert.throws(() => archiveWebConfig(loadConfig('prod')), /explicit-dev/);
  const deploy = buildHostingConfig(capture, {}, { archive: true });
  assert.deepEqual(deploy.hosting.predeploy, ['node tools/web_environment.mjs check dev --archive']);
});

test('archive identity and disclosure stay inactive and require paired DEV legal policy', () => {
  assert.notEqual(actualDev.serverArchiveIdentity, true);
  for (const value of [null, 1, 'true']) assert.throws(() => validateConfig({ ...actualDev, serverArchiveIdentity: value }, 'dev'));
  assert.throws(() => validateConfig({ ...actualDev, serverArchiveIdentity: true }, 'dev'));
  assert.throws(() => validateConfig({ ...actualDev, archiveDisclosureEnabled: null }, 'dev'));
  assert.throws(() => validateConfig({ ...actualDev, legalVersion: null }, 'dev'));
  validateConfig({ ...actualDev, serverContentLifecycle: true, serverArchiveIdentity: true, archiveDisclosureEnabled: true, legalVersion: '2099-01-01' }, 'dev');
});

test('content lifecycle stays inactive and requires DEV managed reports and App Check', () => {
  assert.notEqual(actualDev.serverContentLifecycle, true);
  assert.throws(() => validateConfig({ ...actualDev, serverContentLifecycle: true, serverSpatialFeed: false }, 'dev'), /Content lifecycle requires/);
  assert.notEqual(loadConfig('prod').serverContentLifecycle, true);
  validateConfig({ ...actualDev, serverContentLifecycle: true }, 'dev');
  for (const value of [null, 'true', 1, {}, []]) assert.throws(() => validateConfig({ ...actualDev, serverContentLifecycle: value }, 'dev'));
  assert.throws(() => validateConfig({ ...actualDev, serverContentLifecycle: true }, 'prod'));
  assert.throws(() => validateConfig({ ...actualDev, serverContentLifecycle: true, appCheckSiteKey: undefined }, 'dev'));
});

test('Business review is enabled in DEV, strict and independently requires App Check', () => {
  assert.equal(actualDev.serverBusinessReview, true);
  assert.notEqual(loadConfig('prod').serverBusinessReview, true);
  for (const value of [null, 'true', 1, {}, []]) assert.throws(() => validateConfig({ ...actualDev, serverBusinessReview: value }, 'dev'));
  const disabled = { ...actualDev, ...Object.fromEntries(Object.keys(actualDev).filter(k => k.startsWith('server')).map(k => [k, false])) };
  delete disabled.appCheckSiteKey;
  assert.throws(() => validateConfig({ ...disabled, serverBusinessReview: true }, 'dev'));
});

test('content sanctions are enabled in DEV, strict and require App Check independently', () => {
  assert.equal(actualDev.serverContentSanctions, true);
  assert.notEqual(loadConfig('prod').serverContentSanctions, true);
  const omitted = { ...actualDev }; delete omitted.serverContentSanctions;
  assert.doesNotThrow(() => validateConfig(omitted, 'dev'));
  for (const value of [null, 'true', 1, {}, []]) assert.throws(() => validateConfig({ ...actualDev, serverContentSanctions: value }, 'dev'));
  const disabled = { ...actualDev, ...Object.fromEntries(Object.keys(actualDev).filter(k => k.startsWith('server')).map(k => [k, false])) };
  delete disabled.appCheckSiteKey;
  assert.throws(() => validateConfig({ ...disabled, serverContentSanctions: true }, 'dev'));
});

test('public report removal activates only DEV and validates its own App Check gate', () => {
  assert.equal(actualDev.serverPublicReportRemoval, true); assert.notEqual(loadConfig('prod').serverPublicReportRemoval, true);
  assert.doesNotThrow(() => validateConfig({ ...actualDev, serverPublicReportRemoval: true }, 'dev'));
  for (const value of [null, 'true', 1, {}, []]) assert.throws(() => validateConfig({ ...actualDev, serverPublicReportRemoval: value }, 'dev'));
  const disabled = { ...actualDev, ...Object.fromEntries(Object.keys(actualDev).filter(k => k.startsWith('server')).map(k => [k, false])) }; delete disabled.appCheckSiteKey;
  assert.throws(() => validateConfig({ ...disabled, serverPublicReportRemoval: true }, 'dev'));
});

test('content report decisions activate only DEV and require a strict App Check flag', () => {
  assert.equal(actualDev.serverContentReportDecisions, true); assert.notEqual(loadConfig('prod').serverContentReportDecisions, true);
  const defaults = { ...actualDev }; delete defaults.serverContentReportDecisions;
  assert.doesNotThrow(() => validateConfig(defaults, 'dev'));
  assert.doesNotThrow(() => validateConfig({ ...actualDev, serverContentReportDecisions: true }, 'dev'));
  for (const invalid of [null, 'true', 1, {}, []]) assert.throws(() => validateConfig({ ...actualDev, serverContentReportDecisions: invalid }, 'dev'));
  const disabled = { ...actualDev, ...Object.fromEntries(Object.keys(actualDev).filter(k => k.startsWith('server')).map(k => [k, false])) }; delete disabled.appCheckSiteKey;
  assert.throws(() => validateConfig({ ...disabled, serverContentReportDecisions: true }, 'dev'));
});

test('private report removal has a strict independent App Check flag and remains off in production', () => {
  assert.equal(actualDev.serverPrivateReportRemoval, true); assert.notEqual(loadConfig('prod').serverPrivateReportRemoval, true);
  const config = { ...actualDev }; delete config.serverPrivateReportRemoval;
  assert.doesNotThrow(() => validateConfig(config, 'dev'));
  for (const invalid of [null, 'true', 1, {}, []]) assert.throws(() => validateConfig({ ...config, serverPrivateReportRemoval: invalid }, 'dev'));
  const disabled = { ...config, ...Object.fromEntries(Object.keys(config).filter(k => k.startsWith('server')).map(k => [k, false])) }; delete disabled.appCheckSiteKey;
  assert.doesNotThrow(() => validateConfig(disabled, 'dev')); assert.throws(() => validateConfig({ ...disabled, serverPrivateReportRemoval: true }, 'dev'));
});
test('private reply deletion activates only DEV and validates its independent App Check gate', () => {
  assert.equal(actualDev.serverPrivateReplyDeletion, true);
  assert.notEqual(loadConfig('prod').serverPrivateReplyDeletion, true);
  const config = { ...actualDev }; delete config.serverPrivateReplyDeletion;
  assert.doesNotThrow(() => validateConfig(config, 'dev'));
  assert.doesNotThrow(() => validateConfig({ ...config, serverPrivateReplyDeletion: true }, 'dev'));
  for (const invalid of [null, 'true', 1, {}, []]) {
    assert.throws(() => validateConfig({ ...config, serverPrivateReplyDeletion: invalid }, 'dev'));
  }
  const disabled = { ...config, ...Object.fromEntries(Object.keys(config).filter(k => k.startsWith('server')).map(k => [k, false])) };
  delete disabled.appCheckSiteKey;
  assert.doesNotThrow(() => validateConfig(disabled, 'dev'));
  assert.throws(() => validateConfig({ ...disabled, serverPrivateReplyDeletion: true }, 'dev'));
});
test('movement activation remains DEV-only and depends on delta/news',()=>{
  assert.equal(actualDev.serverFeedMovement,true);assert.equal(loadConfig('prod').serverFeedMovement,false);
  for(const patch of [{serverFeedMovement:'yes'},{serverFeedNews:false},{serverDeltaFeed:false}])
    assert.throws(()=>validateConfig({...actualDev,...patch},'dev'));
  assert.throws(()=>validateConfig(actualDev,'prod'));
});
test('B4b news is active only in DEV and requires delta when enabled', () => {
  assert.equal(actualDev.serverFeedNews,true);assert.equal(loadConfig('prod').serverFeedNews,false);
  assert.doesNotThrow(()=>validateConfig({...actualDev,serverFeedNews:false,serverFeedMovement:false},'dev'));
  assert.doesNotThrow(()=>validateConfig({...actualDev,serverFeedNews:true},'dev'));
  assert.throws(()=>validateConfig({...actualDev,serverFeedNews:'true'},'dev'));
  assert.throws(()=>validateConfig({...actualDev,serverFeedNews:true,serverDeltaFeed:false},'dev'));
  assert.throws(()=>validateConfig({...actualDev,serverFeedNews:true},'prod'));
});
test('B4 delta client is enabled only in DEV and requires all parent-counter gateways', () => {
  assert.equal(actualDev.serverDeltaFeed, true);
  assert.notEqual(loadConfig('prod').serverDeltaFeed, true);
  assert.doesNotThrow(() => validateConfig({ ...actualDev, serverDeltaFeed: true }, 'dev'));
  for (const patch of [{ serverDeltaFeed: 'true' }, { serverDeltaFeed: true, serverUnreadFeed: false },
    { serverDeltaFeed: true, serverCommentCreation: false }, { serverDeltaFeed: true, serverCommentDeletion: false },
    { serverDeltaFeed: true, serverShoutSaves: false }]) assert.throws(() => validateConfig({ ...actualDev, ...patch }, 'dev'));
  assert.throws(() => validateConfig({ ...actualDev, serverDeltaFeed: true }, 'prod'));
});
// Individual optional-gateway tests must not inherit the active feed's
// dependencies. The complete actual DEV configuration is checked separately.
const dev = { ...actualDev, serverCompactFeed: false, serverBusinessReview: false, serverContentSanctions: false, serverPublicReportRemoval: false, serverContentReportDecisions: false, serverPrivateReportRemoval: false, serverFeedMovement:false, serverFeedNews: false, serverDeltaFeed: false, serverSpatialFeed: false, serverReadSynchronization: false, serverUnreadFeed: false };

test('B3 is enabled in DEV and requires the DEV spatial/read pair', () => {
  assert.equal(actualDev.serverUnreadFeed, true);
  const without = { ...actualDev, serverCompactFeed: false, serverFeedMovement:false, serverFeedNews: false, serverDeltaFeed: false }; delete without.serverUnreadFeed;
  assert.doesNotThrow(() => validateConfig(without, 'dev'));
  assert.doesNotThrow(() => validateConfig({ ...actualDev, serverUnreadFeed: true }, 'dev'));
  for (const options of [{ serverUnreadFeed: 'true' }, { serverUnreadFeed: true, serverReadSynchronization: false },
    { serverUnreadFeed: true, serverSpatialFeed: false }]) {
    assert.throws(() => validateConfig({ ...actualDev, ...options }, 'dev'));
  }
  assert.throws(() => validateConfig({ ...actualDev, serverUnreadFeed: true }, 'prod'));
});

test('read synchronization is enabled only in DEV and requires local tracking and App Check', () => {
  assert.equal(actualDev.serverReadSynchronization, true);
  const prod = loadConfig('prod'); assert.equal(prod.serverReadSynchronization, false);
  for (const value of [null, 'true', 1]) assert.throws(() => validateConfig({ ...dev, serverReadSynchronization: value }, 'dev'));
  assert.doesNotThrow(() => validateConfig({ ...dev, serverReadSynchronization: true }, 'dev'));
  assert.throws(() => validateConfig({ ...dev, serverReadSynchronization: true, localReadTracking: false }, 'dev'));
  assert.throws(() => validateConfig({ ...dev, serverReadSynchronization: true, appCheckSiteKey: undefined }, 'dev'));
  assert.throws(() => validateConfig({ ...prod, serverReadSynchronization: true, localReadTracking: true, appCheckSiteKey: 'x'.repeat(40) }, 'prod'));
});

test('local read tracking is a typed optional flag with production left disabled', () => {
  assert.equal(actualDev.localReadTracking, true);
  assert.notEqual(loadConfig('prod').localReadTracking, true);
  const without = { ...dev }; delete without.localReadTracking;
  assert.doesNotThrow(() => validateConfig(without, 'dev'));
  for (const value of [null, 'true', 1, {}]) assert.throws(() => validateConfig({ ...dev, localReadTracking: value }, 'dev'));
});

test('spatial feed defaults off and requires server gateways and App Check', () => {
  assert.equal(actualDev.serverSpatialFeed, true);
  assert.doesNotThrow(() => validateConfig(actualDev, 'dev'));
  const without = { ...dev }; delete without.serverSpatialFeed;
  assert.doesNotThrow(() => validateConfig(without, 'dev'));
  assert.doesNotThrow(() => validateConfig({ ...dev, serverSpatialFeed: true }, 'dev'));
  for (const invalid of [null, 'true', 1, {}]) assert.throws(() => validateConfig({ ...dev, serverSpatialFeed: invalid }, 'dev'));
  for (const key of ['serverShoutCreation', 'serverShoutReactions', 'serverShoutDeletion', 'serverAccountDeletionFinalization']) {
    assert.throws(() => validateConfig({ ...dev, serverSpatialFeed: true, [key]: false }, 'dev'));
  }
  assert.throws(() => validateConfig({ ...loadConfig('prod'), serverSpatialFeed: true }, 'prod'));
  assert.throws(() => validateConfig({ ...loadConfig('prod'), appCheckSiteKey: 'x'.repeat(40),
    serverSpatialFeed: true, serverShoutCreation: true, serverShoutReactions: true,
    serverShoutDeletion: true, serverAccountDeletionPreparation: true, serverAccountDeletionFinalization: true }, 'prod'));
});

test('account finalization defaults off and requires preparation and App Check', () => {
  const config = { ...dev }; delete config.serverAccountDeletionFinalization;
  assert.doesNotThrow(() => validateConfig(config, 'dev'));
  for (const invalid of [null, 'true', 1, {}]) assert.throws(() => validateConfig({ ...config, serverAccountDeletionFinalization: invalid }, 'dev'));
  assert.doesNotThrow(() => validateConfig({ ...config, serverAccountDeletionFinalization: true }, 'dev'));
  assert.throws(() => validateConfig({ ...config, serverAccountDeletionFinalization: true, serverAccountDeletionPreparation: false }, 'dev'));
  const disabled = { ...config }; delete disabled.appCheckSiteKey;
  for (const key of Object.keys(disabled).filter(key => key.startsWith('server'))) disabled[key] = false;
  assert.throws(() => validateConfig({ ...disabled, serverAccountDeletionPreparation: true, serverAccountDeletionFinalization: true }, 'dev'));
});

test('account deletion preparation defaults off and requires App Check and a boolean', () => {
  const withoutFlag = { ...dev, serverAccountDeletionFinalization: false }; delete withoutFlag.serverAccountDeletionPreparation;
  assert.doesNotThrow(() => validateConfig(withoutFlag, 'dev'));
  assert.doesNotThrow(() => validateConfig({ ...dev, serverAccountDeletionPreparation: false, serverAccountDeletionFinalization: false }, 'dev'));
  for (const invalid of [null, 'true', 1, {}]) assert.throws(() => validateConfig({ ...dev, serverAccountDeletionPreparation: invalid }, 'dev'));
  assert.doesNotThrow(() => validateConfig({ ...dev, serverAccountDeletionPreparation: true }, 'dev'));
  const disabled = { ...dev }; delete disabled.appCheckSiteKey;
  for (const key of Object.keys(disabled).filter(key => key.startsWith('server'))) disabled[key] = false;
  assert.throws(() => validateConfig({ ...disabled, serverAccountDeletionPreparation: true }, 'dev'));
});

test('Shout deletion defaults off and independently requires a boolean and App Check', () => {
  const config = { ...dev }; delete config.serverShoutDeletion;
  assert.doesNotThrow(() => validateConfig(config, 'dev'));
  assert.doesNotThrow(() => validateConfig({ ...config, serverShoutDeletion: true }, 'dev'));
  for (const invalid of [null, 'true', 1, {}]) assert.throws(() => validateConfig({ ...config, serverShoutDeletion: invalid }, 'dev'));
  const disabled = { ...config };
  for (const field of Object.keys(disabled).filter(key => key.startsWith('server'))) disabled[field] = false;
  delete disabled.appCheckSiteKey;
  assert.doesNotThrow(() => validateConfig(disabled, 'dev'));
  assert.throws(() => validateConfig({ ...disabled, serverShoutDeletion: true }, 'dev'));
});

test('comment deletion defaults off and independently requires a boolean and App Check', () => {
  const config = { ...dev };
  delete config.serverCommentDeletion;
  assert.doesNotThrow(() => validateConfig(config, 'dev'));
  assert.doesNotThrow(() => validateConfig({ ...config, serverCommentDeletion: true }, 'dev'));
  for (const invalid of [null, 'true', 1, {}]) {
    assert.throws(() => validateConfig({ ...config, serverCommentDeletion: invalid }, 'dev'));
  }
  const withoutAppCheck = { ...config };
  for (const key of ['serverPrivateReplyDeletion', 'serverShoutCreation', 'serverCommentCreation', 'serverPrivateReplyCreation',
    'serverShoutReactions', 'serverCommentReactions', 'serverShoutSaves', 'serverContentReports', 'serverShoutDeletion', 'serverArchivedReportLookup', 'serverAccountDeletionPreparation', 'serverAccountDeletionFinalization']) withoutAppCheck[key] = false;
  delete withoutAppCheck.appCheckSiteKey;
  assert.doesNotThrow(() => validateConfig(withoutAppCheck, 'dev'));
  assert.throws(() => validateConfig({ ...withoutAppCheck, serverCommentDeletion: true }, 'dev'));
});

test('content reports default off and independently require a boolean and App Check', () => {
  const config = { ...dev };
  delete config.serverContentReports;
  assert.doesNotThrow(() => validateConfig(config,'dev'));
  assert.doesNotThrow(() => validateConfig({...config,serverContentReports:true},'dev'));
  for (const invalid of [null, 'true', 1, {}]) {
    assert.throws(() => validateConfig({...config,serverContentReports:invalid},'dev'));
  }
  const withoutAppCheck = {...config,serverShoutCreation:false,serverCommentCreation:false,
    serverPrivateReplyCreation:false,serverShoutReactions:false,serverCommentReactions:false,serverShoutSaves:false,serverContentReports:false,serverPrivateReplyDeletion:false,serverCommentDeletion:false,serverShoutDeletion:false,serverArchivedReportLookup:false, serverAccountDeletionPreparation: false, serverAccountDeletionFinalization: false};
  delete withoutAppCheck.appCheckSiteKey;
  assert.doesNotThrow(() => validateConfig(withoutAppCheck,'dev'));
  assert.throws(() => validateConfig({...withoutAppCheck,serverContentReports:true},'dev'));
});

test('Shout saves default off and independently require App Check and a boolean', () => {
  const defaults = { ...dev };
  delete defaults.serverShoutSaves;
  assert.doesNotThrow(() => validateConfig(defaults, 'dev'));
  assert.doesNotThrow(() => validateConfig({ ...dev, serverShoutSaves: true }, 'dev'));
  assert.throws(() => validateConfig({ ...dev, serverShoutSaves: 'true' }, 'dev'));
  const config = { ...defaults, serverShoutCreation: false, serverCommentCreation: false,
    serverPrivateReplyCreation: false, serverShoutReactions: false, serverCommentReactions: false, serverContentReports: false, serverPrivateReplyDeletion: false, serverCommentDeletion: false, serverShoutDeletion: false, serverArchivedReportLookup: false, serverAccountDeletionPreparation: false, serverAccountDeletionFinalization: false };
  delete config.appCheckSiteKey;
  assert.doesNotThrow(() => validateConfig(config, 'dev'));
  assert.throws(() => validateConfig({ ...config, serverShoutSaves: true }, 'dev'));
});

test('web App Check configuration gates server publishing', () => {
  const withoutAppCheck = { ...dev, serverShoutCreation: false,
    serverCommentCreation: false, serverPrivateReplyCreation: false, serverShoutReactions: false, serverCommentReactions: false, serverShoutSaves: false, serverContentReports: false, serverPrivateReplyDeletion: false, serverCommentDeletion: false, serverShoutDeletion: false, serverArchivedReportLookup: false, serverAccountDeletionPreparation: false, serverAccountDeletionFinalization: false };
  delete withoutAppCheck.appCheckSiteKey;
  assert.throws(() => validateConfig({ ...withoutAppCheck, serverShoutCreation: true }, 'dev'));
  assert.throws(() => validateConfig({ ...dev, serverShoutCreation: 'true' }, 'dev'));
  assert.throws(() => validateConfig({ ...dev, appCheckSiteKey: '' }, 'dev'));
  assert.doesNotThrow(() => validateConfig({ ...dev,
    appCheckSiteKey: 'test-only-recaptcha-enterprise-key', serverShoutCreation: true }, 'dev'));
  assert.throws(() => validateConfig({ ...withoutAppCheck, serverShoutCreation: false, serverCommentCreation: true }, 'dev'));
  assert.throws(() => validateConfig({ ...dev, serverCommentCreation: 'true' }, 'dev'));
  assert.doesNotThrow(() => validateConfig({ ...dev, serverCommentCreation: true }, 'dev'));
  assert.throws(() => validateConfig({ ...withoutAppCheck, serverShoutCreation: false, serverCommentCreation: false, serverPrivateReplyCreation: true }, 'dev'));
  assert.throws(() => validateConfig({ ...dev, serverPrivateReplyCreation: 'true' }, 'dev'));
  assert.doesNotThrow(() => validateConfig({ ...dev, serverPrivateReplyCreation: true }, 'dev'));
});
const prod = {
  ...dev, ...Object.fromEntries(Object.keys(dev).filter(k => k.startsWith('server') || k === 'localReadTracking').map(k => [k, false])),
  environment: 'prod', appUrl: 'https://go.shoutout-app.eu',
  hostingSite: 'example-shoutout-live', firebase: {
    ...dev.firebase, apiKey: 'test-only-api-key', projectId: prodProject,
    messagingSenderId: '123456789000', appId: '1:123456789000:web:abc123',
    authDomain: `${prodProject}.firebaseapp.com`,
    storageBucket: `${prodProject}.firebasestorage.app`,
  },
};

test('comment reactions have an independent optional flag requiring App Check', () => {
  const defaults = { ...dev };
  delete defaults.serverCommentReactions;
  assert.doesNotThrow(() => validateConfig(defaults, 'dev'));
  assert.doesNotThrow(() => validateConfig({ ...defaults, serverCommentReactions: true }, 'dev'));
  assert.throws(() => validateConfig({ ...defaults, serverCommentReactions: 'true' }, 'dev'));
  const config = { ...defaults, serverShoutCreation: false, serverCommentCreation: false,
    serverPrivateReplyCreation: false, serverShoutReactions: false, serverCommentReactions: true, serverShoutSaves: false, serverContentReports: false, serverPrivateReplyDeletion: false, serverCommentDeletion: false, serverShoutDeletion: false, serverArchivedReportLookup: false, serverAccountDeletionPreparation: false, serverAccountDeletionFinalization: false };
  delete config.appCheckSiteKey;
  assert.throws(() => validateConfig(config, 'dev'));
});

test('Shout reactions remain optional and require a boolean and App Check', () => {
  const defaults = { ...dev };
  delete defaults.serverShoutReactions;
  assert.doesNotThrow(() => validateConfig(defaults, 'dev'));
  assert.doesNotThrow(() => validateConfig({ ...dev, serverShoutReactions: true }, 'dev'));
  assert.throws(() => validateConfig({ ...dev, serverShoutReactions: 'true' }, 'dev'));
  const config = { ...dev, serverShoutCreation: false, serverCommentCreation: false,
    serverPrivateReplyCreation: false, serverShoutReactions: true, serverCommentReactions: false, serverShoutSaves: false, serverContentReports: false, serverPrivateReplyDeletion: false, serverCommentDeletion: false, serverShoutDeletion: false, serverArchivedReportLookup: false, serverAccountDeletionPreparation: false, serverAccountDeletionFinalization: false };
  delete config.appCheckSiteKey;
  assert.throws(() => validateConfig(config, 'dev'));
});

test('production accepts the shared project with a separate app site and rejects unsafe configurations', () => {
  assert.equal(validateConfig(prod, 'prod'), prod);
  assert.throws(() => validateConfig(dev, 'prod'));
  const example = JSON.parse(readFileSync(join(root, 'config/prod.json.example'), 'utf8'));
  assert.throws(() => validateConfig(example, 'prod'));
  for (const projectId of [devProject, 'unapproved-project']) {
    assert.throws(() => validateConfig({ ...prod, firebase: {
      ...prod.firebase, projectId, authDomain: `${projectId}.firebaseapp.com`,
      storageBucket: `${projectId}.firebasestorage.app`,
    } }, 'prod'));
  }
  for (const hostingSite of [presentationSite, devProject, '']) {
    assert.throws(() => validateConfig({ ...prod, hostingSite }, 'prod'));
  }
  assert.throws(() => validateConfig({ ...prod, appUrl: dev.appUrl }, 'prod'));
  assert.throws(() => validateConfig({ ...prod, firebase: { ...prod.firebase,
    messagingSenderId: dev.firebase.messagingSenderId, appId: dev.firebase.appId,
  } }, 'prod'));
  assert.throws(() => validateConfig({ ...prod, firebase: { ...prod.firebase, messagingSenderId: '0' } }, 'prod'));
});

test('Hosting configuration keeps the application separate from the landing site', () => {
  const presentation = JSON.parse(readFileSync(join(root, 'presentation/firebase.json'), 'utf8'));
  assert.equal(presentation.hosting.site, presentationSite);
  const base = JSON.parse(readFileSync(join(root, 'firebase.json'), 'utf8')).hosting;
  const config = buildHostingConfig(prod, { ...base, target: 'landing' });
  assert.deepEqual(Object.keys(config), ['hosting']);
  assert.equal(config.hosting.site, prod.hostingSite);
  assert.notEqual(config.hosting.site, presentation.hosting.site);
  assert.equal(config.hosting.public, 'build/web-prod');
  assert.equal(config.hosting.target, undefined);
  assert.deepEqual(config.hosting.predeploy, ['node tools/web_environment.mjs check prod']);
  assert.deepEqual(buildHostingConfig(dev, base).hosting, base);
  assert.throws(() => buildHostingConfig({ ...prod, hostingSite: presentationSite }, base));
});

test('deployment rejects wrong target, debug builds, changed configuration and changed files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'shoutout-build-'));
  try {
    writeFileSync(join(dir, 'main.dart.js'), 'test compiled application');
    const manifest = { mode: 'release', config: dev, files: fingerprint(dir) };
    assert.doesNotThrow(() => verifyBuild(dev, manifest, devProject, dir));
    for (const project of [undefined, prodProject, 'unapproved-project']) {
      assert.throws(() => verifyBuild(dev, manifest, project, dir));
    }
    assert.throws(() => verifyBuild(dev, { ...manifest, mode: 'debug' }, devProject, dir));
    assert.throws(() => verifyBuild(prod, manifest, prod.firebase.projectId, dir));
    writeFileSync(join(dir, 'main.dart.js'), 'changed application');
    assert.throws(() => verifyBuild(dev, manifest, devProject, dir));
    writeFileSync(join(dir, 'main.dart.js'), 'test compiled application');
    writeFileSync(join(dir, 'unexpected.json'), '{}');
    assert.throws(() => verifyBuild(dev, manifest, devProject, dir));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('development guard rejects non-dev credentials before Admin SDK initialization', () => {
  assert.doesNotThrow(() => assertDevelopmentProject(devProject));
  const dir = mkdtempSync(join(tmpdir(), 'shoutout-credentials-'));
  try {
    for (const project of [prodProject, 'unapproved-project', undefined]) {
      assert.throws(() => assertDevelopmentProject(project));
      const key = join(dir, 'fake.json');
      writeFileSync(key, JSON.stringify({ project_id: project }));
      for (const script of ['enable_test_user_tutorial.mjs', 'round_shout_locations.mjs', 'set_moderator.mjs']) {
        const result = spawnSync(process.execPath, [join(root, 'tools', script), 'test@example.invalid'], {
          env: { ...process.env, FIREBASE_SERVICE_ACCOUNT_PATH: key }, encoding: 'utf8',
        });
        assert.notEqual(result.status, 0, script);
        assert.match(result.stderr, /Development tools only support/, script);
      }
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('unknown environment exits before launching Flutter', () => {
  const result = spawnSync(process.execPath, [join(root, 'tools/web_environment.mjs'), 'build', 'unknown'], { encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Expected dev or prod/);
});

test('App Check probe cannot be included in production or non-build commands', () => {
  for (const args of [['build', 'prod'], ['prepare', 'dev'], ['deploy', 'dev']]) {
    const result = spawnSync(process.execPath, [join(root, 'tools/web_environment.mjs'), ...args, '--app-check-probe'], { encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /build dev only/);
  }
});

test('development probe never displays an attestation token or initializes production', async () => {
  const source = readFileSync(join(root, 'tools/app_check_probe.html'), 'utf8')
    .match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/^\s*import .*;$/gm, '');
  for (const config of [dev, prod]) {
    const elements = new Map([
      ['#result', {textContent: ''}], ['#run', {}], ['#site-key', {value: 'test-only-public-site-key'}],
    ]);
    let starts = 0;
    let calls = 0;
    await runInNewContext(`(async()=>{${source}; await button.onclick();})()`, {
      document: {querySelector: key => elements.get(key)},
      window: {appCheckDiagnosticError: null},
      initializeApp: () => {starts++;return {};},
      initializeAppCheck: () => ({}),
      ReCaptchaEnterpriseProvider: function () {},
      getToken: async () => ({token:'private-attestation-token'}),
      fetch: async url => url === '/app-config.json'
        ? {json: async () => config}
        : (calls++, {status:401,json:async()=>({error:{message:'Authentication is required.'}})}),
    });
    const displayed = elements.get('#result').textContent;
    assert.equal(displayed.includes('private-attestation-token'), false);
    assert.equal(starts, config === dev ? 1 : 0);
    assert.equal(calls, config === dev ? 1 : 0);
  }
});

test('auth action uses supplied project and rejects missing config or cross-environment hosts', async () => {
  const source = readFileSync(join(root, 'web/auth-action.html'), 'utf8')
    .match(/<script type="module">([\s\S]*?)<\/script>/)[1]
    .replace(/\bimport\(/g, 'importSdk(');
  for (const [config, hostname, allowed] of [
    [dev, 'shoutout-dev-46c81.web.app', true],
    [prod, 'go.shoutout-app.eu', true],
    [dev, 'go.shoutout-app.eu', false],
    [prod, 'shoutout-dev-46c81.web.app', false],
    [{ ...prod, firebase: dev.firebase }, 'go.shoutout-app.eu', false],
    [{ ...prod, hostingSite: presentationSite }, 'go.shoutout-app.eu', false],
    [{ ...prod, hostingSite: '' }, 'go.shoutout-app.eu', false],
    [prod, 'shoutout-app.eu', false],
    [{ ...prod, firebase: { ...prod.firebase, projectId: 'unapproved-project',
      authDomain: 'unapproved-project.firebaseapp.com' } }, 'go.shoutout-app.eu', false],
    [null, 'go.shoutout-app.eu', false],
  ]) {
    const elements = new Map();
    const initialized = [];
    const applied = [];
    const getElement = key => {
      if (!elements.has(key)) elements.set(key, { hidden: true, addEventListener() {}, setAttribute() {}, querySelector: () => ({}), value: '' });
      return elements.get(key);
    };
    await runInNewContext(`(async () => { ${source} })()`, {
      document: { documentElement: {}, querySelector: getElement },
      navigator: { language: 'en' },
      location: { hostname, search: '?mode=verifyEmail&oobCode=test-only' },
      URLSearchParams,
      setTimeout,
      clearTimeout,
      fetch: async () => ({ ok: !!config, json: async () => config }),
      importSdk: async () => ({
        initializeApp: value => { initialized.push(value); return {}; },
        initializeAuth: () => ({}),
        inMemoryPersistence: {},
        initializeAppCheck: () => ({}),
        ReCaptchaEnterpriseProvider: function () {},
        getToken: async () => ({token: 'synthetic-only'}),
        applyActionCode: async (_, code) => { applied.push(code); },
      }),
    });
    assert.equal(initialized.length, allowed ? 1 : 0);
    assert.equal(applied.length, allowed ? 1 : 0);
    if (allowed) assert.equal(initialized[0].projectId, config.firebase.projectId);
    else assert.equal(getElement('#title').textContent, 'Verification configuration is unavailable');
  }
});


test('archived report lookup is gated by a strict boolean and App Check', () => {
  assert.doesNotThrow(() => validateConfig({ ...dev, serverArchivedReportLookup: true }, 'dev'));
  for (const invalid of [null, 'true', 1]) assert.throws(() => validateConfig({ ...dev, serverArchivedReportLookup: invalid }, 'dev'));
  const disabled = { ...dev };
  for (const key of Object.keys(disabled).filter(key => key.startsWith('server'))) disabled[key] = false;
  delete disabled.appCheckSiteKey;
  assert.throws(() => validateConfig({ ...disabled, serverArchivedReportLookup: true }, 'dev'));
});

test('moderation queue requires a strict boolean and the full managed DEV client', () => {
  assert.equal(actualDev.serverModerationQueue, false);
  assert.equal(archiveWebConfig(actualDev).serverModerationQueue, true);
  const candidate = { ...actualDev, serverModerationQueue: true, serverContentLifecycle: true };
  assert.doesNotThrow(() => validateConfig(candidate, 'dev'));
  for (const patch of [
    { serverModerationQueue: 'true' }, { serverContentLifecycle: false }, { serverContentSanctions: false },
    { serverContentReportDecisions: false }, { serverPublicReportRemoval: false }, { environment: 'prod' }, { appCheckSiteKey: '' },
  ]) assert.throws(() => validateConfig({ ...candidate, ...patch }, 'dev'));
});

test('managed production active/rollback profiles enforce the complete client contract and exact target', () => {
  const base = loadConfig('prod'), before = JSON.stringify(base);
  for (const phase of ['active', 'rollback']) {
    const config = productionWebConfig(base, { phase, planDigest: 'a'.repeat(64), appCheckSiteKey: 'synthetic_production_site_key_1234567890' });
    assert.equal(validateProductionWebProfile(config), true);
    validateConfig(config, 'prod');
    assert.equal(config.serverCompactFeed, phase === 'active');
    assert.equal(config.serverBusinessIdentityCorrections, phase === 'active');
    assert(config.serverBusinessBranchPremium && config.serverContentLifecycle && config.serverModerationQueue);
    for (const key of productionContract.features) {
      for (const value of [undefined, null, 'true', !config[key]]) assert.throws(() => validateConfig({ ...config, [key]: value }, 'prod'));
    }
    for (const patch of [{runtimeProfile:'off'}, {runtimeProfile:'typo'}, {productionReleasePhase:'off'},
      {productionPlanDigest:''}, {productionPlanDigest:'x'.repeat(64)}, {appCheckSiteKey:null},
      {firebase:actualDev.firebase}, {environment:'dev'}, {hostingSite:presentationSite}, {hostingSite:'arbitrary-live'},
      {appUrl:actualDev.appUrl}, {legalVersion:'2026-07-25'}]) assert.throws(() => validateConfig({...config,...patch},'prod'));
  }
  assert.equal(JSON.stringify(base), before);
  assert.equal(base.runtimeProfile, 'off');
  assert.equal(validateProductionWebProfile(base), false);
});
test('an off or partial production profile is never a release; checked artifact fingerprints remain mandatory', () => {
  assert.throws(() => main(['build', 'prod']), /production-managed-release-required/);
  const dir = mkdtempSync(join(tmpdir(), 'shoutout-production-profile-'));
  try {
    writeFileSync(join(dir, 'main.dart.js'), 'owned synthetic local build');
    const off = loadConfig('prod');
    assert.throws(() => verifyBuild(off, {mode:'release',config:off,files:fingerprint(dir)}, prodProject, dir), /production-managed-release-required/);
    const config = productionWebConfig(off, {phase:'active',planDigest:'a'.repeat(64),appCheckSiteKey:'synthetic_production_site_key_1234567890'});
    const manifest = {mode:'release',config,files:fingerprint(dir)};
    verifyBuild(config, manifest, prodProject, dir);
    assert.throws(() => verifyBuild(config, manifest, devProject, dir));
    const rollback = productionWebConfig(off, {phase:'rollback',planDigest:'a'.repeat(64),appCheckSiteKey:config.appCheckSiteKey});
    assert.throws(() => verifyBuild(rollback, manifest, prodProject, dir));
    writeFileSync(join(dir, 'main.dart.js'), 'modified');
    assert.throws(() => verifyBuild(config, manifest, prodProject, dir));
    assert.throws(() => assertDevelopmentProject(prodProject));
  } finally { rmSync(dir, {recursive:true,force:true}); }
});

test('production preparation never borrows a DEV overlay or activates the tracked production default', () => {
  const base = loadConfig('prod');
  const config = productionWebConfig(base, {phase:'active',planDigest:'a'.repeat(64),appCheckSiteKey:'synthetic_production_site_key_1234567890'});
  assert.throws(() => productionWebConfig(loadConfig('dev'), {phase:'active',planDigest:'a'.repeat(64),appCheckSiteKey:config.appCheckSiteKey}));
  assert.throws(() => archiveWebConfig(config));
  assert.throws(() => validateConfig({...config,runtimeProfile:null}, 'prod'));
  assert.throws(() => validateConfig({...config,serverUnknownFeature:true}, 'prod'));
  assert.equal(loadConfig('prod').runtimeProfile, 'off');
});
