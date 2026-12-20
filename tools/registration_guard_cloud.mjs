// Concrete cloud/Firestore capabilities. RPC and SDK objects are injected;
// construction alone does not read credentials or change external state.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {registrationDevTarget, registrationDevResources} from '../functions/registration_guard_profile.js';
import {validateRegistrationRuntimeConfiguration, registrationGuardSecretName, registrationGuardEnvironment as fields} from '../functions/registration_guard_configuration.js';
import {inspectOptionalRegistrationInstallation, installRegistrationGuard, setRegistrationGuardMode,
  sealRegistrationInstallation} from '../functions/registration_guard_installation.js';
import {registrationInstallationProof, validateRegistrationGuardTransitionPlan, registrationTransitionDigest, RegistrationGuardNotSent} from './registration_guard_transition.mjs';
import {createRegistrationGuardWindowAdapter} from './registration_guard_window.mjs';

export const registrationGuardFunction = 'registrationCreateGuardDev';
export const registrationGuardCodebase = 'registration-guard';
const target = registrationDevTarget, location = `projects/${target.projectId}/locations/${target.region}`;
const base = `https://cloudfunctions.googleapis.com/v2/${location}/functions`;
const fail = reason => {throw Error('registration-cloud-' + reason);};
export const guardBytesHash = bytes => createHash('sha256').update(bytes).digest('hex');
const equal = (a, b) => registrationTransitionDigest(a) === registrationTransitionDigest(b);
const stable = value => JSON.stringify(value, (_, row) => row && typeof row === 'object' && !Array.isArray(row)
  ? Object.fromEntries(Object.keys(row).sort().map(key => [key, row[key]])) : row);

export function registrationGuardRuntimeConfiguration(plan, context) {
  validateRegistrationGuardTransitionPlan(plan);
  if (!context || Object.keys(context).sort().join(',') !== 'runtimeAccount,runtimeUniqueId,secretVersion') fail('runtime-context');
  return validateRegistrationRuntimeConfiguration({version: 1, policy: plan.policy,
    proof: registrationInstallationProof(plan), ...context});
}
export function registrationGuardRuntimeEnvironment(plan, context, {maintenance = false} = {}) {
  const config = registrationGuardRuntimeConfiguration(plan, context);
  return {[maintenance ? fields.maintenance : fields.enabled]: 'true', [fields.config]: stable(config)};
}
export function registrationGuardDeploymentEnvironment(plan, context) {
  return {...registrationGuardRuntimeEnvironment(plan, context),
    [`FIREBASE_SECRET_REF_${registrationGuardSecretName}`]: `${registrationGuardSecretName}:${context.secretVersion}`};
}
export function registrationGuardEnvironmentFile(env) {
  return Object.entries(env).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => {
    if (!/^[A-Z][A-Z0-9_]+$/.test(key) || typeof value !== 'string' || /['\r\n\0]/.test(value)) fail('environment-value');
    return `${key}='${value}'`;
  }).join('\n') + '\n';
}
export function registrationGuardArchiveHashes(bytes, exec = execFileSync) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength > 8 * 1024 * 1024) fail('source-archive-size');
  const script = "import sys,io,zipfile,json,hashlib;z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()));a=[x for x in z.infolist() if not x.is_dir()];n=[x.orig_filename for x in a];assert len(a)<=512 and len(n)==len(set(n)) and sum(x.file_size for x in a)<=16*1024*1024;assert all(not x.startswith('/') and chr(92) not in x and not any(p in ['.','..',''] for p in x.split('/')) for x in n);assert all(x.orig_filename==x.filename for x in a);print(json.dumps({x.filename:hashlib.sha256(z.read(x)).hexdigest() for x in a}))";
  try {return JSON.parse(exec('python', ['-c', script], {input: bytes, encoding: 'utf8', windowsHide: true,
    timeout: 10000, maxBuffer: 2 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe']}));} catch {fail('source-archive-invalid');}
}
export function assertRegistrationGuardSource(hashes, manifest, environment) {
  const expected = {...manifest.files, [`.env.${target.projectId}`]: guardBytesHash(registrationGuardEnvironmentFile(environment))};
  if (!hashes || Object.keys(hashes).length !== Object.keys(expected).length) fail('source-file-set');
  let prefix;
  for (const [file, hash] of Object.entries(expected)) {
    const matches = Object.keys(hashes).filter(path => path === file || path.endsWith('/' + file));
    if (matches.length !== 1 || hashes[matches[0]] !== hash) fail('source-bytes');
    const parent = matches[0].slice(0, -file.length);if (prefix !== undefined && parent !== prefix) fail('source-root');prefix = parent;
  }
}
function manifestBinding(plan, manifest) {
  if (manifest?.projectId !== target.projectId || manifest.sourceCommit !== plan.release.sourceCommit ||
      registrationTransitionDigest(manifest) !== plan.release.artifactDigest) fail('manifest-binding');
}
async function get(send, url, {missing = false} = {}) {
  const response = await send('GET', url);
  if (missing && response.status === 404) return null;
  if (response.status !== 200 || response.body?.nextPageToken) fail('metadata-http-' + Number(response.status));
  return response.body;
}
export async function collectRegistrationGuardEndpoint({send, plan, manifest, context, archiveHashes = registrationGuardArchiveHashes}) {
  manifestBinding(plan, manifest);const configuration = registrationGuardRuntimeConfiguration(plan, context);
  const fn = await get(send, base + '/' + registrationGuardFunction, {missing: true});
  if (fn === null) return {endpoint: null, evidence: null};
  const s = fn.serviceConfig, b = fn.buildConfig, source = b?.sourceProvenance?.resolvedStorageSource ?? b?.source?.storageSource;
  if (fn.name !== `${location}/functions/${registrationGuardFunction}` || fn.state !== 'ACTIVE' || fn.environment !== 'GEN_2' || fn.eventTrigger ||
      b?.runtime !== 'nodejs22' || b.entryPoint !== registrationGuardFunction || !s ||
      b.workerPool || Object.entries(b.environmentVariables ?? {}).some(([key, value]) => key !== 'GOOGLE_NODE_RUN_SCRIPTS' || value !== '') ||
      !['256Mi', '256MiB', '256M'].includes(s.availableMemory) || String(s.availableCpu) !== '1' ||
      (s.minInstanceCount ?? 0) !== 0 || s.maxInstanceCount !== 1 || s.maxInstanceRequestConcurrency !== 1 || s.timeoutSeconds !== 7 ||
      s.serviceAccountEmail !== context.runtimeAccount || s.ingressSettings !== 'ALLOW_ALL' || !s.revision || s.vpcConnector ||
      !new RegExp(`^projects/(${target.projectId}|${target.number})/locations/${target.region}/services/[a-z][a-z0-9-]{0,62}$`).test(s.service ?? '')) fail('endpoint-runtime');
  const environment = registrationGuardRuntimeEnvironment(plan, context), observed = s.environmentVariables ?? {};
  let actualConfiguration;try {actualConfiguration = JSON.parse(observed[fields.config] ?? 'null');} catch {fail('endpoint-environment');}
  if (observed.FIREBASE_CONFIG) {
    let firebase;try {firebase = JSON.parse(observed.FIREBASE_CONFIG);} catch {fail('endpoint-project-config');}
    if (firebase?.projectId !== target.projectId || firebase.credential) fail('endpoint-project-config');
  }
  if (!equal(actualConfiguration, configuration) || observed[fields.enabled] !== 'true') fail('endpoint-environment');
  // SDK/platform metadata is optional across existing revisions. When exposed,
  // these two values must describe this exact Function, not a foreign trigger.
  const platformMetadata = {FUNCTION_REGION: target.region,
    EVENTARC_CLOUD_EVENT_SOURCE: `${location}/services/${registrationGuardFunction}`};
  const platformFields = ['GCLOUD_PROJECT', 'GOOGLE_CLOUD_PROJECT', 'FIREBASE_CONFIG', 'FUNCTION_TARGET', 'FUNCTION_SIGNATURE_TYPE', 'LOG_EXECUTION_ID',
    ...Object.keys(platformMetadata)];
  if (Object.keys(observed).some(key => !Object.hasOwn(environment, key) && !platformFields.includes(key)) ||
      Object.entries(platformMetadata).some(([key, value]) => Object.hasOwn(observed, key) && observed[key] !== value) ||
      ['GCLOUD_PROJECT', 'GOOGLE_CLOUD_PROJECT'].some(key => observed[key] && observed[key] !== target.projectId) ||
      observed.FUNCTION_TARGET && observed.FUNCTION_TARGET !== registrationGuardFunction ||
      observed.FUNCTION_SIGNATURE_TYPE && observed.FUNCTION_SIGNATURE_TYPE !== 'http') fail('endpoint-environment');
  if (s.secretVolumes?.length || s.secretEnvironmentVariables?.length !== 1) fail('endpoint-secret');
  const secret = s.secretEnvironmentVariables[0];
  if (secret.key !== registrationGuardSecretName || secret.secret !== registrationGuardSecretName ||
      ![target.projectId, target.number].includes(String(secret.projectId)) || secret.version !== context.secretVersion) fail('endpoint-secret');
  if (!source || !new RegExp(`^gcf-v2-sources-${target.number}-${target.region}(?:-[a-z0-9-]+)?$`).test(source.bucket ?? '') ||
      typeof source.object !== 'string' || !source.object.endsWith('.zip') || !/^[1-9][0-9]*$/.test(String(source.generation))) fail('source-reference');
  const [iam, account, version, zip] = await Promise.all([
    get(send, `https://run.googleapis.com/v2/${s.service}:getIamPolicy`),
    get(send, `https://iam.googleapis.com/v1/projects/${target.projectId}/serviceAccounts/${encodeURIComponent(context.runtimeAccount)}`),
    get(send, `https://secretmanager.googleapis.com/v1/projects/${target.projectId}/secrets/${registrationGuardSecretName}/versions/${context.secretVersion}`),
    get(send, `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(source.bucket)}/o/${encodeURIComponent(source.object)}?alt=media&generation=${source.generation}`)]);
  if (!iam.bindings?.some(row => row.role === 'roles/run.invoker' && !row.condition && row.members?.includes('allUsers')) ||
      iam.bindings.some(row => row.role !== 'roles/run.invoker' && row.members?.some(member => ['allUsers', 'allAuthenticatedUsers'].includes(member)))) fail('endpoint-invoker');
  if (account.email !== context.runtimeAccount || account.uniqueId !== context.runtimeUniqueId || account.disabled ||
      ![target.projectId, target.number].includes(account.projectId)) fail('runtime-identity');
  if (![target.projectId, target.number].some(id => version.name === `projects/${id}/secrets/${registrationGuardSecretName}/versions/${context.secretVersion}`) ||
      version.state !== 'ENABLED') fail('secret-version');
  const hashes = archiveHashes(zip);assertRegistrationGuardSource(hashes, manifest, registrationGuardDeploymentEnvironment(plan, context));
  return {endpoint: {uri: plan.endpointUri, artifactDigest: plan.release.artifactDigest, keyFingerprint: plan.policy.keyFingerprint,
    policy: plan.policy, resources: registrationDevResources, transport: 'https-with-sdk-blocking-verifier'},
  evidence: {revision: s.revision, source, sourceDigest: registrationTransitionDigest(hashes), runtimeUniqueId: account.uniqueId,
    secretVersion: context.secretVersion, iamDigest: registrationTransitionDigest(iam)}};
}
export function createRegistrationGuardInstallationPort({db, apply = false, authorize, clock = Date.now}) {
  if (db?.projectId !== target.projectId || typeof apply !== 'boolean') fail('database-target');
  return {async inspect(plan) {
    return inspectOptionalRegistrationInstallation({db, policy: plan.policy, proof: registrationInstallationProof(plan), now: clock()});
  }, async inspectUnused(plan) {
    return inspectOptionalRegistrationInstallation({db, policy: plan.policy, proof: registrationInstallationProof(plan), now: clock(), requireUnused: true});
  }, async mutate(command, plan) {
    if (!apply || typeof authorize !== 'function') throw new RegistrationGuardNotSent('database-disabled');
    let args;
    try {
      if (!['install', 'arm', 'pause', 'seal'].includes(command)) fail('database-command');
      args = {db, policy: plan.policy, proof: registrationInstallationProof(plan), now: clock()};
      if (!Number.isSafeInteger(args.now) || args.now < 0) fail('database-clock');
      await authorize(command, plan);
    } catch {throw new RegistrationGuardNotSent('database-preflight');}
    if (command === 'install') return installRegistrationGuard(args);
    if (['arm', 'pause'].includes(command)) return setRegistrationGuardMode({...args,
      expected: command === 'arm' ? 'paused' : 'enforce', mode: command === 'arm' ? 'enforce' : 'paused'});
    if (command === 'seal') return sealRegistrationInstallation(args);
  }};
}
export function createRegistrationGuardCloudAdapter({plan, send, installation, deployment, manifest, context, authorize, clock = Date.now, archiveHashes}) {
  validateRegistrationGuardTransitionPlan(plan);manifestBinding(plan, manifest);registrationGuardRuntimeConfiguration(plan, context);
  return createRegistrationGuardWindowAdapter({plan, send, authorize, clock,
    inspectOther: async (_, {restoring = false, command} = {}) => {
      // Detaching the exact owned Auth URI must remain possible when Firestore,
      // source storage or secret metadata is unavailable. Unknown is explicit;
      // it cannot be used to arm, delete resources or settle a pending stage.
      if (restoring && command === 'detach') return {projectId: target.projectId, number: target.number, observedAt: clock(), appCheckMode: null,
        endpoint: {observation: 'not-read-for-auth-detach'}, installation: {observation: 'not-read-for-auth-detach'}};
      const [endpoint, installed, app] = await Promise.all([
        collectRegistrationGuardEndpoint({send, plan, manifest, context, archiveHashes}), installation.inspect(plan),
        restoring ? null : get(send, `https://firebaseappcheck.googleapis.com/v1/projects/${target.number}/services/identitytoolkit.googleapis.com`)]);
      if (app && app.name !== `projects/${target.number}/services/identitytoolkit.googleapis.com`) fail('appcheck-target');
      const mode = app?.enforcementMode ?? (restoring ? null : 'OFF');
      if (!restoring && !['OFF', 'UNENFORCED', 'ENFORCED'].includes(mode)) fail('appcheck-mode');
      return {projectId: target.projectId, number: target.number, observedAt: clock(), appCheckMode: mode, endpoint: endpoint.endpoint, installation: installed};
    },
    mutateOther: async command => {
      if (['stage', 'remove-endpoint'].includes(command)) return deployment.mutate(command, plan);
      return installation.mutate(command, plan);
    }});
}
