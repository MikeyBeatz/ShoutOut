import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { applyLogoCors, revokeOriginalLogoToken, validateLogoReadPlan, logoReadCors, logoServerProof, main } from './business_logo_read_dev.mjs';
import { logoHash } from './business_logo_dev_release.mjs';
const project = 'shoutout-dev-46c81', bytes = Buffer.from('fixture'), digest = createHash('sha256').update(bytes).digest('hex');
function plan() {
  const body = { kind: 'business-logo-read-dev', projectId: project, sourceCommit: 'a'.repeat(40), serverProof: logoServerProof,
    uid: 'fixture', A: { path: 'businessLogos/fixture/logo-1.png', generation: '123', digest },
    before: [], after: logoReadCors, bucketMetageneration: '17' };
  return { ...body, digest: logoHash(body) };
}
test('read plan fixes project, exact source, GET origins and one existing image without secret material', () => {
  const p = plan(); validateLogoReadPlan(p, p.sourceCommit);
  for (const change of [p => p.projectId = 'production', p => p.after[0].origin.push('*'), p => p.after[0].method.push('PUT'),
    p => p.A.path = 'businessLogos/foreign/logo-1.png', p => p.before = logoReadCors, p => p.serverProof = 'b'.repeat(64)]) {
    const q = structuredClone(p); change(q); const { digest: _, ...body } = q; q.digest = logoHash(body);
    assert.throws(() => validateLogoReadPlan(q, p.sourceCommit), /invalid-plan/);
  }
  assert.throws(() => validateLogoReadPlan(p, 'b'.repeat(40)), /invalid-plan/);
});
test('CORS patches only its field, requires current metageneration and is idempotent', async () => {
  const p = plan(); let meta = { cors: [], metageneration: '17', location: 'US-EAST1' }, writes = 0;
  const bucket = { name: project + '.firebasestorage.app', getMetadata: async () => [meta], setMetadata: async (body, guards) => {
    assert.deepEqual(body, { cors: logoReadCors }); assert.deepEqual(guards, { ifMetagenerationMatch: '17' });
    meta = { ...meta, ...body, metageneration: '18' }; writes++;
  } };
  assert.equal((await applyLogoCors(bucket, p)).changed, true);
  assert.equal((await applyLogoCors(bucket, p)).changed, false); assert.equal(writes, 1); assert.equal(meta.location, 'US-EAST1');
  meta = { cors: [], metageneration: '19' }; await assert.rejects(applyLogoCors(bucket, p), /bucket-drift/);
  meta = { cors: [{ origin: ['https://foreign'] }], metageneration: '17' }; await assert.rejects(applyLogoCors(bucket, p), /bucket-drift/);
  assert.equal(writes, 1);
});
test('old-token revocation is generation and metageneration guarded, preserves bytes and checks actual denial', async () => {
  const p = plan(); let revoked = false, writes = 0;
  const meta = () => ({ generation: '123', metageneration: '5', metadata: { shoutoutLogoDigest: digest,
    ...(revoked ? {} : { firebaseStorageDownloadTokens: 'local-token-fixture' }) } });
  const bucket = { name: project + '.firebasestorage.app', file: path => {
    assert.equal(path, p.A.path); return { getMetadata: async () => [meta()], download: async () => [bytes], setMetadata: async (body, options) => {
      assert.deepEqual(body, { metadata: { firebaseStorageDownloadTokens: null } });
      assert.deepEqual(options, { ifGenerationMatch: '123', ifMetagenerationMatch: '5' }); revoked = true; writes++;
    } };
  } };
  const read = async () => ({ status: revoked ? 403 : 200 });
  const result = await revokeOriginalLogoToken(bucket, p, read);
  assert.deepEqual(result, { changed: true, originalTokens: 1, oldTokenAccessDenied: true, generationUnchanged: true });
  assert.equal(JSON.stringify(result).includes('local-token'), false);
  assert.equal((await revokeOriginalLogoToken(bucket, p, read)).changed, false); assert.equal(writes, 1);
  revoked = false; await assert.rejects(revokeOriginalLogoToken(bucket, p, async () => ({ status: 200 })), /still-valid/);
  const foreign = structuredClone(p); foreign.A.generation = '999'; await assert.rejects(revokeOriginalLogoToken(bucket, foreign, read), /image-drift/);
});
test('wrong target and missing exact CI stop before credential access', async () => {
  const deps = { openDatabase: () => assert.fail('credentials'), connect: () => assert.fail('credentials'),
    inspectRelease: () => ({ dirty: 'dirty' }) };
  await assert.rejects(main(['apply', '--project', 'production', '--confirm-project', 'production'], deps), /explicit-dev/);
  await assert.rejects(main(['apply', '--project', project, '--confirm-project', project], deps), /clean-exact-full-ci/);
});
