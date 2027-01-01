import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename, delimiter, dirname, join, posix} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {firestoreModules, packNativeRecovery, recoveryModules} from './registration_native_pack.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const entry = 'tools/registration_native_recovery_cli.mjs';
const firestoreEntry = 'tools/registration_firestore_cli.mjs';
const project = '--project=shoutout-dev-46c81';
const workflow = '.github/workflows/flutter.yml';
const checks = ['Test', 'Test development tools', 'Test Firestore Rules and server transactions',
  'Test final account retention cleanup', 'Build web'];
const success = {status: 'completed', conclusion: 'success'};

// Use a disposable Git repository with the real modules, never the caller's
// index, global Git credentials, GitHub CLI or a live Firebase session.
function fixture(t, {omit, firestore = false, origin = 'https://github.com/MikeyBeatz/ShoutOut.git'} = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'native-pack-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const repo = join(dir, 'source');
  const shell = join(dir, 'shell');
  mkdirSync(repo);
  mkdirSync(shell);
  const gitEnv = {...process.env, GIT_CONFIG_GLOBAL: join(dir, 'empty.gitconfig'), GIT_CONFIG_NOSYSTEM: '1'};
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE']) delete gitEnv[k];
  const git = (...args) => execFileSync('git', args, {cwd: repo, env: gitEnv, encoding: 'utf8', windowsHide: true});
  const add = (file, data) => {
    const path = join(repo, file);
    mkdirSync(dirname(path), {recursive: true});
    writeFileSync(path, data);
  };
  git('init', '-q');
  git('remote', 'add', 'origin', origin);
  add('.gitignore', 'build/\n');
  add(workflow, ['  verify:', ...checks.map(n => '      - name: ' + n)].join('\n'));
  for (const file of new Set(firestore ? [...recoveryModules, ...firestoreModules] : recoveryModules)) {
    if (file !== omit) add(file, readFileSync(join(root, file), 'utf8').replaceAll('\r\n', '\n'));
  }
  for (const file of ['config/dev.json', 'docs/local/mock.json', 'tools/node_modules/mock.js',
    'tools/registration_native_rehearsal.mjs', 'tools/registration_native_session.test.mjs']) add(file, 'EXCLUDED');
  git('add', '--all');
  git('-c', 'user.name=Mock', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture');
  const sha = git('rev-parse', 'HEAD').trim();
  const args = [project, '--source-commit=' + sha, '--ci-run=123'];
  if (firestore) args.push('--firestore');
  const job = {...success, name: 'verify', steps: checks.map(name => ({...success, name}))};
  const ci = {...success, headSha: sha, jobs: [job], url: 'https://github.com/MikeyBeatz/ShoutOut/actions/runs/123'};
  const run = {headSha: sha, path: workflow};
  function exec(program, argv, options) {
    if (program === 'mock-gh') {
      assert(['run', 'api'].includes(argv[0]));
      return JSON.stringify(argv[0] === 'run' ? ci : run);
    }
    assert(['git', 'tar'].includes(program));
    return execFileSync(program, argv, {...options, env: gitEnv});
  }
  const pack = () => packNativeRecovery(args, {root: repo, gh: 'mock-gh', exec});
  return {dir, repo, shell, sha, pack, add, job, run};
}

function verifyClosure(entryPoint, modules) {
  const files = new Set([entryPoint]);
  for (const file of files) {
    assert(modules.includes(file), file);
    const source = readFileSync(join(root, file), 'utf8');
    for (const [, ref] of source.matchAll(/\b(?:from\s*|import\s*(?:\(\s*)?)['"]([^'"]+)['"]/g)) {
      if (ref.startsWith('node:')) continue;
      assert(ref.startsWith('.'), ref);
      files.add(posix.join(posix.dirname(file), ref));
    }
  }
  assert.deepEqual([...files].sort(), modules);
}

test('portable module closure covers static and dynamic ESM references and contains no unneeded files', () => {
  verifyClosure(entry, recoveryModules);
  verifyClosure(firestoreEntry, firestoreModules);
});

test('approved archive runs the real help entry point in a fresh directory without Git, npm or secrets', t => {
  const f = fixture(t);
  const p = f.pack();
  assert.equal(p.sourceCommit, f.sha);
  assert.equal(p.requiredChecks, checks.length);
  assert.equal(p.files, recoveryModules.length);
  assert.equal(p.path, join(f.repo, 'build', 'registration-native-' + f.sha + '.tar.gz'));
  const bytes = readFileSync(p.path);
  assert.equal(p.sha256, createHash('sha256').update(bytes).digest('hex'));
  assert.deepEqual(f.pack(), p);
  const command = p.shellCommand.split(' && ');
  assert(command[3].includes(p.sha256 + ' | sha256sum --check -'));
  assert.match(command[4], /^tar /);
  assert.equal(command[5], 'node ' + entry + ' --help');
  const files = execFileSync('tar', ['-tzf', p.path], {encoding: 'utf8', windowsHide: true})
    .split(/\r?\n/).filter(f => f && !f.endsWith('/'));
  assert.deepEqual(files, recoveryModules);
  execFileSync('tar', ['-xzf', p.path], {cwd: f.shell, windowsHide: true});
  for (const name of ['.git', 'node_modules', 'config', 'docs', 'tools/node_modules']) {
    assert.equal(existsSync(join(f.shell, name)), false);
  }
  const env = {HOME: f.shell, USERPROFILE: f.shell, PATH: ''};
  if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
  const output = execFileSync(process.execPath, [entry, '--help'],
    {cwd: f.shell, encoding: 'utf8', env, timeout: 10000, windowsHide: true});
  assert.match(output, /inspect/);
  assert.match(output, /preflight/);
  assert.match(output, /restore/);
  // --help deliberately skips the session. Load its lazy imports from the
  // extracted directory and exercise both reads up to the mock boundary.
  const offline = `
    import assert from 'node:assert/strict';
    import {recoveryCommand} from './tools/registration_native_recovery_cli.mjs';
    const session = await import('./tools/registration_native_session.mjs');
    assert.equal(typeof session.cloudShellOperator, 'function');
    assert.equal(typeof session.bindRecoverySession, 'function');
    for (const [action, purpose] of [['inspect','--rehearsal'],['preflight','--rehearsal'],['preflight','--pilot']]) {
      await assert.rejects(recoveryCommand([action, '${project}', '--cloud-shell', purpose], {
        openCloud(options) {
          assert.equal(options.recoveryOnly, true);
          assert.equal(options.recovery.shell, true);
          assert.equal(options.recovery.rehearsal, purpose === '--rehearsal');
          assert.equal(options.recovery.preflight, action === 'preflight');
          assert.equal(options.recovery.mode, 'inspect');
          throw Error('offline-boundary');
        },
      }), /offline-boundary/);
    }
  `;
  execFileSync(process.execPath, ['--input-type=module', '-e', offline],
    {cwd: f.shell, env, timeout: 10000, windowsHide: true});
  assert.equal(existsSync(join(f.shell, 'docs')), false);
  writeFileSync(p.path, 'modified');
  assert.throws(f.pack, /native-pack-output/);
  assert.equal(readFileSync(p.path, 'utf8'), 'modified');
});

const bash = process.platform === 'win32' ? join(process.env.ProgramFiles ?? '', 'Git', 'bin', 'bash.exe') : '/bin/bash';
function shellRunner(f, p) {
  const temp = join(f.dir, 'tmp');
  mkdirSync(temp);
  const run = () => spawnSync(bash, ['--noprofile', '--norc', '-c', p.shellCommand], {
    cwd: f.shell, encoding: 'utf8', windowsHide: true, timeout: 15000,
    env: {HOME: f.shell, TMPDIR: temp, PATH: dirname(process.execPath) + delimiter + process.env.PATH,
      ...(process.platform === 'win32' && {SystemRoot: process.env.SystemRoot})},
  });
  return {run, temp, file: join(f.shell, basename(p.path))};
}

test('Cloud Shell command verifies the private copy before extraction', {skip: !existsSync(bash)}, t => {
  const f = fixture(t);
  const p = f.pack();
  const {run, temp, file} = shellRunner(f, p);
  writeFileSync(file, 'damaged');
  const bad = run();
  assert.notEqual(bad.status, 0);
  const dirs = readdirSync(temp);
  assert.equal(dirs.length, 1);
  assert.deepEqual(readdirSync(join(temp, dirs[0])), ['recovery.tar.gz']);
  copyFileSync(p.path, file);
  const good = run();
  assert.equal(good.status, 0, good.stderr);
  assert.match(good.stdout, /inspect/);
  assert.match(good.stdout, /restore/);
});

test('Firestore archive runs offline without the audit CLI, npm, config or a signed-in account', t => {
  const f = fixture(t, {firestore: true});
  const p = f.pack();
  assert.equal(p.path, join(f.repo, 'build', 'registration-firestore-' + f.sha + '.tar.gz'));
  assert.equal(p.files, firestoreModules.length);
  assert.deepEqual(f.pack(), p);
  assert.equal(p.sha256, createHash('sha256').update(readFileSync(p.path)).digest('hex'));
  execFileSync('tar', ['-xzf', p.path], {cwd: f.shell, windowsHide: true});
  const paths = readdirSync(f.shell, {recursive: true}).map(name => name.replaceAll('\\', '/')).sort();
  assert.deepEqual(paths, ['functions', 'tools', ...firestoreModules].sort());
  assert(!paths.includes(entry));
  const env = {HOME: f.shell, USERPROFILE: f.shell, PATH: ''};
  if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
  const run = arg => spawnSync(process.execPath, [firestoreEntry, arg],
    {cwd: f.shell, env, encoding: 'utf8', timeout: 10000, windowsHide: true});
  const help = run('--help');
  assert.equal(help.status, 0, help.stderr);
  assert.match(JSON.stringify(JSON.parse(help.stdout).usage), /restore/);
  assert.equal(run('pilot').status, 1);
  assert.deepEqual(readdirSync(f.shell).sort(), ['functions', 'tools']);
  f.job.steps[0].conclusion = 'skipped';
  assert.throws(f.pack, /complete-exact-ci-required/);
});

test('Cloud Shell can verify the Firestore archive again without overwriting an earlier session',
  {skip: !existsSync(bash)}, t => {
    const f = fixture(t, {firestore: true});
    const p = f.pack();
    const {run, temp, file} = shellRunner(f, p);
    const prefix = 'shoutout-firestore-' + f.sha + '-';
    const dirs = () => readdirSync(f.shell).filter(n => n.startsWith(prefix));
    writeFileSync(file, 'damaged');
    assert.notEqual(run().status, 0);
    const [bad] = dirs();
    assert.deepEqual(readdirSync(join(f.shell, bad)), ['recovery.tar.gz']);
    copyFileSync(p.path, file);
    const unpack = () => {
      const result = run();
      assert.equal(result.status, 0, result.stderr);
      const dir = result.stdout.trim().split('/').at(-1);
      assert.match(result.stdout, /FIRESTORE_DIR=/);
      assert(dirs().includes(dir));
      assert(existsSync(join(f.shell, dir, firestoreEntry)));
      return dir;
    };
    const first = unpack();
    writeFileSync(join(f.shell, first, 'marker'), 'keep');
    assert.notEqual(unpack(), first);
    assert.equal(readFileSync(join(f.shell, first, 'marker'), 'utf8'), 'keep');
    assert.deepEqual(readdirSync(temp), []);
  });

test('only the exact DEV command can reach source checks', () => {
  const args = [project, '--source-commit=' + 'a'.repeat(40), '--ci-run=1'];
  for (const argv of [[], args.slice(1), [...args, project], [...args, '--apply'], [...args, '--output=elsewhere'],
    [...args, '--firestore', '--firestore'], [...args, '--firestore=1'], [...args, '--firestore', '--apply'],
    [project, '--source-commit=HEAD', args[2]], ['--project=shoutout-production-a1b34', ...args.slice(1)]]) {
    assert.throws(() => packNativeRecovery(argv, {exec: () => assert.fail()}), /native-pack-arguments/);
  }
});

test('unrelated origin, skipped checks, wrong CI and dirty source cannot produce a bundle', t => {
  const other = fixture(t, {origin: 'https://github.com/elsewhere/ShoutOut.git'});
  assert.throws(other.pack, /native-pack-origin/);
  const f = fixture(t);
  f.job.steps[0].conclusion = 'skipped';
  assert.throws(f.pack, /complete-exact-ci-required/);
  f.job.steps[0].conclusion = 'success';
  f.run.headSha = 'b'.repeat(40);
  assert.throws(f.pack, /complete-exact-ci-required/);
  f.run.headSha = f.sha;
  f.add('untracked', 'missing in commit');
  assert.throws(f.pack, /native-pack-source/);
  assert.equal(existsSync(join(f.repo, 'build')), false);
});

test('missing source and export-ignore both stop packaging before output', t => {
  const incomplete = fixture(t, {omit: entry});
  assert.throws(incomplete.pack, /native-pack-incomplete-tree/);
  const ignored = fixture(t);
  ignored.add('.git/info/attributes', entry + ' export-ignore\n');
  assert.throws(ignored.pack, /native-pack-contents/);
  assert.equal(existsSync(join(ignored.repo, 'build')), false);
});
