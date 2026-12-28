import childProcess from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { identityUid } from '../functions/archive_identity.js';
import { preparedArchiveIdentityRuntime } from '../functions/archive_identity_runtime.js';
import { legalPolicy, preparedArchiveLegalVersion } from '../functions/legal_policy.js';
import { verifyInventoryCi } from './nickname_inventory.mjs';
import { DEV } from './registration_protection_plan.mjs';

const root = resolve(import.meta.dirname, '..');
const branch = 'fix/dev-expiry-pilot';
const repo = 'MikeyBeatz/ShoutOut';
const check = (ok, reason) => { if (!ok) throw Error('expiry-pilot-' + reason); };

function checkRuntime() {
  check(!process.env.FIRESTORE_EMULATOR_HOST && !process.env.FIREBASE_AUTH_EMULATOR_HOST &&
    [process.env.GCLOUD_PROJECT, process.env.GOOGLE_CLOUD_PROJECT].every(p => !p || p === DEV.project) &&
    process.versions.node === readFileSync(resolve(root, '.nvmrc'), 'utf8').trim(), 'runtime');
}

export function checkExpiryRelease(ci) {
  check(typeof ci === 'string' && /^[1-9]\d{0,19}$/.test(ci), 'ci-id');
  checkRuntime();
  const run = (binary, ...args) => childProcess.execFileSync(binary, args, { cwd: root, windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', timeout: 45000 }).trim();
  const sha = run('git', 'rev-parse', 'HEAD');
  const checkSource = () => {
    checkRuntime();
    check(run('git', 'branch', '--show-current') === branch &&
      !run('git', 'status', '--porcelain', '--untracked-files=all') && run('git', 'rev-parse', 'HEAD') === sha, 'source');
  };
  checkSource();
  const proof = JSON.parse(run('gh', 'run', 'view', ci, '--repo', repo, '--json',
    'headSha,headBranch,event,status,conclusion,jobs,url,workflowName'));
  check(proof.headBranch === branch && proof.event === 'push' && proof.workflowName === 'Flutter checks', 'workflow');
  const path = run('gh', 'api', 'repos/' + repo + '/actions/runs/' + ci, '--jq', '.path');
  verifyInventoryCi({ ...proof, path }, sha, ci);
  checkSource();
  return { sha, checkSource };
}

// Only the two fixed DEV reads below can use the operator's existing CLI session.
async function request(url, body) {
  checkRuntime();
  try {
    const cli = createRequire(import.meta.url)('firebase-tools/lib/auth.js');
    const refresh = cli.getGlobalDefaultAccount()?.tokens?.refresh_token;
    check(refresh, 'auth');
    const token = await cli.getAccessToken(refresh, ['https://www.googleapis.com/auth/cloud-platform']);
    check(token?.access_token, 'auth');
    const response = await fetch(url, {
      method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(45000),
      headers: { Authorization: 'Bearer ' + token.access_token, 'Content-Type': 'application/json' },
      ...(body && { body: JSON.stringify(body) }),
    });
    check(response.ok, 'response');
    const data = await response.json();
    check(data && !data.error, 'response');
    return data;
  } catch {
    // Transport and parser exceptions can include account or credential data.
    throw Error('expiry-pilot-read-failed');
  }
}

export async function readExpiryActors(uids) {
  check(Array.isArray(uids) && uids.length === 2 && identityUid(uids[0]) &&
    identityUid(uids[1]) && uids[0] !== uids[1], 'actor-ids');
  const ids = [...uids];
  const result = await request(`https://identitytoolkit.googleapis.com/v1/projects/${DEV.project}/accounts:lookup` +
    '?fields=users(localId,emailVerified,disabled,createdAt)', { localId: ids });
  check(Array.isArray(result?.users) && result.users.length === ids.length, 'actors');
  return ids.map(id => {
    const user = result.users.find(row => row?.localId === id);
    check(user?.emailVerified === true && (user.disabled === undefined || user.disabled === false) &&
      (typeof user.createdAt === 'string' || typeof user.createdAt === 'number') &&
      /^[1-9]\d{0,15}$/.test(user.createdAt), 'actors');
    const created = Number(user.createdAt);
    check(Number.isSafeInteger(created) && created <= Date.now(), 'actors');
    // archive_identity.js observes Firebase Admin's metadata.creationTime (UTC
    // string, second precision), not the raw REST millisecond timestamp.
    return Date.parse(new Date(created).toUTCString());
  });
}

export async function openExpiryIdentity(db) {
  check(db?.projectId === DEV.project && db.databaseId === '(default)', 'database');
  const version = '/secrets/SHOUTOUT_ARCHIVE_IDENTITY_KEY/versions/1';
  const access = await request(`https://secretmanager.googleapis.com/v1/projects/${DEV.project}${version}:access`);
  check([DEV.project, DEV.number].some(id => access?.name === 'projects/' + id + version) &&
    typeof access.payload?.data === 'string' && access.payload.data.length === 88, 'identity');
  const bytes = Buffer.from(access.payload.data, 'base64');
  try {
    check(bytes.length === 64 && bytes.toString('base64') === access.payload.data, 'identity');
    return preparedArchiveIdentityRuntime(db, {
      enabled: true, purgeEnabled: true, captureEnabled: true, encodedKey: bytes.toString('utf8'),
      disclosurePolicy: legalPolicy({ archiveDisclosureEnabled: true, version: preparedArchiveLegalVersion }),
    });
  } finally { bytes.fill(0); }
}
