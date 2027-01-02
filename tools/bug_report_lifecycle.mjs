// Offline observations only. A missing object is evidence only after a
// successful existence check. Never translate a failed read into null.
const artefacts = ['report', 'attachment', 'orphan'];

function requireObservation(ok, reason) {
  if (!ok) throw Error('bug-report-observation-' + reason);
}

// Each version is an opaque string, or null once the object is absent.
// Access is checked separately, through the callable, before any deletion.
// The physical deletion lies between the last present and first absent
// observations, not necessarily at the time the observer noticed it.
export function measureBugReportLifecycle({ expiresAtMs, orphanCreatedAtMs, observations }) {
  requireObservation(Number.isSafeInteger(expiresAtMs) && Number.isSafeInteger(orphanCreatedAtMs) &&
    orphanCreatedAtMs > 0 && expiresAtMs > orphanCreatedAtMs, 'times');
  requireObservation(Array.isArray(observations) && observations.length > 0, 'empty');
  const first = observations[0];
  requireObservation(first?.access === 'visible' && first.atMs >= orphanCreatedAtMs &&
    first.atMs < expiresAtMs && artefacts.every(key => typeof first[key] === 'string' && first[key]), 'initial');
  const lastPresent = {}, delays = {};
  let previous, hiddenAtMs, complete = false;
  for (const sample of observations) {
    requireObservation(Number.isSafeInteger(sample?.atMs) && (!previous || sample.atMs > previous.atMs), 'clock');
    const expired = sample.atMs >= expiresAtMs;
    if (sample.access !== undefined) {
      requireObservation(sample.access === (expired ? 'hidden' : 'visible'), 'access');
      if (expired && hiddenAtMs === undefined) {
        requireObservation(sample.report && sample.attachment, 'late-proof');
        hiddenAtMs = sample.atMs;
      }
    }
    const alreadyGone = artefacts.every(key => delays[key]);
    for (const key of artefacts) {
      if (sample[key] !== null) {
        requireObservation(sample[key] === first[key] && !delays[key], 'changed');
        lastPresent[key] = sample.atMs;
      } else if (!delays[key]) {
        const orphan = key === 'orphan';
        requireObservation(orphan || hiddenAtMs !== undefined, 'early-deletion');
        const from = orphan ? orphanCreatedAtMs : expiresAtMs;
        delays[key] = { afterMs: lastPresent[key] - from, byMs: sample.atMs - from };
      }
    }
    requireObservation(sample.report !== null || sample.attachment === null, 'detached');
    if (sample.sweep) {
      const { status, deleted, filesDeleted, failed, needsReview, needsContinuation } = sample.sweep;
      requireObservation(previous && ['checked', 'deferred-budget'].includes(status) &&
        failed === 0 && needsReview === false, 'maintenance');
      const removed = key => Number(previous[key] !== null && sample[key] === null);
      requireObservation(deleted === removed('report') &&
        filesDeleted === removed('attachment') + removed('orphan'), 'count');
      complete = alreadyGone && status === 'checked' && needsContinuation === false;
    }
    previous = sample;
  }
  return {
    status: complete ? 'verified' : 'pending',
    accessLossObservedAfterMs: hiddenAtMs === undefined ? null : hiddenAtMs - expiresAtMs,
    // The orphan never had a public access window. Its baseline is upload.
    reportAfterExpiry: delays.report ?? null,
    attachmentAfterExpiry: delays.attachment ?? null,
    orphanAfterUpload: delays.orphan ?? null,
  };
}
