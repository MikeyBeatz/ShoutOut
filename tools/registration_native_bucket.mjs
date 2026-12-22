// DEV only. The caller supplies the authorized transport and the reviewed
// snapshot. Never expose IAM principals, provider diagnostics or Rules text.
import {readFileSync} from 'node:fs';
import {canonical, digest, target} from './registration_protection_state.mjs';
import {businessLogoCandidate} from './rules/business_logo_candidate.mjs';

const bucket = target.project + '.firebasestorage.app';
const base = 'https://storage.googleapis.com/storage/v1/b/' + bucket;
const fields = 'kind,name,projectNumber,metageneration,iamConfiguration,cors,retentionPolicy,' +
  'softDeletePolicy,versioning,defaultEventBasedHold,lifecycle';
const rulesApi = 'https://firebaserules.googleapis.com/v1/';
const project = 'projects/' + target.project;
const releaseName = project + '/releases/firebase.storage/' + bucket;
const text = s => typeof s === 'string' && s.trim().length > 0;
const principal = s => text(s) && !/^(allUsers|allAuthenticatedUsers)$/i.test(s.trim());
const generation = s => typeof s === 'string' && /^[1-9]\d{0,18}$/.test(s) && BigInt(s) <= 9223372036854775807n;
const mode = s => s === 'inherited' || s === 'enforced';
const normalize = s => s.replaceAll('\r\n', '\n');
const sorted = rows => rows.map(canonical).sort();

function check(ok) {
  if (!ok) throw Error('native-bucket-invalid');
}

function success(reply) {
  const {status, body} = reply;
  check(status === 200 && Reflect.ownKeys(reply).length === 2 && Object.hasOwn(reply, 'status') &&
    Object.hasOwn(reply, 'body') && body && typeof body === 'object' && !Array.isArray(body) &&
    !Object.hasOwn(body, 'error') && !Object.hasOwn(body, 'nextPageToken') && !body.unreachable?.length);
  return structuredClone(body);
}

function settings(info) {
  const {name, projectNumber, iamConfiguration, metageneration, cors, softDeletePolicy,
    retentionPolicy, defaultEventBasedHold, versioning, lifecycle} = info;
  const {publicAccessPrevention, ...access} = iamConfiguration;
  check(info.kind === 'storage#bucket' && name === bucket && projectNumber === target.number &&
    generation(metageneration) && mode(publicAccessPrevention) &&
    access.uniformBucketLevelAccess?.enabled === false &&
    (access.bucketPolicyOnly === undefined || access.bucketPolicyOnly?.enabled === false) &&
    (softDeletePolicy === undefined || ['0', 0].includes(softDeletePolicy?.retentionDurationSeconds)) &&
    retentionPolicy === undefined && (defaultEventBasedHold === undefined || defaultEventBasedHold === false) &&
    (versioning === undefined || versioning?.enabled === false) &&
    (lifecycle === undefined || Array.isArray(lifecycle?.rule)) &&
    Array.isArray(cors) && cors.length && cors.every(c => Array.isArray(c?.origin) && c.origin.length &&
      c.origin.every(text) && Array.isArray(c.method) && c.method.length && c.method.every(text)));
  return {name, projectNumber, access, cors, softDeletePolicy, defaultEventBasedHold, versioning, lifecycle};
}

function permissions(policy, acl) {
  const {bindings, version = 1, etag, resourceId} = policy;
  check((policy.kind === undefined || policy.kind === 'storage#policy') &&
    (resourceId === undefined || resourceId === 'projects/_/buckets/' + bucket) &&
    text(etag) && [1, 3].includes(version) && Array.isArray(bindings) &&
    bindings.every(b => text(b?.role) && Array.isArray(b.members) && b.members.length &&
      b.members.every(principal) && (b.condition === undefined || version === 3 && text(b.condition?.expression))));
  check(acl.kind === 'storage#objectAccessControls' && Array.isArray(acl.items) &&
    acl.items.every(row => principal(row?.entity) && ['OWNER', 'READER'].includes(row.role)));
  // Neither order nor the bucket's IAM etag identifies an access change.
  return {version, bindings:sorted(bindings.map(b => ({...b, members:[...b.members].sort()}))), acl:sorted(acl.items)};
}

async function inventory(send, ack) {
  try {
    const get = async url => success(await send('GET', url, undefined, 'policy-read'));
    const info = await get(base + '?fields=' + fields);
    const config = settings(info);
    const access = permissions(await get(base + '/iam?optionsRequestedPolicyVersion=3'),
      await get(base + '/defaultObjectAcl?fields=kind,items(entity,role)'));
    const release = await get(rulesApi + releaseName);
    const {rulesetName} = release;
    const prefix = project + '/rulesets/';
    check(release.name === releaseName && typeof rulesetName === 'string' && rulesetName.startsWith(prefix) &&
      /^[A-Za-z0-9_-]{1,128}$/.test(rulesetName.slice(prefix.length)));
    const rules = await get(rulesApi + rulesetName);
    const files = rules.source?.files;
    const source = normalize(businessLogoCandidate(readFileSync(new URL('../storage.rules', import.meta.url), 'utf8')));
    check(rules.name === rulesetName && Array.isArray(files) && files.length === 1 && normalize(files[0].content) === source);
    if (ack !== undefined) {
      const saved = success(ack);
      check(canonical(settings(saved)) === canonical(config) && saved.metageneration === info.metageneration &&
        saved.iamConfiguration.publicAccessPrevention === info.iamConfiguration.publicAccessPrevention);
    }
    return {mode:info.iamConfiguration.publicAccessPrevention, metageneration:info.metageneration,
      digest:digest({config, access, rulesetName, source})};
  } catch {
    throw Error('native-bucket-inspection-unproven');
  }
}

export async function inspectDrillBucket(send) {
  check(arguments.length === 1 && typeof send === 'function');
  return inventory(send);
}

export async function enforceDrillBucket(send, expected) {
  check(arguments.length === 2 && typeof send === 'function' && expected &&
    Object.getPrototypeOf(expected) === Object.prototype && Reflect.ownKeys(expected).length === 3 &&
    ['mode', 'metageneration', 'digest'].every(key => {
      const field = Object.getOwnPropertyDescriptor(expected, key);
      return field?.enumerable && Object.hasOwn(field, 'value');
    }) && mode(expected.mode) && generation(expected.metageneration) &&
    typeof expected.digest === 'string' && /^[a-f0-9]{64}$/.test(expected.digest));
  const approved = canonical(expected);
  const before = await inspectDrillBucket(send);
  if (canonical(before) !== approved) throw Error('native-bucket-drift');
  if (before.mode === 'enforced') return before;

  let reply;
  try {
    reply = await send('PATCH', base + '?ifMetagenerationMatch=' + before.metageneration,
      {iamConfiguration:{publicAccessPrevention:'enforced'}}, 'policy-enforce');
  } catch (error) {
    // A definite precondition or access failure cannot claim another writer's change.
    const status = error?.status ?? error?.code;
    if (Number.isInteger(status) && status >= 400 && status < 500 && status !== 408) {
      throw Error('native-bucket-enforcement-unconfirmed');
    }
    reply = {status:408};
  }
  // No retry or compensating write, even on a timeout. Re-read all five
  // resources and require exactly the approved transition.
  try {
    const lost = [408, 500, 502, 503, 504].includes(reply?.status);
    const after = await inventory(send, lost ? undefined : reply ?? {});
    check(after.mode === 'enforced' && after.digest === before.digest &&
      BigInt(after.metageneration) === BigInt(before.metageneration) + 1n);
    return after;
  } catch {
    throw Error('native-bucket-enforcement-unconfirmed');
  }
}
