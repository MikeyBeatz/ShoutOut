import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {nativeWebConfig, verifyAuthRelease, verifyNativeRelease} from './registration_native_release.mjs';
import {digest} from './registration_protection_state.mjs';
import {fingerprint} from './web_environment.mjs';

const required = '10c39b56c2308248de2523d3576e0d4d7bc95543';
const baseline = '2f30863d94eaeb6f8dbdd35fff47116d7e580213';
const pin = '2696d443c2484722ff9b3ad4e0365e47ec7efe3398b5c1472acad12b36f88ba4';
const workflow = readFileSync(new URL('../.github/workflows/flutter.yml', import.meta.url), 'utf8');
const success = {status:'completed', conclusion:'success'};

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'auth-release-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  function tree(name, sourceCommit, ciRun) {
    const root = join(dir, name);
    const directory = join(root, 'build', 'web-dev');
    const env = join(root, 'build', 'environments');
    const manifestPath = join(env, 'dev.manifest.json');
    mkdirSync(directory, {recursive:true});
    mkdirSync(env, {recursive:true});
    for (const file of ['index.html','main.dart.js','auth-action.html','other.js']) {
      writeFileSync(join(directory, file), name + ':' + file);
    }
    const steps = [...workflow.matchAll(/^      - name: (.+)$/gm)].map(([,value]) => ({name:value.trim(), ...success}));
    const ci = {headSha:sourceCommit, ...success, url:'https://github.com/MikeyBeatz/ShoutOut/actions/runs/' + ciRun,
      jobs:[{name:'verify', ...success, steps}]};
    function build(config = nativeWebConfig(false)) {
      writeFileSync(join(directory, 'app-config.json'), JSON.stringify(config));
      const body = {mode:'release', sourceCommit, dirty:false, config, files:fingerprint(directory)};
      writeFileSync(manifestPath, JSON.stringify(body));
      return body;
    }
    const manifest = build();
    return {root, directory, sourceCommit, ciRun, manifestPath, build, manifest, workflow, ci, steps,
      head:sourceCommit, dirty:'', common:dir, origin:'https://github.com/MikeyBeatz/ShoutOut.git'};
  }
  const now = tree('new', 'a'.repeat(40), '123');
  const old = tree('old', baseline, '53063280679');
  // The actual release manifest and its app configuration do not belong in
  // fixtures. Stand in only for the digest of these exact synthetic bytes.
  const bytes = readFileSync(old.manifestPath);
  const hash = crypto.hash;
  t.mock.method(crypto, 'hash', (algorithm, input, encoding) =>
    algorithm === 'sha256' && encoding === 'hex' && bytes.equals(input)
      ? pin : hash(algorithm, input, encoding));
  const checked = [];
  function exec(command, args, {cwd, env}) {
    const target = cwd === now.root ? now : old;
    assert.equal(target.root, cwd);
    if (env || args[0] === 'merge-base') assert.equal(env.GIT_NO_REPLACE_OBJECTS, '1');
    if (command === 'git') {
      switch (args.join(' ')) {
        case 'rev-parse --show-toplevel': return target.root;
        case 'rev-parse --path-format=absolute --git-common-dir': return target.common;
        case 'remote get-url origin': return target.origin;
        case 'rev-parse HEAD': return target.head;
        case 'status --porcelain --untracked-files=all': return target.dirty;
        case 'show ' + target.sourceCommit + ':.github/workflows/flutter.yml': return target.workflow;
        case 'merge-base --is-ancestor ' + required + ' ' + now.sourceCommit:
          if (now.missing) throw Error('missing-fix');
          checked.push('ancestor');
          return '';
        case 'diff --name-only --no-ext-diff ' + required + ' ' + now.sourceCommit +
          ' -- lib/main.dart lib/app_check_bootstrap*.dart': return now.changed ?? '';
        default: assert.fail(args.join(' '));
      }
    }
    assert.equal(command, 'gh-test');
    if (args[0] === 'run') {
      assert.deepEqual(args.slice(0, 5), ['run','view',target.ciRun,'--repo','MikeyBeatz/ShoutOut']);
      checked.push(target.ciRun);
      return JSON.stringify(target.ci);
    }
    assert.deepEqual(args.slice(0, 2), ['api','repos/MikeyBeatz/ShoutOut/actions/runs/' + target.ciRun]);
    target.duringCi?.();
    return JSON.stringify({path:'.github/workflows/flutter.yml',headSha:target.sourceCommit});
  }
  return {now, old, checked, input:{root:now.root, rollbackRoot:old.root,
    sourceCommit:now.sourceCommit, ciRun:123, exec, gh:'gh-test'}};
}

test('Auth pins the compatible release and rollback to two full CI runs', t => {
  const {input, now, checked} = fixture(t);
  const files = {...now.manifest.files};
  delete files['other.js'];
  assert.deepEqual(verifyAuthRelease(input), {sourceCommit:now.sourceCommit, ciRun:'123',
    artifactDigest:digest(now.manifest), rollbackDigest:pin, files});
  assert.deepEqual(checked, ['ancestor','123','53063280679','ancestor']);
  // No relaxation of the separate preload gate.
  assert.throws(() => verifyNativeRelease({...input, directory:now.directory, manifestPath:now.manifestPath}),
    /native-preload-artifact-required/);
});

test('Auth rejects an old or unrelated source and mismatched checkout', t => {
  const {input, now, old} = fixture(t);
  for (const change of [{sourceCommit:baseline}, {ciRun:old.ciRun}, {rollbackRoot:now.root}]) {
    assert.throws(() => verifyAuthRelease({...input, ...change}), /auth-release-pair/);
  }
  now.missing = true;
  assert.throws(() => verifyAuthRelease(input), /missing-fix/);
  now.missing = false;
  now.changed = 'lib/main.dart';
  assert.throws(() => verifyAuthRelease(input), /auth-release-startup/);
  now.changed = '';
  old.common = old.root;
  assert.throws(() => verifyAuthRelease(input), /auth-release-repository/);
  old.common = now.common;
  for (const tree of [now, old]) {
    for (const [field, value] of [['origin','https://github.com/example/ShoutOut.git'],
      ['head','b'.repeat(40)],['dirty','?? untracked']]) {
      const original = tree[field];
      tree[field] = value;
      assert.throws(() => verifyAuthRelease(input), /auth-release-source/);
      tree[field] = original;
    }
  }
});

test('Auth requires complete current and fallback workflow jobs and exact commits', t => {
  const {input, now, old} = fixture(t);
  for (const tree of [now, old]) {
    const build = tree.steps.find(step => step.name === 'Build web');
    build.conclusion = 'skipped';
    assert.throws(() => verifyAuthRelease(input), /complete-exact-ci/);
    build.conclusion = 'success';
    tree.ci.headSha = 'c'.repeat(40);
    assert.throws(() => verifyAuthRelease(input), /complete-exact-ci/);
    tree.ci.headSha = tree.sourceCommit;
    tree.workflow = workflow.replace(/^      - name: Test B4 .+$/gm, '');
    assert.throws(() => verifyAuthRelease(input), /complete-exact-ci/);
    tree.workflow = workflow;
  }
});

test('Auth rejects preload, rollback byte changes and stale client reuse', t => {
  const {input, now, old} = fixture(t);
  now.build(nativeWebConfig(true));
  assert.throws(() => verifyAuthRelease(input), /native-preload-artifact/);
  now.build();
  writeFileSync(old.manifestPath, JSON.stringify(old.manifest) + '\n');
  assert.throws(() => verifyAuthRelease(input), /auth-release-manifest/);
  old.build();
  writeFileSync(join(now.directory, 'main.dart.js'), readFileSync(join(old.directory, 'main.dart.js')));
  now.build();
  assert.throws(() => verifyAuthRelease(input), /auth-release-changed/);
});

test('Auth rechecks candidate source and other build files after the second CI query', t => {
  const {input, now, old} = fixture(t);
  old.duringCi = () => {now.dirty = ' M file';};
  assert.throws(() => verifyAuthRelease(input), /auth-release-source/);
  now.dirty = '';
  old.duringCi = () => writeFileSync(join(now.directory, 'other.js'), 'drift');
  assert.throws(() => verifyAuthRelease(input), /exact-registration-artifact/);
});
