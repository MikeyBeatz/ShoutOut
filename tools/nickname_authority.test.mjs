import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { nicknameRulesCandidate, nicknameClientCandidate } from './rules/nickname_candidate.mjs';
import { functionDependencyClosure } from './function_artifact.mjs';
import { validateConfig } from './web_environment.mjs';
test('nickname preparation is absent from existing function entry and has an isolated dependency closure', () => {
  const read = name => readFileSync(new URL('../functions/' + name, import.meta.url), 'utf8');
  const existing = functionDependencyClosure('content.js', read), prepared = functionDependencyClosure('nickname_host.js', read);
  assert(!existing.includes('nickname.js')); assert(!existing.includes('nickname_host.js'));
  assert(prepared.includes('nickname.js')); assert(prepared.includes('operation_retention.js'));
  for (const artifact of [existing, prepared]) {
    assert(artifact.includes('nickname_namespace_epoch.js'));
    assert(!artifact.includes('nickname_namespace_rows.js'));
    assert(!artifact.includes('nickname_namespace_transition.js'));
  }
  assert(!prepared.some(name => name.includes('.test.') || name.includes('_lab')));
});
test('nickname candidate is explicit, off by default and rejects marker drift', () => {
  const source = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.equal(nicknameRulesCandidate(source), source);
  assert(nicknameRulesCandidate(source, true).includes('true; // nickname-authority-gate: prepared candidate'));
  assert.throws(() => nicknameRulesCandidate(source, null));
  assert.throws(() => nicknameRulesCandidate(nicknameRulesCandidate(source, true), true));
});
test('build-side nickname config agrees with DEV-only explicit App Check boolean contract', () => {
  const config = JSON.parse(readFileSync(new URL('../config/dev.json', import.meta.url), 'utf8'));
  validateConfig(config, 'dev'); validateConfig({ ...config, serverNickname: true }, 'dev');
  for (const value of ['true', 1, null]) assert.throws(() => validateConfig({ ...config, serverNickname: value }, 'dev'));
  const noKey = { ...config, serverNickname: true }; delete noKey.appCheckSiteKey;
  assert.throws(() => validateConfig(noKey, 'dev'));
  assert.throws(() => validateConfig({ ...config, serverNickname: true }, 'prod'));
  assert.equal(nicknameClientCandidate(config, 'off').serverNickname, false);
  assert.equal(nicknameClientCandidate(config, 'compatibility').serverNickname, false);
  assert.equal(nicknameClientCandidate(config, 'active').serverNickname, true);
  assert.equal(nicknameClientCandidate(config, 'rollback').serverNickname, true);
  assert.throws(() => nicknameClientCandidate({ ...config, environment: 'prod' }, 'active'));
});
