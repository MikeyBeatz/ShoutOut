// Offline storage drill only. Different filesystem device IDs do not prove
// independent hardware, a second host or owner access. Check those separately.
// Run with exclusive administration, before either live journal is opened.
import {execFileSync} from 'node:child_process';
import {createHash, randomBytes} from 'node:crypto';
import fs from 'node:fs';
import {basename, dirname, join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {registrationGuardJournalDirectory} from './registration_guard_window.mjs';

const fail = reason => { throw Error('native-backup-' + reason); };
const slot = 'native-backup-probe';
const marker = 'shoutout-native-storage-probe-v1 ';
const hash = text => createHash('sha256').update(text).digest('hex');
const stat = path => fs.lstatSync(path, {bigint: true, throwIfNoEntry: false});

function directory(path) {
  const entry = stat(path);
  if (!entry?.isDirectory() || entry.dev === 0n || relative(path, fs.realpathSync.native(path))) fail('unsafe-path');
  return entry.dev;
}

function canonicalDirectory(path) {
  for (let current = path; current !== dirname(current); current = dirname(current)) {
    if (!stat(current)?.isDirectory()) fail('unsafe-path');
  }
  return directory(path);
}

// Match registrationGuardJournalDirectory's worktree resolution without
// creating anything while checking for aliases, live records and locks.
function location(root, handoff = false) {
  if (typeof root !== 'string' || !root.trim() || process.env.GIT_DIR ||
      process.env.GIT_COMMON_DIR || process.env.GIT_WORK_TREE) fail('repository-required');
  root = resolve(root);
  canonicalDirectory(root);
  const git = stat(join(root, '.git'));
  if (!git?.isDirectory() && !git?.isFile()) fail('repository-required');
  const layout = execFileSync('git', ['rev-parse', '--show-toplevel', '--git-common-dir'], {
    cwd: root, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  }).trim().split(/\r?\n/);
  if (layout.length !== 2 || relative(root, layout[0])) fail('repository-required');
  const common = resolve(root, layout[1]);
  if (basename(common) !== '.git' || (git.isDirectory() && relative(join(root, '.git'), common))) {
    fail('repository-required');
  }
  canonicalDirectory(common);
  let path = dirname(common);
  const dev = directory(path);
  for (const component of ['docs', 'local', 'registration-guard-window']) {
    path = join(path, component);
    if (stat(path) && directory(path) !== dev) fail('unexpected-volume');
  }
  if (stat(path) && fs.readdirSync(path).some(name => /^native-(open|window)\.json($|\.)/i.test(name))) {
    fail('journal-present');
  }
  const probe = join(path, slot);
  if (handoff) {
    if (directory(probe) !== dev) fail('unexpected-volume');
  } else if (stat(probe)) fail('probe-present');
  return {path, dev, probe};
}

// POSIX can additionally flush directory entries. Windows only flushes the
// file itself. Neither test simulates a hardware failure or a power loss.
function flushDirectory(path) {
  if (process.platform === 'win32') return;
  const fd = fs.openSync(path, 'r');
  try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}

function prepare(root, backupRoot) {
  const primary = location(root);
  const {path, dev, probe} = location(backupRoot);
  if (!relative(primary.path, path) || primary.dev === dev) fail('distinct-volume-required');
  if (relative(path, registrationGuardJournalDirectory(backupRoot)) || directory(path) !== dev) fail('unsafe-path');
  fs.mkdirSync(probe, {mode: 0o700});
  if (directory(probe) !== dev) fail('unexpected-volume');
  const text = marker + randomBytes(32).toString('hex') + '\n';
  const fd = fs.openSync(join(probe, 'probe.txt'), 'wx', 0o600);
  try {
    fs.writeFileSync(fd, text);
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
  flushDirectory(probe);
  flushDirectory(path);
  // An interrupted or damaged probe blocks a new run. Never recursively
  // remove leftovers or guess which files belong to the current operation.
  return {probeDigest: hash(text), distinctVolumes: true};
}

// The digest must travel separately. A match proves access to these synthetic
// bytes only. No live journal, recovery permission or handover is inferred.
function inspect(backupRoot, probeDigest, cleanup) {
  if (typeof probeDigest !== 'string' || !/^[a-f0-9]{64}$/.test(probeDigest)) fail('digest-required');
  const {path, dev, probe} = location(backupRoot, true);
  const file = join(probe, 'probe.txt');
  const entry = stat(file);
  if (!entry?.isFile() || entry.dev !== dev || entry.nlink !== 1n ||
      entry.size !== BigInt(marker.length + 65) || fs.readdirSync(probe).length !== 1) fail('unsafe-probe');
  const text = fs.readFileSync(file, 'utf8');
  if (!text.startsWith(marker) || !/^[a-f0-9]{64}\n$/.test(text.slice(marker.length)) ||
      hash(text) !== probeDigest) fail('probe-mismatch');
  if (cleanup) {
    fs.unlinkSync(file);
    fs.rmdirSync(probe);
    flushDirectory(path);
    if (stat(probe)) fail('cleanup-unconfirmed');
  }
  return {probeDigest, cleaned: cleanup};
}

export function probeNativeBackup(root, backupRoot) {
  const result = prepare(root, backupRoot);
  return {...result, ...inspect(backupRoot, result.probeDigest, true)};
}

export function runBackupDrill(args) {
  const [action, first, second] = args;
  if (args.length !== 3) fail('arguments');
  if (action === 'probe') return probeNativeBackup(first, second);
  if (action === 'prepare') {
    const result = prepare(first, second);
    return {...result, ...inspect(second, result.probeDigest, false)};
  }
  if (action === 'verify' || action === 'cleanup') return inspect(first, second, action === 'cleanup');
  fail('arguments');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(JSON.stringify({syntheticOnly: true, ...runBackupDrill(process.argv.slice(2))}));
  } catch (error) {
    const reason = /^native-backup-[a-z-]+$/.test(error.message) ? error.message : 'native-backup-failed';
    console.error(JSON.stringify({success: false, error: reason}));
    process.exitCode = 1;
  }
}
