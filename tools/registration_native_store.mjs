// One local pilot per repository. This does not exclude other clones or consoles.
import {lstatSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {registrationGuardJournalDirectory} from './registration_guard_window.mjs';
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
  const git = lstatSync(join(root, '.git'), {throwIfNoEntry: false});
  if (!git?.isDirectory() && !git?.isFile()) throw Error('native-store-repository-required');
  const allowedRoot = registrationGuardJournalDirectory(root);
  const file = join(allowedRoot, rehearsal ? 'native-rehearsal.json' : 'native-window.json'), lock = file + '.lock';

  // Serialize all acquisitions, including the dead-PID check and unlink.
  // Never automatically break this short-lived lock, even during recovery.
  const opening = openRegistrationJournal(join(allowedRoot, 'native-open.json'), {allowedRoot});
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
  } finally {
    opening.close();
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
