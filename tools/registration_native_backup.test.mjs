import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import {tmpdir} from 'node:os';
import {basename, dirname, join, sep} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {probeNativeBackup, runBackupDrill} from './registration_native_backup.mjs';

const cli = fileURLToPath(new URL('./registration_native_backup.mjs', import.meta.url));
const journal = root => join(root, 'docs', 'local', 'registration-guard-window');

function fixture(t) {
  const tmp = fs.realpathSync(tmpdir());
  const dir = fs.mkdtempSync(join(tmp, 'shoutout-native-storage-'));
  t.after(() => {
    assert.equal(dirname(fs.realpathSync(dir)), tmp);
    assert.ok(basename(dir).startsWith('shoutout-native-storage-'));
    fs.rmSync(dir, {recursive: true, force: true});
  });
  const root = join(dir, 'primary'), backup = join(dir, 'backup');
  for (const repo of [root, backup]) {
    for (const part of ['objects', 'refs']) fs.mkdirSync(join(repo, '.git', part), {recursive: true});
    fs.writeFileSync(join(repo, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  }
  const probe = join(journal(backup), 'native-backup-probe');
  return {root, backup, dir, probe, file: join(probe, 'probe.txt')};
}

// Keep every byte on the temp filesystem. Only the device number in this
// process is simulated. The production CLI cannot override a volume check.
function secondVolume(t, backup) {
  const original = fs.lstatSync;
  t.mock.method(fs, 'lstatSync', (path, options) => {
    const entry = original(path, options);
    if (entry && options?.bigint && (path === backup || path.startsWith(backup + sep))) entry.dev += 1n;
    return entry;
  });
}

test('requires separate volumes and existing repository roots before any write', t => {
  const {root, backup, dir} = fixture(t);
  for (const candidate of [root, backup]) {
    assert.throws(() => probeNativeBackup(root, candidate), /distinct-volume-required/);
  }
  assert.throws(() => probeNativeBackup(root, dir), /repository-required/);
  const nested = join(backup, 'nested');
  fs.mkdirSync(join(nested, '.git'), {recursive: true});
  secondVolume(t, backup);
  assert.throws(() => probeNativeBackup(root, nested), /repository-required/);
  assert.equal(fs.existsSync(join(root, 'docs')), false);
  assert.equal(fs.existsSync(join(backup, 'docs')), false);
});

test('rejects links in journal ancestors even on an otherwise distinct device', t => {
  const {root, backup} = fixture(t);
  secondVolume(t, backup);
  fs.symlinkSync(root, join(backup, 'docs'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => probeNativeBackup(root, backup), /unsafe-path/);
  assert.equal(fs.existsSync(join(root, 'local')), false);
});

test('refuses existing stores, temporary records and locks on either side', t => {
  const {root, backup} = fixture(t);
  secondVolume(t, backup);
  for (const repo of [root, backup]) {
    fs.mkdirSync(journal(repo), {recursive: true});
    for (const name of ['native-window.json', 'native-open.json.lock',
      'native-window.json.lock', 'native-window.json.old.tmp']) {
      const path = join(journal(repo), name);
      fs.writeFileSync(path, 'keep');
      assert.throws(() => probeNativeBackup(root, backup), /journal-present/);
      assert.equal(fs.readFileSync(path, 'utf8'), 'keep');
      fs.unlinkSync(path);
    }
  }
});

test('writes, flushes, rereads and removes only its own synthetic marker', t => {
  const {root, backup} = fixture(t);
  secondVolume(t, backup);
  const flush = t.mock.method(fs, 'fsyncSync');
  const result = runBackupDrill(['probe', root, backup]);
  assert.match(result.probeDigest, /^[a-f0-9]{64}$/);
  assert.equal(result.cleaned, true);
  assert.equal(result.distinctVolumes, true);
  assert.ok(flush.mock.callCount() > 0);
  assert.deepEqual(fs.readdirSync(journal(backup)), []);
  assert.equal(fs.existsSync(journal(root)), false);
});

test('separate verifier needs only backup root and independently supplied digest', t => {
  const {root, backup, file, probe} = fixture(t);
  secondVolume(t, backup);
  const {probeDigest, cleaned, distinctVolumes} = runBackupDrill(['prepare', root, backup]);
  assert.equal(cleaned, false);
  assert.equal(distinctVolumes, true);
  assert.match(fs.readFileSync(file, 'utf8'), /^shoutout-native-storage-probe-v1 [0-9a-f]{64}\n$/);
  assert.throws(() => probeNativeBackup(root, backup), /probe-present/);
  assert.throws(() => runBackupDrill(['cleanup', backup, '0'.repeat(64)]), /probe-mismatch/);
  const result = execFileSync(process.execPath, [cli, 'verify', backup, probeDigest], {
    encoding: 'utf8', windowsHide: true,
  });
  assert.deepEqual(JSON.parse(result), {syntheticOnly: true, probeDigest, cleaned: false});
  assert.deepEqual(runBackupDrill(['cleanup', backup, probeDigest]), {probeDigest, cleaned: true});
  assert.equal(fs.existsSync(probe), false);
  assert.throws(() => runBackupDrill(['verify', backup, probeDigest]), /unsafe-path/);
});

test('cleanup refuses a matching digest of alien contents, extra files and hardlinks', t => {
  const {root, backup, file, probe, dir} = fixture(t);
  secondVolume(t, backup);
  const {probeDigest} = runBackupDrill(['prepare', root, backup]);
  const extra = join(probe, 'extra');
  fs.writeFileSync(extra, 'keep');
  assert.throws(() => runBackupDrill(['cleanup', backup, probeDigest]), /unsafe-probe/);
  assert.equal(fs.readFileSync(extra, 'utf8'), 'keep');
  fs.unlinkSync(extra);
  const link = join(dir, 'other');
  fs.linkSync(file, link);
  assert.throws(() => runBackupDrill(['cleanup', backup, probeDigest]), /unsafe-probe/);
  fs.unlinkSync(link);
  const alien = 'x'.repeat(fs.statSync(file).size);
  fs.writeFileSync(file, alien);
  const digest = createHash('sha256').update(alien).digest('hex');
  assert.throws(() => runBackupDrill(['cleanup', backup, digest]), /probe-mismatch/);
  assert.equal(fs.readFileSync(file, 'utf8'), alien);
});

test('a failed durable write blocks reuse', t => {
  const {root, backup, file} = fixture(t);
  secondVolume(t, backup);
  t.mock.method(fs, 'fsyncSync', () => { throw Error('disk-fault'); });
  assert.throws(() => probeNativeBackup(root, backup), /disk-fault/);
  assert.equal(fs.existsSync(file), true);
  assert.throws(() => probeNativeBackup(root, backup), /probe-present/);
});
