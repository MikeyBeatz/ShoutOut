import { test } from 'node:test';
import assert from 'node:assert/strict';
import { businessCompletionMain, planBusinessPilotRepair, repairBusinessPilotNickname } from './business_pilot_completion.mjs';
import { requiredTransitionChecks } from './feed_generation_transition.mjs';

test('fixture commands reject ambiguous actions, targets and duplicate options before opening a database', async () => {
  let opened = 0;
  const deps = { openOperator: async () => { opened++; throw Error('unexpected-network'); } };
  for (const args of [[], ['cleanup'], ['apply', '--project', 'shoutout-production-a1b34'],
    ['apply', '--project', 'shoutout-dev-46c81', '--project', 'shoutout-dev-46c81'], ['plan', '--unknown', 'yes'], ['apply', '--ci-run']]) {
    await assert.rejects(businessCompletionMain(args, deps), /business-completion-/);
  }
  assert.equal(opened, 0);
});
test('a green CI without the actual Business emulator step does not authorize this repair', async () => {
  let opened = 0;
  const proof = { commit: 'a'.repeat(40), dirty: '', ci: { headSha: 'a'.repeat(40), status: 'completed', conclusion: 'success', workflowName: 'Flutter checks',
    jobs: [{ conclusion: 'success', steps: requiredTransitionChecks.map(name => ({ name, conclusion: 'success' })) }] } };
  await assert.rejects(businessCompletionMain(['plan', '--project', 'shoutout-dev-46c81', '--confirm-project', 'shoutout-dev-46c81', '--ci-run', '123',
    '--output', 'build/completion-test.json'], { inspectRelease: () => proof, openOperator: async () => { opened++; } }), /business-completion-business-ci-required/);
  assert.equal(opened, 0);
});
test('repair cannot be pointed at another Firebase project even with a plan/digest', async () => {
  await assert.rejects(repairBusinessPilotNickname({ projectId: 'shoutout-production-a1b34' }, {}, {}, {}), /business-completion-target/);
  await assert.rejects(planBusinessPilotRepair({ projectId: 'other' }, {}, {}, {}), /business-completion-target/);
});
test('CLI output paths and exact full CI are enforced before opening a database', async () => {
  let opened = 0;
  const deps = { openOperator: async () => { opened++; }, inspectRelease: () => ({ dirty: 'M tools/file', commit: 'a'.repeat(40) }) };
  const args = ['plan', '--project', 'shoutout-dev-46c81', '--confirm-project', 'shoutout-dev-46c81', '--ci-run', '123'];
  await assert.rejects(businessCompletionMain([...args, '--output', '../proof.json'], deps), /business-completion-build-path/);
  await assert.rejects(businessCompletionMain([...args, '--output', 'build/completion-test.json'], deps), /feed-transition-clean-exact-full-ci-required/);
  assert.equal(opened, 0);
});
