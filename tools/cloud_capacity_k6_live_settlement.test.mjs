import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { runnerDigest as hash, readCapacityCheckpoint as read, writeCapacityCheckpoint as write,
  ownCapacityCheckpoint as own } from './cloud_capacity_runner.mjs';
import { createCapacityK6LiveSettlementFixture as fixture } from './cloud_capacity_k6_live_settlement_fixture.mjs';
import { capacityK6LiveSettlementApproval, createCapacityK6LiveSettlement as create,
  validateCapacityK6LiveSettlement as validate, initializeCapacityK6LiveSettlement as initialize,
  inspectCapacityK6LiveSettlement as inspect } from './cloud_capacity_k6_live_settlement.mjs';

const bytesHash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const originals = f => [...Object.values(f.settlementDefinition.evidence), ...Object.values(f.oldEvidence)]
  .map(row => ({ path: row.path, sha256: bytesHash(row.path) }));
const unchanged = rows => { for (const row of rows) assert.equal(bytesHash(row.path), row.sha256); };
const rehash = value => { const { digest: ignored, ...body } = value; return { ...body, digest: hash(body) }; };

test('one canonical settlement credits only the approved model, transfers setup once and changes no prior byte', t => {
  const f = fixture(t, { initialize: false }), before = originals(f), d = f.settlementDefinition;
  assert.equal(d.approval, capacityK6LiveSettlementApproval);
  assert.equal(d.canonicalPath, f.oldClaimPath + '.zero-mutation-settlement');
  assert.notEqual(dirname(d.canonicalPath), f.directory);
  const reference = initialize(d), viewed = inspect(reference), firstHash = bytesHash(reference.canonicalPath);
  assert.deepEqual(Object.keys(reference).sort(), ['canonicalPath', 'digest']);
  assert.equal(viewed.complete, true); assert.equal(viewed.operationCreditMicros, 259785743);
  assert.equal(viewed.setupTransferMicros, 115000000); assert.equal(viewed.financials.grossMicros, 1000000000);
  assert.equal(viewed.financials.newOperationCapMicros, 330000000); assert.equal(viewed.financials.reserveBasisPoints, 3000);
  assert.equal(viewed.financials.taxBasisPoints, 2100); assert.equal(viewed.definition.actualInvoiceVerified, false);
  assert.equal(viewed.definition.liveAuthorized, false); assert.equal(viewed.successorClaimPath, reference.canonicalPath + '.continuation-claim');
  assert.equal(read(reference.canonicalPath).oneUse, true); assert.equal(read(reference.canonicalPath).phase, 'complete');
  assert.deepEqual(initialize(d), reference); assert.equal(bytesHash(reference.canonicalPath), firstHash); unchanged(before);
  write(viewed.successorClaimPath, { kind: 'owned-future-claim' });
  assert.deepEqual(inspect(reference).reference, reference); assert.deepEqual(initialize(d), reference);
  assert.throws(() => { viewed.financials.newOperationCapMicros++; }, TypeError); unchanged(before);
});

test('a fresh directory, copied receipt, modified credit or forged reference cannot create another credit', t => {
  const f = fixture(t), d = f.settlementDefinition;
  for (const changed of [{ canonicalPath: resolve(f.directory, 'another-receipt.json') }, { operationCreditMicros: 1 },
    { setupTransferMicros: 0 }, { prior: { ...d.prior, runId: 'new-run' } }, { financials: { ...d.financials, grossMicros: 2000000000 } }])
    assert.throws(() => validate(rehash({ ...structuredClone(d), ...changed })), /evidence-changed/);
  const copied = resolve(f.directory, 'copied-receipt.json'); fs.copyFileSync(f.reference.canonicalPath, copied);
  assert.throws(() => inspect({ ...f.reference, canonicalPath: copied }), /canonical-reference/);
  assert.throws(() => inspect({ ...f.reference, digest: '0'.repeat(64) }), /canonical-reference/);
  assert.throws(() => inspect({ ...f.reference, operationCreditMicros: 259785743 }), /reference/);
  const secondDirectory = resolve(f.directory, 'copied-prior'); fs.mkdirSync(secondDirectory);
  for (const name of fs.readdirSync(f.directory)) if (name.endsWith('.json')) fs.copyFileSync(resolve(f.directory, name), resolve(secondDirectory, name));
  assert.throws(() => create({ directory: secondDirectory }), /ENOENT|canonical-funding/);
});

test('active owners exclude another process and cannot be bypassed by recovery', t => {
  const f = fixture(t, { initialize: false }), d = f.settlementDefinition, release = own(d.canonicalPath + '.lock');
  try {
    assert.throws(() => initialize(d), /owner-active/); assert.throws(() => initialize(d, { recoverDeadOwner: true }), /owner-active/);
    const url = new URL('./cloud_capacity_k6_live_settlement.mjs', import.meta.url).href;
    const child = spawnSync(process.execPath, ['--input-type=module', '-e',
      `import {readFileSync} from 'node:fs';import {initializeCapacityK6LiveSettlement as initialize} from ${JSON.stringify(url)};` +
      `try{initialize(JSON.parse(readFileSync(0,'utf8')));process.exitCode=2;}catch(e){process.stdout.write(e.message);}`],
    { input: JSON.stringify(d), encoding: 'utf8', windowsHide: true });
    assert.equal(child.status, 0, child.stderr); assert.match(child.stdout, /owner-active/);
    assert.equal(fs.existsSync(d.canonicalPath), false);
  } finally { release(); }
  assert.equal(inspect(initialize(d)).complete, true);
});

test('modified prior bytes or sealed evidence fail before receipt creation and remain rejected after completion', t => {
  const f = fixture(t, { initialize: false }), d = f.settlementDefinition, file = d.evidence.release.path, bytes = fs.readFileSync(file);
  fs.appendFileSync(file, '\n');
  assert.throws(() => initialize(d), /frozen-first-attempt/); assert.equal(fs.existsSync(d.canonicalPath), false);
  fs.writeFileSync(file, bytes); const reference = initialize(d), receipt = bytesHash(reference.canonicalPath);
  fs.appendFileSync(f.oldEvidence.bank.path, '\n');
  assert.throws(() => inspect(reference), /old-evidence-changed/); assert.throws(() => initialize(d), /old-evidence-changed/);
  assert.equal(bytesHash(reference.canonicalPath), receipt);
});

test('claims, full ACK, exact GET history, ticket counts and cleanup evidence are independently required', async t => {
  const mutations = [
    ['ACK', 'campaign', row => { row.ackProof = '0'.repeat(64); }, /funding-ack/],
    ['claim-kind', 'claim', row => { row.kind = 'other'; }, /funding-ack/],
    ['mutation', 'management', row => { row.requests[0].method = 'POST'; }, /four-readonly/],
    ['fifth-GET', 'management', row => { row.requests.push({ ...row.requests[3], id: 'extra' }); }, /four-readonly/],
    ['unknown-response', 'management', row => { row.requests[2].state = 'uncertain'; }, /four-readonly/],
    ['different-status', 'management', row => { row.requests[2].response.status = 404; }, /four-readonly/],
    ['resource-created', 'management', row => { row.resources.buckets.push('owned-but-created'); }, /four-readonly/],
    ['identity-ticket', 'cleanup-outcome', row => { row.funding.phaseCounts.identity.issued = 1; }, /no-other-tickets/],
    ['seed-ticket', 'campaign', row => { row.outcome.phaseCounts['seed-base'] = 1; }, /no-other-tickets/],
    ['foreign-cleanup-slot', 'campaign', row => { row.cleanupIssued = { other: 3 }; }, /no-other-tickets/],
    ['not-terminal', 'cleanup-escrow', row => { row.terminal = false; }, /no-other-tickets/],
    ['fresh-billing-enabled', 'management', row => { row.requests[3].response.data.billingEnabled = true; }, /cleanup-evidence/],
    ['changed-delete-time', 'management', row => { row.requests[2].response.data.deleteTime = '2026-12-03T00:00:00Z'; }, /cleanup-evidence/],
  ];
  for (const [label, name, mutate, reason] of mutations) await t.test(label, sub => {
    const f = fixture(sub, { initialize: false }), file = name === 'claim' ? f.oldClaimPath : f.file(name), row = read(file);
    mutate(row); write(file, row);
    assert.throws(() => create({ directory: f.directory }), reason); assert.equal(fs.existsSync(f.settlementDefinition.canonicalPath), false);
  });
});

test('prepared recovery and an unknown completed acknowledgement keep the same one-use receipt identity', async t => {
  for (const phase of ['prepared', 'complete']) await t.test(phase, sub => {
    const f = fixture(sub, { initialize: false }), d = f.settlementDefinition, before = originals(f), rename = fs.renameSync;
    let injected = false;
    fs.renameSync = (from, to) => {
      if (to === d.canonicalPath && !injected && read(from).phase === phase) {
        injected = true; rename(from, to); const error = Error('owned-unknown-rename'); error.code = 'EIO'; throw error;
      }
      return rename(from, to);
    }; syncBuiltinESMExports();
    try { assert.throws(() => initialize(d), /owned-unknown-rename/); }
    finally { fs.renameSync = rename; syncBuiltinESMExports(); }
    assert.equal(injected, true); assert.equal(read(d.canonicalPath).phase, phase); assert.equal(fs.existsSync(d.canonicalPath + '.lock'), false);
    const createdAt = read(d.canonicalPath).createdAt, sync = fs.fsyncSync; let synced = 0, reference;
    fs.fsyncSync = fd => { synced++; return sync(fd); }; syncBuiltinESMExports();
    try { reference = initialize(d); }
    finally { fs.fsyncSync = sync; syncBuiltinESMExports(); }
    assert(synced >= 1, 'even an existing complete record must be synced before its ACK');
    assert.equal(read(reference.canonicalPath).createdAt, createdAt); assert.equal(inspect(reference).complete, true);
    assert.deepEqual(initialize(d), reference); unchanged(before);
  });
});

test('unknown temporary writes are retained and cannot be silently retried or credited', async t => {
  for (const mode of ['rename-before', 'fsync-before']) await t.test(mode, sub => {
    const f = fixture(sub, { initialize: false }), d = f.settlementDefinition, before = originals(f), rename = fs.renameSync, sync = fs.fsyncSync;
    let injected = false;
    if (mode === 'rename-before') fs.renameSync = (from, to) => {
      if (to === d.canonicalPath && !injected) { injected = true; throw Error('owned-unknown-write'); } return rename(from, to);
    };
    else fs.fsyncSync = fd => { if (!injected) { injected = true; throw Error('owned-unknown-write'); } return sync(fd); };
    syncBuiltinESMExports();
    try { assert.throws(() => initialize(d), /owned-unknown-write/); }
    finally { fs.renameSync = rename; fs.fsyncSync = sync; syncBuiltinESMExports(); }
    assert.equal(injected, true); assert.equal(fs.existsSync(d.canonicalPath), false); assert.equal(fs.existsSync(d.canonicalPath + '.tmp'), true);
    assert.equal(fs.existsSync(d.canonicalPath + '.lock'), false); const temporary = bytesHash(d.canonicalPath + '.tmp');
    assert.throws(() => initialize(d), /unknown-temporary-write/); assert.equal(bytesHash(d.canonicalPath + '.tmp'), temporary); unchanged(before);
  });
});

test('a stopped prepared transition recovers only the identical evidence, never a new proof or successor', t => {
  const f = fixture(t, { initialize: false }), d = f.settlementDefinition, open = fs.openSync; let writes = 0;
  fs.openSync = (file, flags, ...args) => {
    if (file === d.canonicalPath + '.tmp' && ++writes === 2) throw Error('owned-before-complete'); return open(file, flags, ...args);
  }; syncBuiltinESMExports();
  try { assert.throws(() => initialize(d), /owned-before-complete/); }
  finally { fs.openSync = open; syncBuiltinESMExports(); }
  assert.equal(read(d.canonicalPath).phase, 'prepared');
  const ciFile = d.evidence.cleanupCI.path, original = fs.readFileSync(ciFile), changed = JSON.parse(original); changed.checkedAt = 123;
  fs.writeFileSync(ciFile, JSON.stringify(changed));
  assert.throws(() => initialize(d), /evidence-changed/);
  const other = create({ directory: f.directory }); assert.throws(() => initialize(other), /receipt-conflict/);
  fs.writeFileSync(ciFile, original); write(d.successorClaimPath, { unapproved: true });
  assert.throws(() => initialize(d), /prepared-already-used/);
});
