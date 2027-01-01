// Local, DEV-only preparation for a separate Cloud Shell session. Nothing is
// uploaded. Keep the SHA-256 outside the archive and verify it before untarring.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';
import {target} from './registration_protection_state.mjs';
import {verifyDrillSource} from './registration_native_release.mjs';

const script = fileURLToPath(import.meta.url);
const repository = dirname(dirname(script));
const digest = data => createHash('sha256').update(data).digest('hex');
const recoveryEntry = 'tools/registration_native_recovery_cli.mjs';
const firestoreEntry = 'tools/registration_firestore_cli.mjs';

// Explicit module closure, including lazy imports. Do not copy a worktree,
// package manifests, configuration, local receipts or installed dependencies.
const sharedModules = [
  'functions/archive_deployment.js',
  'functions/business_logo_deployment.js',
  'functions/business_premium_deployment.js',
  'functions/capacity_profile.js',
  'functions/moderation_queue_deployment.js',
  'functions/production_profile.js',
  'functions/production_profile_contract.js',
  'functions/registration_guard_profile.js',
  'tools/registration_guard_auth_read.mjs',
  'tools/registration_native_audit.mjs',
  'tools/registration_native_cloud.mjs',
  'tools/registration_native_objects.mjs',
  'tools/registration_native_pins.mjs',
  'tools/registration_native_reconciliation.mjs',
  'tools/registration_native_record.mjs',
  'tools/registration_native_release.mjs',
  'tools/registration_native_session.mjs',
  'tools/registration_native_transport.mjs',
  'tools/registration_native_window.mjs',
  'tools/registration_protection_audit.mjs',
  'tools/registration_protection_cloud.mjs',
  'tools/registration_protection_journal.mjs',
  'tools/registration_protection_plan.mjs',
  'tools/registration_protection_state.mjs',
  'tools/web_environment.mjs',
];

export const recoveryModules = Object.freeze([
  ...sharedModules,
  'tools/function_artifact.mjs',
  'tools/registration_guard_auth_write.mjs',
  'tools/registration_guard_release.mjs',
  'tools/registration_guard_transition.mjs',
  'tools/registration_guard_window.mjs',
  'tools/registration_native_backup.mjs',
  'tools/registration_native_cleanup.mjs',
  'tools/registration_native_pilot.mjs',
  'tools/registration_native_recovery.mjs',
  recoveryEntry,
  'tools/registration_native_store.mjs',
].sort());

export const firestoreModules = Object.freeze([
  ...sharedModules,
  'tools/registration_enforcement.mjs',
  firestoreEntry,
  'tools/registration_firestore_recovery.mjs',
  'tools/registration_firestore_transport.mjs',
].sort());

function check(ok, reason) {
  if (!ok) throw Error('native-pack-' + reason);
}

function parse(args) {
  const options = {project: target.project, 'source-commit': /^[a-f0-9]{40}$/, 'ci-run': /^[1-9]\d{0,19}$/};
  const values = {};
  let firestore = false;
  for (const arg of args) {
    if (arg === '--firestore') {
      check(!firestore, 'arguments');
      firestore = true;
      continue;
    }
    const [, name, value] = /^--([a-z-]+)=(.+)$/.exec(arg) ?? [];
    const rule = options[name];
    check(Object.hasOwn(options, name) && !Object.hasOwn(values, name) &&
      (rule instanceof RegExp ? rule.test(value) : rule === value), 'arguments');
    values[name] = value;
  }
  check(Object.keys(values).length === 3, 'arguments');
  return {sourceCommit: values['source-commit'], ciRun: values['ci-run'], firestore};
}

// Git archives may be affected by export-ignore, export-subst and EOL
// conversions. Check every path, mode and byte against the approved Git tree.
function archive(git, tar, sha, modules) {
  const paths = [sha, '--', ...modules];
  const tree = git('ls-tree', '-rlz', ...paths).toString().split('\0').filter(Boolean);
  check(tree.length === modules.length, 'incomplete-tree');
  const data = git('-c', 'core.autocrlf=false', '-c', 'core.eol=lf', 'archive', '--format=tar', ...paths);
  const names = tar('-tf', data).toString().split(/\r?\n/).filter(n => n && n !== 'functions/' && n !== 'tools/');
  check(names.length === tree.length, 'contents');
  const bytes = tar('-xOf', data);
  let offset = 0;
  for (const [i, row] of tree.entries()) {
    const [, oid, size, path] = /^100644 blob ([a-f0-9]{40}) +(\d+)\t(.+)$/.exec(row) ?? [];
    check(path === modules[i] && path === names[i], 'contents');
    const end = offset + Number(size);
    // Match Git's blob object ID. The portable artifact has its own SHA-256.
    const actual = createHash('sha1').update('blob ' + size + '\0').update(bytes.subarray(offset, end)).digest('hex');
    check(oid === actual, 'contents');
    offset = end;
  }
  check(offset === bytes.length, 'contents');
  return gzipSync(data);
}

export function packNativeRecovery(args, {root = repository, exec = execFileSync, gh} = {}) {
  const {sourceCommit, ciRun, firestore} = parse(args);
  const modules = firestore ? firestoreModules : recoveryModules;
  const entry = firestore ? firestoreEntry : recoveryEntry;
  const options = {cwd: root, windowsHide: true, timeout: 30000, maxBuffer: 8 * 1024 * 1024,
    env: {...process.env, GIT_NO_REPLACE_OBJECTS: '1'}};
  const git = (...argv) => exec('git', argv, options);
  const tar = (flag, input) => exec('tar', [flag, '-'], {...options, input});
  const confirmSource = () => {
    check(realpathSync(git('rev-parse', '--show-toplevel').toString().trim()) === realpathSync(root) &&
      /^(?:https:\/\/github\.com\/|git@github\.com:)MikeyBeatz\/ShoutOut(?:\.git)?$/.test(
        git('remote', 'get-url', 'origin').toString().trim()), 'origin');
    check(git('rev-parse', 'HEAD').toString().trim() === sourceCommit &&
      !git('status', '--porcelain', '--untracked-files=all').length, 'source');
  };
  confirmSource();
  const proof = verifyDrillSource({root, sourceCommit, ciRun, gh,
    exec: (program, argv, opts) => exec(program, argv, {...options, ...opts})});
  const bytes = archive(git, tar, sourceCommit, modules);
  const sha256 = digest(bytes);
  const filename = (firestore ? 'registration-firestore-' : 'registration-native-') + sourceCommit + '.tar.gz';
  const build = join(root, 'build');
  const path = join(build, filename);
  confirmSource();
  mkdirSync(build, {recursive: true});
  check(lstatSync(build).isDirectory() && dirname(realpathSync(build)) === realpathSync(root), 'directory');
  if (!lstatSync(path, {throwIfNoEntry: false})) writeFileSync(path, bytes, {flag: 'wx', mode: 0o600});
  const info = lstatSync(path);
  check(info.isFile() && info.nlink === 1 && info.size === bytes.length && digest(readFileSync(path)) === sha256, 'output');
  // Upload the verified archive to $HOME first. Check a private copy and
  // leave the terminal in the extracted directory for subsequent commands.
  // Firestore recovery survives a new VM in persistent Cloud Shell. Always
  // unpack a fresh copy. Never replace a prior session or its journal.
  const shellCommand = [
    firestore ? 'd=$(mktemp -d "${HOME:?}/shoutout-firestore-' + sourceCommit + '-XXXXXXXX")'
      : 'd=$(mktemp -d "${TMPDIR:-/tmp}/shoutout-XXXXXXXX")',
    'cp -- "$HOME/' + filename + '" "$d/recovery.tar.gz"',
    'cd -- "$d"',
    "printf '%s  recovery.tar.gz\\n' " + sha256 + ' | sha256sum --check -',
    'tar --no-same-owner -xzf recovery.tar.gz',
    'node ' + entry + ' --help',
    ...(firestore ? ["printf 'FIRESTORE_DIR=%s\\n' \"$d\""] : []),
  ].join(' && ');
  return {sourceCommit, ciRun, requiredChecks: proof.requiredChecks, path, sha256, files: modules.length, shellCommand};
}

if (process.argv[1] && resolve(process.argv[1]) === script) {
  try {
    console.log(JSON.stringify(packNativeRecovery(process.argv.slice(2))));
  } catch (error) {
    const code = /^(native-pack-[a-z-]+|complete-exact-ci-required|clean-exact-source-required)$/.test(error?.message)
      ? error.message : 'native-pack-failed';
    console.error(JSON.stringify({error: code}));
    process.exitCode = 1;
  }
}
