// One approved DEV snapshot. No arbitrary paths, plans or document values from the CLI.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { FieldValue } from '../functions/node_modules/firebase-admin/lib/firestore/index.js';
import { feedAdminDatabase } from './feed_admin_database.mjs';
import { verifyInventoryCi } from './nickname_inventory.mjs';

const project = 'shoutout-dev-46c81';
const branch = 'fix/notification-history-privacy';
const root = resolve(import.meta.dirname, '..');
const approved = Object.freeze({
  versions: '123464e358aa04997890ee5c8ce74fb9594d7e9184bbca73ac43c77a0cbc34c2',
  retained: '8370b2c88818366e0d9aa5bf2e100d1b17d1fb80e859c02477e2d02470aa6649',
});
const check = (ok, reason) => { if (!ok) throw Error('notification-cleanup-' + reason); };

// Match the inventory's path + updateTime (including nanoseconds). A second,
// stable fingerprint covers identities, links, counters and application times.
// Never fetch the title or the nickname, even to verify the result.
const metadata = [
  'kind', 'actorId', 'targetShoutId', 'eventCount', 'createdAt', 'readAt',
  'reactionType', 'targetCommentId', 'parentCommentId', 'targetPrivateReplyId',
];
const hash = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');
function fingerprints(db, docs) {
  const versions = docs.map(d => [d.ref.path, d.updateTime.seconds, d.updateTime.nanoseconds]);
  const retained = docs.map(d => [d.ref.path, d.createTime.seconds, d.createTime.nanoseconds,
    ...metadata.map(key => {
      const field = d.get(key);
      if (field === undefined) return [];
      return [typeof field?.toMillis === 'function' ? [field.seconds, field.nanoseconds] : field];
    })]);
  return {
    versions: hash([db.projectId, db.databaseId, versions]),
    retained: hash([db.projectId, db.databaseId, retained]),
  };
}

async function inspect(db, tx, expected) {
  const page = await tx.get(db.collectionGroup('notifications').orderBy('__name__')
    .select(...metadata).limit(6));
  check(page.size === 5, 'size');
  const recipients = new Set();
  for (const doc of page.docs) {
    check(/^users\/[^/]+\/notifications\/[^/]+$/.test(doc.ref.path), 'path');
    recipients.add(doc.ref.parent.path);
  }
  check(recipients.size === 2, 'recipients');
  const actual = fingerprints(db, page.docs);
  check(actual.retained === expected.retained, 'metadata');

  // Per-recipient aggregations avoid a new collection-group index. Empty,
  // malformed or partially cleaned sets are never accepted as inputs.
  let present = 0, filled = 0;
  for (const path of recipients) {
    const titles = db.collection(path).orderBy('targetTitle');
    present += (await tx.get(titles.count())).data().count;
    filled += (await tx.get(titles.startAfter('').endBefore(Buffer.alloc(0)).count())).data().count;
  }
  const clean = present === 0 && filled === 0;
  check(clean || (present === 5 && filled === 5 && actual.versions === expected.versions), 'versions');
  return { docs: page.docs, clean, readTime: page.readTime.toDate().toISOString() };
}

async function execute(db, expected, apply, checkSource) {
  check(db.databaseId === '(default)', 'database');
  const read = () => db.runTransaction(tx => inspect(db, tx, expected), { readOnly: true });
  const result = apply ? await db.runTransaction(async tx => {
    const snapshot = await inspect(db, tx, expected);
    if (!snapshot.clean) {
      checkSource();
      for (const doc of snapshot.docs) {
        tx.update(doc.ref, { targetTitle: FieldValue.delete() }, { lastUpdateTime: doc.updateTime });
      }
    }
    return snapshot;
  }, { maxAttempts: 1 }) : await read();

  // A fresh snapshot also handles a lost commit response on a later invocation.
  const final = apply ? await read() : result;
  check(!apply || final.clean, 'postcondition');
  return { state: final.clean ? 'clean' : 'ready', notifications: final.docs.length,
    removed: apply && !result.clean ? 5 : 0, fieldsRemaining: final.clean ? 0 : 5,
    metadataMatched: true, checkedAt: final.readTime };
}

// The live path never accepts caller-supplied fingerprints.
export async function emulatorCleanup(db, expected, apply = false) {
  check(process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080' &&
    db.projectId === 'shoutout-rules-test' && db.databaseId === '(default)', 'emulator');
  if (!expected) {
    check(!apply, 'missing-snapshot');
    const page = await db.collectionGroup('notifications').orderBy('__name__').select(...metadata).limit(6).get();
    return fingerprints(db, page.docs);
  }
  return execute(db, expected, apply, () => {});
}

export function parseCleanup([mode, target, ci, ...extra]) {
  check(['inspect', 'apply'].includes(mode) && target === project && /^[1-9]\d{0,19}$/.test(ci) &&
    !extra.length, 'arguments');
  return { apply: mode === 'apply', ci };
}

async function main(args) {
  const { apply, ci } = parseCleanup(args);
  check(!process.env.FIRESTORE_EMULATOR_HOST && !process.env.FIREBASE_AUTH_EMULATOR_HOST &&
    process.versions.node === readFileSync(resolve(root, '.nvmrc'), 'utf8').trim(), 'runtime');
  const run = (binary, ...argv) => execFileSync(binary, argv, { cwd: root, windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', timeout: 45000 }).trim();
  const sha = run('git', 'rev-parse', 'HEAD');
  const checkSource = () => check(run('git', 'branch', '--show-current') === branch &&
    !run('git', 'status', '--porcelain', '--untracked-files=all') && run('git', 'rev-parse', 'HEAD') === sha, 'source');
  checkSource();
  const repo = 'MikeyBeatz/ShoutOut';
  const proof = JSON.parse(run('gh', 'run', 'view', ci, '--repo', repo, '--json',
    'headSha,headBranch,event,status,conclusion,jobs,url,workflowName'));
  check(proof.headBranch === branch && proof.event === 'push' && proof.workflowName === 'Flutter checks', 'workflow');
  const path = run('gh', 'api', 'repos/' + repo + '/actions/runs/' + ci, '--jq', '.path');
  const checks = verifyInventoryCi({ ...proof, path }, sha, ci);
  checkSource();
  const db = await feedAdminDatabase(project);
  try {
    check(db.projectId === project, 'project');
    const summary = await execute(db, approved, apply, checkSource);
    console.log(JSON.stringify({ project, sha, ci, checks, ...summary }));
  } finally { await db.terminate(); }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main(process.argv.slice(2)).catch(error => {
    const label = /^notification-cleanup-[a-z-]+$/.test(error.message) ? error.message : 'notification-cleanup-failed';
    console.error(label, Number.isInteger(error.code) ? error.code : '');
    process.exitCode = 1;
  });
}
