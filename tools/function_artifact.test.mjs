import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareFunctionArtifact } from './function_artifact.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
test('both real artifacts include runtime dependency closure and exclude all lab/test modules', () => {
  for (const [directory, entry] of [['functions-content', 'content.js'], ['functions-account-deletion', 'account_deletion_dev.js']]) {
    const artifact = prepareFunctionArtifact(root, directory, entry);
    assert.equal(artifact.files.includes('retention_runtime.js'), entry === 'content.js');
    assert.equal(artifact.files.includes('delete_private_reply.js'), entry === 'content.js');
    for (const required of ['feed_runtime.js', 'feed_index_paths.js', 'feed_early_erasure_queue.js', 'feed_account_retention_runner.js',
      'feed_block_index_store.js', 'feed_account_retention_store.js', 'feed_index_gc_store.js']) assert(artifact.files.includes(required), required);
    const actual = readdirSync(artifact.target).filter(file => file.endsWith('.js')).sort();
    // The scheduled content cleanup needs the block codec, never the callable host.
    assert(!actual.includes('read_sync.js'));
    for (const name of ['registration_guard_host.js', 'registration_guard_lab.js', 'registration_guard_error.js',
      'registration_guard_dev_host.js', 'registration_guard_entry.js', 'registration_guard_runtime.js']) assert(!actual.includes(name), 'Registration request hosts must not enter existing release artifacts.');
    for (const name of ['registration_guard.js', 'registration_guard_profile.js', 'registration_guard_installation.js', 'registration_guard_maintenance.js', 'registration_guard_configuration.js']) {
      assert.equal(actual.includes(name), entry === 'account_deletion_dev.js', 'Only disabled maintenance belongs to the existing account worker.');
    }
    assert.equal(actual.includes('read_sync_blocks.js'), entry === 'content.js');
    assert(!actual.includes('read_sync_host.js'));
    assert(!actual.includes('read_sync_runtime.js'));
    assert(actual.includes('feed_generation_format.js'));
    assert(!actual.includes('feed_generation_transition.js'));
    assert(!actual.includes('feed_transition_operator.js'));
    assert(!actual.includes('feed_b3_pilot.js'));
    assert(!actual.includes('feed_b4_pilot.js'));
    assert(!actual.includes('feed_news_pilot.js'));
    assert(!actual.includes('private_reply_deletion_pilot.js'));
    assert(!actual.includes('private_report_removal_pilot.js'));
    assert(!actual.includes('moderation_business_pilot.js'));
    for (const name of ['business_logo.js', 'business_logo_image.js', 'business_logo_storage.js',
      'business_logo_runtime.js', 'business_logo_cleanup_adapter.js', 'business_logo_deployment.js']) {
      assert.equal(actual.includes(name), entry === 'content.js', 'Only the existing receipt worker admits logo maintenance.');
    }
    assert(!actual.includes('business_logo_host.js')); assert(!actual.includes('business_logo_orphans.js'));
    assert.equal(actual.includes('business_review.js'), entry === 'content.js');
    assert.equal(actual.includes('decide_content_reports.js'), entry === 'content.js');
    assert(!actual.includes('content_report_decision_pilot.js'));
    assert.equal(actual.includes('remove_reported_public_content.js'), entry === 'content.js');
    assert.equal(actual.includes('moderation_sanctions.js'), entry === 'content.js');
    assert(actual.includes('moderation_retention.js'));
    assert(!actual.includes('public_report_removal_pilot.js'));
    assert.equal(actual.includes('remove_reported_private_reply.js'), entry === 'content.js');
    assert(!actual.includes('feed_news_lab.js'));
    assert(!actual.includes('feed_news_detection_model.js'));
    assert.equal(actual.includes('feed_serving_options.js'), entry === 'content.js');
    assert.deepEqual(actual, artifact.files);
    const manifest = JSON.parse(readFileSync(resolve(artifact.target, 'package.json')));
    assert.equal(manifest.main, entry); assert.equal(manifest.scripts, undefined);
    for (const name of actual) {
      assert(!/(?:_lab|\.test)\.js$/.test(name));
      const code = readFileSync(resolve(artifact.target, name), 'utf8');
      assert.equal(code, readFileSync(resolve(root, 'functions', name), 'utf8'));
      for (const match of code.matchAll(/\b(?:from\s*|import\s*)['"](\.[^'"]+)['"]/g)) assert(actual.includes(match[1].slice(2)), `${name}: ${match[1]}`);
      for (const match of code.matchAll(/\bfrom\s*['"]([^.'"][^'"]+)['"]/g)) {
        const dependency = match[1]; if (dependency.startsWith('node:')) continue;
        const packageName = dependency.split('/').slice(0, dependency.startsWith('@') ? 2 : 1).join('/');
        assert(Object.hasOwn(manifest.dependencies, packageName), `${name}: undeclared ${packageName}`);
      }
    }
  }
});

test('artifact preparation rejects fixture imports and removes obsolete root modules', t => {
  const temporary = mkdtempSync(resolve(tmpdir(), 'shoutout-artifact-'));
  t.after(() => {
    assert.equal(dirname(temporary), resolve(tmpdir())); assert(temporary.startsWith(resolve(tmpdir(), 'shoutout-artifact-')));
    rmSync(temporary, { recursive: true });
  });
  const source = resolve(temporary, 'functions'); mkdirSync(source);
  writeFileSync(resolve(source, 'entry.js'), "export { value } from './helper.js';");
  writeFileSync(resolve(source, 'helper.js'), 'export const value = 1;');
  writeFileSync(resolve(source, 'package.json'), '{"scripts":{"test":"unsafe"}}');
  writeFileSync(resolve(source, 'package-lock.json'), '{}');
  const initial = prepareFunctionArtifact(temporary, 'artifact', 'entry.js');
  writeFileSync(resolve(initial.target, 'stale_lab.js'), 'throw new Error();');
  const final = prepareFunctionArtifact(temporary, 'artifact', 'entry.js');
  assert.deepEqual(readdirSync(final.target).filter(name => name.endsWith('.js')).sort(), ['entry.js', 'helper.js']);
  writeFileSync(resolve(source, 'entry.js'), "export { value } from './helper_lab.js';");
  assert.throws(() => prepareFunctionArtifact(temporary, 'artifact', 'entry.js'), /unsafe-functions-artifact-module/);
  writeFileSync(resolve(source, 'entry.js'), "export { value } from '../helper.js';");
  assert.throws(() => prepareFunctionArtifact(temporary, 'artifact', 'entry.js'), /unsafe-functions-artifact-import/);
  assert.throws(() => prepareFunctionArtifact(temporary, '../../outside', 'entry.js'), /unsafe-functions-artifact-directory/);
});

test('separate prepared B2 host has a complete package without joining current live artifacts', () => {
  const artifact = prepareFunctionArtifact(root, 'functions-read-sync', 'read_sync_host.js');
  for (const name of ['read_sync_host.js', 'read_sync_runtime.js', 'read_sync.js', 'read_sync_blocks.js', 'callable_security.js']) assert(artifact.files.includes(name));
  assert(!artifact.files.includes('content.js')); assert(!artifact.files.includes('index.js'));
  assert(artifact.files.every(name => !/(?:_lab|\.test)\.js$/.test(name)));
});

test('logo host has its own complete package and keeps active schedules out', () => {
  const artifact = prepareFunctionArtifact(root, 'functions-business-logo', 'business_logo_host.js');
  for (const name of ['business_logo_host.js', 'business_logo_runtime.js', 'business_logo.js', 'business_logo_image.js',
    'business_logo_storage.js', 'callable_security.js', 'operation_retention.js']) assert(artifact.files.includes(name));
  assert(!artifact.files.includes('content.js')); assert(!artifact.files.includes('receipt_cleanup_schedule.js'));
  assert(artifact.files.includes('business_logo_deployment.js'));
});
