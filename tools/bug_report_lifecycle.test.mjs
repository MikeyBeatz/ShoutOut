import assert from 'node:assert/strict';
import { test } from 'node:test';
import { measureBugReportLifecycle } from './bug_report_lifecycle.mjs';

const start = { atMs: 900, report: 'doc-1', attachment: 'file-1', orphan: 'file-2', access: 'visible' };
const hidden = { ...start, access: 'hidden', atMs: 1002, orphan: null };
const detached = { atMs: 1100, report: start.report, attachment: null, orphan: null };
const removed = { ...detached, atMs: 1300, report: null };
const idle = { ...removed, atMs: 1400, sweep: {
  status: 'checked', failed: 0, deleted: 0, filesDeleted: 0, needsReview: false, needsContinuation: false,
} };
const measure = (...observations) => measureBugReportLifecycle({
  expiresAtMs: 1000, orphanCreatedAtMs: 800, observations,
});

test('independent evidence for early orphan removal, lost access, file, document and later empty sweep', () => {
  const steps = [start, { ...start, atMs: 925, orphan: null }, hidden, detached, removed];
  for (let n = 1; n <= steps.length; ++n) assert.equal(measure(...steps.slice(0, n)).status, 'pending');
  const verified = measure(...steps, idle);
  assert.deepEqual(verified, {
    status: 'verified', accessLossObservedAfterMs: 2,
    reportAfterExpiry: { afterMs: 100, byMs: 300 },
    attachmentAfterExpiry: { afterMs: 2, byMs: 100 },
    orphanAfterUpload: { afterMs: 100, byMs: 125 },
  });
  assert.deepEqual(measure(...steps, idle, { ...idle, atMs: 1500 }), verified);
});

test('never certify early removal, missing access evidence, clock drift or replacement objects', () => {
  for (const [change, reason] of [
    [{ atMs: 890 }, /clock/], [{ atMs: 999 }, /access/], [{ access: 'visible' }, /access/],
    [{ report: null }, /late-proof/], [{ attachment: null }, /late-proof/],
    [{ report: 'doc-2' }, /changed/], [{ attachment: 'file-3' }, /changed/],
    [{ orphan: undefined }, /changed/],
  ]) assert.throws(() => measure(start, { ...hidden, ...change }), reason);
  assert.throws(() => measure(start, removed), /early-deletion/);
  assert.throws(() => measure(start, hidden, { ...removed, attachment: 'file-1' }), /detached/);
  assert.throws(() => measure(start, hidden, removed, { ...idle, orphan: 'file-2' }), /changed/);
});

test('an unfinished or inconsistent cleanup pass cannot conclude the run', () => {
  const finish = change => measure(start, hidden, removed, { ...idle, sweep: { ...idle.sweep, ...change } });
  assert.equal(finish({ needsContinuation: true }).status, 'pending');
  for (const change of [{ status: 'paused' }, { needsReview: true }, { failed: 1 }]) {
    assert.throws(() => finish(change), /maintenance/);
  }
  for (const change of [{ deleted: 1 }, { filesDeleted: 1 }]) {
    assert.throws(() => finish(change), /count/);
  }
});
