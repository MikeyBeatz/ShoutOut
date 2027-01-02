// Standalone test. The two emulators must actually stop between export and
// import. Only a fresh demo project and locally generated fixtures are used.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { lstatSync, mkdtempSync, readdirSync, readFileSync, realpathSync,
  rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { digest } from './restore_erasure_journal.mjs';

const cli = fileURLToPath(new URL('../node_modules/firebase-tools/lib/bin/firebase.js', import.meta.url));
const worker = new URL('./restore_restart_worker.mjs', import.meta.url);
const host = '127.0.0.1';

function fingerprint(path) {
  const stat = lstatSync(path);
  if (stat.isFile()) return digest(readFileSync(path));
  assert(stat.isDirectory(), 'unexpected entry in backup');
  return digest(JSON.stringify(readdirSync(path).sort().map(name => [name, fingerprint(join(path, name))])));
}

test('Firestore + Storage cold restore: quarantine, replay decisions, resume and verify', t => {
  const project = 'demo-restore-' + randomBytes(6).toString('hex');
  const parent = realpathSync(tmpdir());
  const root = mkdtempSync(join(parent, 'shoutout-restore-'));
  t.after(() => {
    assert.equal(dirname(root), parent);
    assert.equal(realpathSync(root), root);
    rmSync(root, { recursive: true, maxRetries: 3 });
  });
  const write = (name, data) => writeFileSync(join(root, name), data, { flag: 'wx', mode: 0o600 });
  write('run.mjs', 'import ' + JSON.stringify(worker.href) + ';\n');
  write('firestore.rules', "rules_version = '2'; service cloud.firestore { match /databases/{database}/documents/{all=**} { allow read, write: if false; } }");
  write('storage.rules', "rules_version = '2'; service firebase.storage { match /b/{bucket}/o/{all=**} { allow read, write: if false; } }");
  write('firebase.json', JSON.stringify({
    firestore: { rules: 'firestore.rules' }, storage: { rules: 'storage.rules' },
    emulators: {
      firestore: { host, port: 18082, websocketPort: 19153 }, storage: { host, port: 19193 },
      hub: { host, port: 14402 }, logging: { host, port: 14502 }, ui: { enabled: false },
      singleProjectMode: true,
    },
  }));
  // Do not inherit credentials, a CLI login, a project, or emulator addresses.
  const system = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    /^(SYSTEMROOT|WINDIR|COMSPEC|JAVA_HOME|PATHEXT|LANG)$/i.test(name)));
  const cache = realpathSync(process.env.FIREBASE_EMULATORS_PATH || join(homedir(), '.cache', 'firebase', 'emulators'));
  const artifacts = JSON.parse(readFileSync(join(dirname(cli), '../emulator/downloadableEmulatorInfo.json'), 'utf8'));
  for (const name of ['firestore', 'storage']) {
    const jar = join(cache, artifacts[name].downloadPathRelativeToCacheDir);
    assert(lstatSync(jar).isFile(), 'run the local emulator suite first');
  }
  function launch(phase, manifest = {}) {
    const result = spawnSync(process.execPath, [cli, 'emulators:exec', '--config', 'firebase.json',
      '--only', 'firestore,storage', '--project', project,
      phase === 'seed' ? '--export-on-exit=snapshot' : '--import=snapshot', 'node run.mjs'], {
      cwd: root, encoding: 'utf8', windowsHide: true,
      env: {
        ...system, PATH: dirname(process.execPath) + delimiter + process.env.PATH,
        HOME: root, USERPROFILE: root, XDG_CONFIG_HOME: join(root, 'config'),
        FIREBASE_EMULATORS_PATH: cache, TMPDIR: root, TEMP: root, TMP: root,
        NO_UPDATE_NOTIFIER: '1', CI: 'true', METADATA_SERVER_DETECTION: 'none',
        FIREBASE_CLI_DISABLE_MOTD: 'true', FIREBASE_CLI_DISABLE_USAGE: 'true',
        RESTORE_PHASE: phase, RESTORE_PROJECT: project, RESTORE_MANIFEST: JSON.stringify(manifest),
      },
    });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert(result.stdout.includes('RESTORE_OK ' + phase), 'phase did not complete');
  }
  launch('seed');
  const backup = join(root, 'snapshot');
  const metadata = JSON.parse(readFileSync(join(backup, 'firebase-export-metadata.json'), 'utf8'));
  assert.equal(metadata.firestore.path, 'firestore_export');
  assert.equal(metadata.storage.path, 'storage_export');
  const pinned = fingerprint(backup);
  // Later decisions are delivered separately and cannot be rolled back by
  // restoring the exported files. The expected last sequence is independent.
  const journal = JSON.stringify([
    { sequence: 11, uid: 'erased', incarnation: 1, kind: 'erase' },
    { sequence: 12, uid: 'restricted', incarnation: 2, kind: 'restrict' },
    { sequence: 13, uid: 'corrected', incarnation: 3, kind: 'correct', nickname: 'Corrected' },
    { sequence: 14, uid: 'staff', incarnation: 5, kind: 'revoke' },
  ]);
  write('decisions.json', journal);
  assert.equal(fingerprint(backup), pinned);
  launch('restore', { project, backup: pinned, journal: digest(journal), through: 14 });
  assert.equal(fingerprint(backup), pinned, 'source backup changed');
});
