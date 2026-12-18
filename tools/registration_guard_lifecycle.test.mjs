import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve, join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {normalizeRegistrationGuardAuth} from './registration_guard_auth_read.mjs';
import {makeRegistrationGuardTransitionPlan, registrationInstallationProof} from './registration_guard_transition.mjs';
import {runRegistrationGuardWindow, createRegistrationGuardWindowAdapter, registrationGuardJournalDirectory} from './registration_guard_window.mjs';
import {handoverRegistrationGuard, inspectRegistrationGuardHandover, watchRegistrationGuard} from './registration_guard_lifecycle.mjs';
const clone = structuredClone;
async function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'guard-lifecycle-'));t.after(() => {assert(root.startsWith(join(tmpdir(), 'guard-lifecycle-')));rmSync(root, {recursive: true, force: true});});
  let now = 1797552000000, installation = null, endpoint = null, patches = 0;
  const metadata = {config: {name: 'projects/696035472864/config', subtype: 'IDENTITY_PLATFORM', signIn: {email: {enabled: true, passwordRequired: true}}},
    defaults: {}, oidc: {}, saml: {}, tenants: {}, observedAt: now};
  const sourceCommit = 'a'.repeat(40), release = {sourceCommit, artifactDigest: 'b'.repeat(64), operatorDigest: 'c'.repeat(64),
    ci: {headSha: sourceCommit, status: 'completed', conclusion: 'success', full: true, runId: '123'}};
  const plan = makeRegistrationGuardTransitionPlan({snapshot: {...normalizeRegistrationGuardAuth(metadata), appCheckMode: 'OFF', endpoint, installation},
    release, scopeId: 'dev-' + 'd'.repeat(32), keyFingerprint: 'e'.repeat(64), exclusiveAdministration: true, now});
  const send = async (method, url, body) => {
    if (method === 'PATCH') {metadata.config.blockingFunctions = clone(body.blockingFunctions);patches++;return {status: 200, body: {}};}
    const key = {config: 'config', defaultSupportedIdpConfigs: 'defaults', oauthIdpConfigs: 'oidc', inboundSamlConfigs: 'saml', tenants: 'tenants'}[new URL(url).pathname.split('/').at(-1)];
    return {status: 200, body: clone(metadata[key])};
  };
  const createAdapter = ({authorize}) => createRegistrationGuardWindowAdapter({plan, send, authorize, clock: () => now,
    inspectOther: async () => ({projectId: plan.target.projectId, number: plan.target.number, observedAt: now, appCheckMode: 'OFF', endpoint, installation}),
    mutateOther: async command => {
      if (command === 'install') installation = {proof: registrationInstallationProof(plan), mode: 'paused', retired: false};
      if (command === 'stage') endpoint = {uri: plan.endpointUri, artifactDigest: release.artifactDigest, keyFingerprint: plan.policy.keyFingerprint,
        resources: plan.resources, transport: 'https-with-sdk-blocking-verifier', policy: plan.policy};
      if (command === 'arm') installation.mode = 'enforce';if (command === 'pause') installation.mode = 'paused';
      if (command === 'seal') installation.retired = true;if (command === 'remove-endpoint') endpoint = null;
    }});
  const verifyRelease = async () => ({...release, full: true});
  const options = {root, plan, createAdapter, verifyRelease, clock: () => now};
  const step = command => runRegistrationGuardWindow({...options, command});
  for (const command of ['install', 'stage', 'arm', 'attach']) await step(command);
  const acceptance = {version: 1, planDigest: plan.digest, checkedAt: now, ownerAccepted: true, personal: true, business: true, rejectedWhilePaused: true, pilotServerDigest: 'f'.repeat(64)};
  const inspectWorkers = async () => ({planDigest: plan.digest, ready: true, digest: '1'.repeat(64)});
  return {root, plan, options, acceptance, inspectWorkers, step, patches: () => patches, metadata,
    handover: extra => handoverRegistrationGuard({...options, acceptance, inspectWorkers, ...extra}), advance: ms => now += ms,
    steady: () => JSON.parse(readFileSync(resolve(registrationGuardJournalDirectory(root), plan.policy.scopeId + '-steady.json'), 'utf8'))};
}
test('accepted full proof hands over without another PATCH; the watchdog exits and later emergency withdrawal remains possible', async t => {
  const f = await fixture(t);assert.equal(f.patches(), 1);
  assert.equal((await f.handover()).handedOver, true);assert.equal(f.patches(), 1);assert.equal(f.steady().phase, 'active');
  f.advance(1800001);assert.equal((await watchRegistrationGuard({...f.options, pause: async () => assert.fail('must exit')})).reason, 'handover');
  await f.step('detach');assert.equal(f.patches(), 2);assert.equal(f.metadata.config.blockingFunctions.triggers.beforeCreate, undefined);
  assert.equal(f.steady().phase, 'withdrawn');assert.equal((await inspectRegistrationGuardHandover(f.options)).handedOver, false);
  await f.step('pause');await f.step('seal');await f.step('remove-endpoint');
});
for (const stage of ['prepared', 'closed']) test('handover recovery after ' + stage + ' checkpoint never creates a second Auth mutation', async t => {
  const f = await fixture(t);await assert.rejects(f.handover({afterCheckpoint: async at => {if (at === stage) throw Error('lost-local-ack');}}), /lost-local-ack/);
  assert.equal(f.steady().phase, 'prepared');f.advance(stage === 'closed' ? 1800001 : 1);
  const result = await f.handover();assert.equal(result.handedOver, true);assert.equal(f.patches(), 1);assert.equal(f.steady().phase, 'active');
});
test('missing owner acceptance or maintenance proof cannot close the activation window', async t => {
  const f = await fixture(t);
  await assert.rejects(f.handover({acceptance: {...f.acceptance, ownerAccepted: false}}), /pilot-acceptance/);
  await assert.rejects(f.handover({inspectWorkers: async () => ({ready: false})}), /maintenance-unproved/);
  assert.equal((await inspectRegistrationGuardHandover(f.options)).handedOver, false);assert.equal(f.patches(), 1);
});
test('expiry withdraws the owned hook once and cannot complete an uncommitted handover', async t => {
  const f = await fixture(t);await assert.rejects(f.handover({afterCheckpoint: async () => {throw Error('before-close');}}), /before-close/);
  f.advance(1800000);const result = await watchRegistrationGuard(f.options);assert.equal(result.reason, 'expired');assert.equal(f.patches(), 2);
  await assert.rejects(f.handover(), /window-or-pending|expired/);assert.equal(f.patches(), 2);
});
test('a pending or stopped transition cannot be accepted as steady operation', async t => {
  const f = await fixture(t);await f.step('stop');await assert.rejects(f.handover(), /window-or-pending/);assert.equal(f.patches(), 1);
});
test('primary checkout and frozen worktree share the same journal outside build', t => {
  const root = mkdtempSync(join(tmpdir(), 'guard-worktrees-'));t.after(() => rmSync(root, {recursive: true, force: true}));
  const git = args => execFileSync('git', args, {cwd: root, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']});
  git(['init', '-q']);writeFileSync(join(root, 'README.md'), 'fixture');git(['add', '.']);
  git(['-c', 'user.name=Local test', '-c', 'user.email=synthetic@example.test', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture']);
  const frozen = join(root, 'build', 'release');git(['worktree', 'add', '--detach', frozen, 'HEAD']);
  assert.equal(registrationGuardJournalDirectory(root), registrationGuardJournalDirectory(frozen));
  assert.equal(registrationGuardJournalDirectory(frozen), resolve(root, 'docs/local/registration-guard-window'));
});
