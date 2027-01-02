// Local, DEV-only preparation for a separate Cloud Shell session. Nothing is
// uploaded. Keep the SHA-256 outside the archive and verify it before untarring.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync} from 'node:fs';
import {dirname, isAbsolute, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';
import {target} from './registration_protection_state.mjs';
import {verifyAuthRelease, verifyDrillSource} from './registration_native_release.mjs';
import {releaseDigest} from './registration_auth_web.mjs';

const script = fileURLToPath(import.meta.url);
const repository = dirname(dirname(script));
const digest = data => createHash('sha256').update(data).digest('hex');
const recoveryEntry = 'tools/registration_native_recovery_cli.mjs';
const firestoreEntry = 'tools/registration_firestore_cli.mjs';
const authEntry = 'tools/registration_auth_cli.mjs';
const releaseFile = 'auth-release.json';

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

const appCheckModules = [
  ...sharedModules,
  'tools/registration_app_check_command.mjs',
  'tools/registration_enforcement.mjs',
  'tools/registration_firestore_recovery.mjs',
  'tools/registration_firestore_transport.mjs',
];
export const firestoreModules = Object.freeze([...appCheckModules, firestoreEntry].sort());
export const authModules = Object.freeze([...appCheckModules, authEntry, 'tools/registration_auth_web.mjs'].sort());

function check(ok, reason) {
  if (!ok) throw Error('native-pack-' + reason);
}

function parse(args) {
  const options = {project: target.project, 'source-commit': /^[a-f0-9]{40}$/, 'ci-run': /^[1-9]\d{0,19}$/};
  const values = {};
  let service;
  for (const arg of args) {
    if (arg === '--firestore' || arg === '--auth') {
      check(!service, 'arguments');
      service = arg.slice(2);
      continue;
    }
    const [, name, value] = /^--([a-z-]+)=(.+)$/.exec(arg) ?? [];
    if (name === 'rollback-root') {
      check(!Object.hasOwn(values, name) && isAbsolute(value), 'arguments');
      values[name] = value;
      continue;
    }
    const rule = options[name];
    check(Object.hasOwn(options, name) && !Object.hasOwn(values, name) &&
      (rule instanceof RegExp ? rule.test(value) : rule === value), 'arguments');
    values[name] = value;
  }
  const rollbackRoot = values['rollback-root'];
  check(Object.keys(options).every(name => Object.hasOwn(values, name)) &&
    (service === 'auth') === Boolean(rollbackRoot), 'arguments');
  return {sourceCommit: values['source-commit'], ciRun: values['ci-run'], service, rollbackRoot};
}

// Git archives may be affected by export-ignore, export-subst and EOL
// conversions. Check every path, mode and byte against the approved Git tree.
function archive(git, tar, sha, modules, proof) {
  const paths = [sha, '--', ...modules];
  const tree = git('ls-tree', '-rlz', ...paths).toString().split('\0').filter(Boolean);
  check(tree.length === modules.length, 'incomplete-tree');
  const extra = proof ? JSON.stringify(proof) : null;
  const virtual = extra ? ['--add-virtual-file=' + releaseFile + ':' + extra] : [];
  const data = git('-c', 'core.autocrlf=false', '-c', 'core.eol=lf', 'archive', '--format=tar', ...virtual, ...paths);
  const names = tar('-tf', data).toString().split(/\r?\n/).filter(n => n && n !== 'functions/' && n !== 'tools/');
  check(names.length === tree.length + virtual.length, 'contents');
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
  if (extra) {
    check(names.at(-1) === releaseFile && bytes.subarray(offset).equals(Buffer.from(extra)), 'contents');
  } else {
    check(offset === bytes.length, 'contents');
  }
  return gzipSync(data);
}

export function packNativeRecovery(args, {root = repository, exec = execFileSync, gh} = {}) {
  const {sourceCommit, ciRun, service, rollbackRoot} = parse(args);
  const auth = service === 'auth';
  const modules = auth ? authModules : service ? firestoreModules : recoveryModules;
  const entry = auth ? authEntry : service ? firestoreEntry : recoveryEntry;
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
  const input = {root, sourceCommit, ciRun, gh,
    exec: (program, argv, opts) => exec(program, argv, {...options, ...opts})};
  if (!auth) confirmSource();
  const proof = auth ? verifyAuthRelease({...input, rollbackRoot}) : verifyDrillSource(input);
  const evidence = auth ? {release:releaseDigest(proof)} : {requiredChecks:proof.requiredChecks};
  const bytes = archive(git, tar, sourceCommit, modules, auth ? proof : null);
  const sha256 = digest(bytes);
  const filename = 'registration-' + (service ?? 'native') + '-' + sourceCommit + '.tar.gz';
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
  // App Check recovery survives a new VM in persistent Cloud Shell. Always
  // unpack a fresh copy. Never replace a prior session or its journal.
  const shellCommand = [
    service ? 'd=$(mktemp -d "${HOME:?}/shoutout-' + service + '-' + sourceCommit + '-XXXXXXXX")'
      : 'd=$(mktemp -d "${TMPDIR:-/tmp}/shoutout-XXXXXXXX")',
    'cp -- "$HOME/' + filename + '" "$d/recovery.tar.gz"',
    'cd -- "$d"',
    "printf '%s  recovery.tar.gz\\n' " + sha256 + ' | sha256sum --check -',
    'tar --no-same-owner -xzf recovery.tar.gz',
    'node ' + entry + ' --help',
    ...(service ? ["printf '" + service.toUpperCase() + "_DIR=%s\\n' \"$d\""] : []),
  ].join(' && ');
  return {sourceCommit, ciRun, ...evidence, path, sha256, files: modules.length + Number(auth), shellCommand};
}

if (process.argv[1] && resolve(process.argv[1]) === script) {
  try {
    console.log(JSON.stringify(packNativeRecovery(process.argv.slice(2))));
  } catch (error) {
    const code = /^(native-pack-[a-z-]+|auth-release-[a-z-]+|complete-exact-ci-required|clean-exact-source-required)$/.test(error?.message)
      ? error.message : 'native-pack-failed';
    console.error(JSON.stringify({error: code}));
    process.exitCode = 1;
  }
}
