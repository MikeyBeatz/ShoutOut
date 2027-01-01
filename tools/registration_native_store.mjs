// One local pilot per repository. This does not exclude other clones or consoles.
import {execFileSync} from 'node:child_process';
import fs, {lstatSync, readFileSync} from 'node:fs';
import {join, relative} from 'node:path';
import {registrationGuardJournalDirectory} from './registration_guard_window.mjs';
import {validateNativeEntry} from './registration_native_record.mjs';
import {openRegistrationJournal} from './registration_protection_journal.mjs';
import {digest} from './registration_protection_state.mjs';

function owner(path) {
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.nlink !== 1) throw Error('native-store-lock-invalid');
  const {pid, nonce} = JSON.parse(readFileSync(path, 'utf8'));
  if (!Number.isSafeInteger(pid) || pid <= 0 || typeof nonce !== 'string' || !/^[a-f0-9]{32}$/.test(nonce)) {
    throw Error('native-store-lock-invalid');
  }
  return {pid, nonce};
}

export function openNativeStore(root, options = {}) {
  const {recover = false, verifyHandover, rehearsal = false} = options;
  if (typeof recover !== 'boolean' ||
      (verifyHandover !== undefined && (!recover || typeof verifyHandover !== 'function')) ||
      typeof rehearsal !== 'boolean' || (rehearsal && recover) ||
      Object.keys(options).some(k => !['recover','verifyHandover','rehearsal'].includes(k))) {
    throw Error('native-store-options');
  }
  return withOpening(root, dir => acquireJournal(dir,
    join(dir, rehearsal ? 'native-rehearsal.json' : 'native-window.json'), {recover, verifyHandover}));
}

function withOpening(root, action) {
  const git = lstatSync(join(root, '.git'), {throwIfNoEntry: false});
  if (!git?.isDirectory() && !git?.isFile()) throw Error('native-store-repository-required');
  const allowedRoot = registrationGuardJournalDirectory(root);

  // Serialize all acquisitions, including the dead-PID check and unlink.
  // Never automatically break this short-lived lock, even during recovery.
  const opening = acquireJournal(allowedRoot, join(allowedRoot, 'native-open.json'));
  try { return action(allowedRoot, opening); }
  finally { opening.close(); }
}

function acquireJournal(allowedRoot, file, {recover = false, verifyHandover} = {}) {
  const lock = file + '.lock';
  let journal, identity;
  try {
    // Check the independently pinned record before taking over a stale PID,
    // then recheck under the acquired lock before releasing the opening lock.
    if (verifyHandover) {
      const stat = lstatSync(file, {throwIfNoEntry:false});
      if (!stat?.isFile() || stat.nlink !== 1 || stat.size > 262144 ||
          verifyHandover(JSON.parse(readFileSync(file, 'utf8'))) !== true) throw Error('native-handover-required');
    }
    if (recover && lstatSync(lock, {throwIfNoEntry: false})) owner(lock);
    journal = openRegistrationJournal(file, {allowedRoot, recover});
    identity = owner(lock);
    if (recover && journal.load() === null) throw Error('native-store-record-required');
    if (verifyHandover && verifyHandover(journal.load()) !== true) throw Error('native-handover-required');
  } catch (error) {
    journal?.close();
    throw error;
  }

  let closed = false;
  function assertOwned() {
    if (closed) throw Error('native-store-closed');
    let current;
    try { current = owner(lock); } catch { /* Missing or unreadable ownership is lost. */ }
    if (current?.pid !== process.pid || current.nonce !== identity.nonce) {
      closed = true;
      throw Error('native-store-lock-lost');
    }
  }
  assertOwned();
  return {
    assertOwned,
    load() { assertOwned(); return journal.load(); },
    save(value) { assertOwned(); return journal.save(value); },
    close() {
      if (closed) return;
      assertOwned();
      closed = true;
      journal.close();
    },
  };
}

function flushDirectory(dir) {
  if (process.platform === 'win32') return;
  const fd = fs.openSync(dir, 'r');
  try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}

// The caller must first confirm remote cleanup for this exact pilot and checksum.
// Preserve the original outcome, including a reviewed protectedStateMatched=false.
export function archiveClosedNativeStore(root, options = {}) {
  const {runId, checksum} = options;
  if (typeof runId !== 'string' || !/^[a-f0-9]{32}$/.test(runId) ||
      typeof checksum !== 'string' || !/^[a-f0-9]{64}$/.test(checksum) ||
      Object.keys(options).some(k => !['runId','checksum'].includes(k))) throw Error('native-store-options');
  if (typeof root !== 'string' || !root.trim() || process.env.GIT_DIR || process.env.GIT_COMMON_DIR ||
      process.env.GIT_WORK_TREE || relative(root, fs.realpathSync.native(root))) throw Error('native-store-repository-required');
  // An invalid nested .git directory may silently resolve to a parent repository.
  const top = execFileSync('git', ['rev-parse', '--show-toplevel'], {
    cwd:root, windowsHide:true, encoding:'utf8', stdio:['ignore','pipe','pipe'],
  }).trim();
  if (!top || relative(root, top)) throw Error('native-store-repository-required');

  const stat = path => lstatSync(path, {bigint:true, throwIfNoEntry:false});
  function check(ok) {
    if (!ok) throw Error('native-store-archive-unconfirmed');
  }
  function verify(path, links) {
    const info = stat(path);
    check(info?.isFile() && info.nlink === links && info.size <= 262144n && info.ino !== 0n);
    const text = readFileSync(path, 'utf8');
    let value;
    try { value = JSON.parse(text); } catch { throw Error('native-store-archive-unconfirmed'); }
    check(value && Object.hasOwn(value, 'witness') && Object.keys(value).length === 1);
    const entry = validateNativeEntry(value.witness);
    check(entry.record.closed === true && !entry.record.rehearsal &&
      entry.record.runId === runId && entry.checksum === checksum);
    // The closed schema has no whitespace in any string. Reject duplicate keys
    // or other ambiguous encodings that JSON.parse would silently normalize.
    check(text.replace(/[ \t\r\n]/g, '') === JSON.stringify(value));
    return info;
  }
  return withOpening(root, (dir, opening) => {
    const file = join(dir, 'native-window.json'), archive = join(dir, 'native-window-' + runId + '.json');
    const journal = acquireJournal(dir, file);
    function assertOwned() {
      opening.assertOwned();
      journal.assertOwned();
    }
    try {
      if (stat(file)) {
        // A hard link adds a name without overwriting an existing archive.
        // Resume an interruption only when both names refer to this same file.
        if (!stat(archive)) {
          verify(file, 1n);
          assertOwned();
          fs.linkSync(file, archive);
        }
        flushDirectory(dir);
        const primary = verify(file, 2n), copy = verify(archive, 2n);
        check(primary.dev === copy.dev && primary.ino === copy.ino);
        assertOwned();
        fs.unlinkSync(file);
        flushDirectory(dir);
      }
      verify(archive, 1n);
      check(!stat(file));
      assertOwned();
      return {archived:true};
    } finally { journal.close(); }
  });
}

// Both locks belong to this host, not a distributed
// lease. A live handover still needs an independent copy and a stopped writer.
export function openMirroredNativeStore(root, backupRoot, {exclusiveAdministration} = {}) {
  if (exclusiveAdministration !== true) throw Error('native-exclusive-admin-required');
  const primary = openNativeStore(root);
  let backup;
  function close() {
    try { backup?.close(); } finally { primary.close(); }
  }
  try {
    backup = openNativeStore(backupRoot);
    if (primary.load() !== null || backup.load() !== null) throw Error('new-native-journal-required');
  } catch (error) {
    close();
    throw error;
  }
  // The primary is a witness, not a second independently recoverable journal.
  // After handover it can be stale and must never drive another restoration.
  let expected = null;
  function assertOwned() {
    const local = primary.load(), value = backup.load();
    const matches = expected === null
      ? local === null && value === null
      : local?.witness && digest(local.witness) === expected && digest(value) === expected;
    if (!matches) throw Error('native-copy-mismatch');
  }
  return {
    assertOwned, close, mirrored:true,
    load() { assertOwned(); return backup.load(); },
    async save(value) {
      assertOwned();
      const next = digest(value);
      await primary.save({witness:value});
      await backup.save(value);
      expected = next;
      assertOwned();
    },
  };
}
