// Preliminary counts only. No transition, writes, Auth access, or exported identities.
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { feedAdminDatabase } from './feed_admin_database.mjs';
import { prepareNicknameNamespaceRow } from '../functions/nickname_namespace_rows.js';

const root = resolve(import.meta.dirname, '..');
const project = 'shoutout-dev-46c81';
const workflow = '.github/workflows/flutter.yml';
const repo = 'MikeyBeatz/ShoutOut';
const validHash = value => /^[a-f0-9]{40}$/.test(value);
const fail = code => { throw Error('nickname-inventory-' + code); };

export function verifyInventoryCi(run, source, id) {
  const required = [...readFileSync(resolve(root, workflow), 'utf8').matchAll(/^      - name: (.+)\r?$/gm)]
    .map(m => m[1].trim()).filter(name => name.startsWith('Test') ||
      ['Analyze', 'Verify formatting', 'Lint Cloud Functions', 'Build web'].includes(name));
  if (!validHash(source) || !/^[1-9]\d{0,19}$/.test(id) || run?.headSha !== source || run.path !== workflow ||
      run.url !== 'https://github.com/' + repo + '/actions/runs/' + id ||
      run.status !== 'completed' || run.conclusion !== 'success' || !Array.isArray(run.jobs) ||
      !run.jobs.length || run.jobs.some(j => j.conclusion !== 'success') ||
      !['Test', 'Test prepared Business review', 'Test final account retention cleanup', 'Build web'].every(n => required.includes(n)) ||
      !required.every(n => run.jobs.some(j => j.steps?.some(s => s.name === n && s.status === 'completed' &&
        s.conclusion === 'success')))) fail('full-ci-required');
  return required.length;
}

// All three collections share the server read time. The classifier only gets
// reader methods. Its deferred mutation closure is never called or returned.
export async function inspectNicknameSnapshot(db, source) {
  const emulator = process.env.FIRESTORE_EMULATOR_HOST;
  if (!validHash(source) || (emulator ? emulator !== '127.0.0.1:8080' || db.projectId !== 'shoutout-rules-test'
    : db.projectId !== project)) fail('target');
  const control = await db.doc('nicknameAuthorityControl/current').get();
  if (control.exists) fail('already-fenced');
  const now = control.readTime;
  const operationKey = 'op1_' + now.seconds + '_' + randomUUID().replaceAll('-', '');
  const planDigest = createHash('sha256').update('readonly/' + source).digest('hex');
  const summary = { project: db.projectId, source, readAt: now.toDate().toISOString(), collections: {}, issues: 0 };
  for (const collection of ['users', 'publicProfiles', 'nicknames']) {
    const counts = { rows: 0, current: 0, adopt: 0, retained: 0, empty: 0, issue: 0, reasons: {} };
    summary.collections[collection] = counts;
    let cursor;
    for (;;) {
      let query = db.collection(collection).orderBy('__name__').limit(50);
      if (cursor) query = query.startAfter(cursor);
      const page = await db.runTransaction(async tx => {
        const reader = Object.freeze({ get: ref => tx.get(ref), getAll: (...refs) => tx.getAll(...refs) });
        const result = await reader.get(query);
        const rows = [];
        for (const snapshot of result.docs) {
          const { kind, reason } = await prepareNicknameNamespaceRow(reader, db,
            { collection, source: snapshot, operationKey, planDigest, now });
          rows.push({ kind, reason });
        }
        return { rows, last: result.docs.at(-1) };
      }, { readOnly: true, readTime: now });
      for (const { kind, reason } of page.rows) {
        if (!['current', 'adopt', 'retained', 'empty', 'issue'].includes(kind)) fail('classification');
        counts.rows++;
        counts[kind]++;
        if (kind === 'issue') {
          if (!/^[a-z]+(?:-[a-z]+)+$/.test(reason)) fail('classification');
          counts.reasons[reason] = (counts.reasons[reason] ?? 0) + 1;
          summary.issues++;
        }
      }
      if (page.rows.length < 50) break;
      cursor = page.last;
    }
  }
  return summary;
}

async function main([target, id, ...extra]) {
  if (target !== project || !/^[1-9]\d{0,19}$/.test(id) || extra.length ||
      process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST ||
      process.versions.node !== readFileSync(resolve(root, '.nvmrc'), 'utf8').trim()) fail('arguments');
  const exec = (command, args) => execFileSync(command, args, { cwd: root, encoding: 'utf8',
    windowsHide: true, timeout: 45000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const head = () => {
    if (exec('git', ['status', '--porcelain', '--untracked-files=all'])) fail('dirty');
    return exec('git', ['rev-parse', 'HEAD']);
  };
  const sha = head();
  const run = JSON.parse(exec('gh', ['run', 'view', id, '--repo', repo, '--json', 'headSha,status,conclusion,jobs,url']));
  const meta = JSON.parse(exec('gh', ['api', 'repos/' + repo + '/actions/runs/' + id, '--jq', '{path:.path,sha:.head_sha}']));
  if (meta.sha !== sha || head() !== sha) fail('source');
  const checks = verifyInventoryCi({ ...run, path: meta.path }, sha, id);
  const db = await feedAdminDatabase(project);
  try {
    const summary = await inspectNicknameSnapshot(db, sha);
    if (head() !== sha) fail('source');
    console.log(JSON.stringify({ ci: id, checks, ...summary }, null, 2));
  } finally { await db.terminate(); }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main(process.argv.slice(2)).catch(error => {
    const label = /^nickname-inventory-[a-z-]+$/.test(error.message) ? error.message : 'nickname-inventory-failed';
    console.error(label, Number.isInteger(error.code) ? error.code : '');
    process.exitCode = 1;
  });
}
