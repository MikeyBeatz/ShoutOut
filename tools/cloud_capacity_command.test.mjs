import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve, sep } from 'node:path';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { capacityCommand, parseCapacityCommand } from './cloud_capacity_command.mjs';
import { capacityRequiredChecks } from './cloud_capacity_management.mjs';
import { writeCapacityCheckpoint } from './cloud_capacity_runner.mjs';

const root = resolve(import.meta.dirname, '..'), p = 'shoutout-capacity-20261201', n = '256947301604', source = 'a'.repeat(40);
function fixture(t) {
  const build = resolve(root, 'build'); mkdirSync(build, { recursive: true });
  const folder = mkdtempSync(resolve(build, 'capacity-command-test-'));
  t.after(() => { assert(folder.startsWith(build + sep)); rmSync(folder, { recursive: true, force: true }); });
  const args = ['--project', p, '--project-number', n, '--directory', folder, '--ci-run', '123'];
  const proof = { commit: source, dirty: '', ci: { headSha: source, status: 'completed', conclusion: 'success', workflowName: 'Flutter checks',
    jobs: [{ conclusion: 'success', steps: capacityRequiredChecks.map(name => ({ name, conclusion: 'success' })) }] } };
  return { folder, args, proof, deps: { inspectRelease: () => proof } };
}
test('operator requires exact project/number, private build path, known commands/options and explicit CI/digest', () => {
  const args = ['plan', '--project', p, '--project-number', n, '--directory', 'build/capacity-test', '--ci-run', '123'];
  assert.equal(parseCapacityCommand(args).action, 'plan');
  for (const bad of [args.map(a => a === p ? 'shoutout-dev-46c81' : a), args.map(a => a === n ? '111111111111' : a),
    args.map(a => a === 'build/capacity-test' ? 'docs/private' : a), [...args, '--project', p], ['run', ...args.slice(1)],
    ['install', ...args.slice(1)]]) assert.throws(() => parseCapacityCommand(bad), /capacity-command-/);
});
test('plan/status/STOP are local, preserve the fixed target and never export private installation material', async t => {
  const f = fixture(t), prepared = await capacityCommand(['plan', ...f.args], f.deps);
  assert.equal(prepared.cloudWrites, 0); assert.equal(prepared.indexCount, 17); assert.equal(prepared.fieldCount, 26);
  writeCapacityCheckpoint(resolve(f.folder, 'installation.json'), { phase: 'preparing', private: { debugToken: 'MUST-NOT-EXPORT', secretSeeds: 'MUST-NOT-EXPORT' } });
  const status = await capacityCommand(['status', ...f.args]); assert.equal(status.installationPhase, 'preparing');
  assert(!JSON.stringify(status).includes('MUST-NOT-EXPORT'));
  await capacityCommand(['stop', ...f.args]); assert.equal((await capacityCommand(['status', ...f.args])).stopRequested, true);
});
test('off-source live install refuses before source inspection, OAuth or network; stale CI/changed source refuses plan', async t => {
  const f = fixture(t); let inspected = 0;
  await assert.rejects(capacityCommand(['install', ...f.args, '--approved-digest', 'a'.repeat(64)],
    { inspectRelease: () => { inspected++; return f.proof; } }), /release-off/);
  assert.equal(inspected, 0);
  await capacityCommand(['plan', ...f.args], f.deps); f.proof.ci.conclusion = 'failure';
  await assert.rejects(capacityCommand(['plan', ...f.args], f.deps), /exact-full-ci/);
});
