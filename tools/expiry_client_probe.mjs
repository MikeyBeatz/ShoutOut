// Generate an operator-only console check. Use the existing FlutterFire session
// and its default Firestore instance. Never initialize another app or sign in.
export const expiryPilotId = '8c0d12e';

export function buildExpiryProbe({readerId, authorId, shoutA, shoutB, commentId, replyId, expiresAtMs, phase, pcOffsetMs = 0}) {
  const ids = [shoutA, shoutB, commentId, replyId];
  if (!['open', 'fresh'].includes(phase) ||
      !Number.isSafeInteger(expiresAtMs) || expiresAtMs <= 0 || !Number.isSafeInteger(pcOffsetMs) ||
      !Number.isSafeInteger(expiresAtMs + pcOffsetMs) ||
      ![readerId, authorId].every(s => typeof s === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(s)) ||
      readerId === authorId || new Set(ids).size !== 4 ||
      !ids.every(s => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s))) {
    throw new Error('Invalid DEV expiry probe plan');
  }
  const plan = {pilot: expiryPilotId, readerId, authorId, shoutA, shoutB, commentId, replyId, expiresAtMs, phase, pcOffsetMs};
  return `(${expiryCheck.toString()})(${JSON.stringify(plan)});\n`;
}

async function expiryCheck({pilot, readerId, authorId, shoutA, shoutB, commentId, replyId, expiresAtMs, phase, pcOffsetMs}) {
  // Only scheduling is translated into local PC time. Compare stored
  // Firestore values against the original, unadjusted server deadline.
  const localDeadline = expiresAtMs + pcOffsetMs;
  const report = {phase, pilot, expiresAtMs};
  const log = label => console.log('EXPIRY_PROBE_' + label + ' ' + JSON.stringify(report));
  const cleanup = [];
  let interrupted, failure;
  const stopped = new Promise(resolve => { interrupted = resolve; });
  const stop = reason => { failure ??= reason; interrupted(); };
  const check = (condition, reason) => {
    if (!condition) stop(reason);
    if (failure) throw new Error();
  };
  try {
    const project = 'shoutout-dev-46c81';
    check(location.origin === 'https://shoutout-dev-46c81.web.app', 'origin');
    const core = globalThis.firebase_core, authSdk = globalThis.firebase_auth, sdk = globalThis.firebase_firestore;
    check(core?.getApps && authSdk?.getAuth && authSdk?.onAuthStateChanged && sdk?.getFirestore, 'sdk');
    const apps = core.getApps();
    check(apps.length === 1 && apps[0].name === '[DEFAULT]' && apps[0].options.projectId === project &&
      apps[0].options.appId === '1:696035472864:web:744f27eac9135ba91ae785', 'project');
    const auth = authSdk.getAuth(apps[0]);
    const started = Date.now(), monotonic = performance.now();
    const active = () => {
      check(auth.currentUser?.uid === readerId, 'account');
      check(document.visibilityState === 'visible' && navigator.onLine, 'interrupted');
      check(Math.abs((Date.now() - started) - (performance.now() - monotonic)) < 500, 'clock');
    };
    active();
    if (phase === 'open') {
      check(started < localDeadline && localDeadline - started <= 900000, 'open-window');
    } else {
      check(performance.getEntriesByType('navigation')[0]?.type === 'reload' &&
        performance.timeOrigin > localDeadline && performance.timeOrigin <= started && started >= localDeadline + 2000, 'reload');
    }
    cleanup.push(authSdk.onAuthStateChanged(auth, user => {
      if (user?.uid !== readerId) stop('account');
    }, () => stop('account')));
    for (const [target, event] of [[window, 'offline'], [window, 'pagehide'], [document, 'visibilitychange']]) {
      const halt = () => {
        if (!failure) report.event = event;
        stop('interrupted');
      };
      target.addEventListener(event, halt);
      cleanup.push(() => target.removeEventListener(event, halt));
    }
    async function bounded(operation, timeout = 15000) {
      active();
      const timer = setTimeout(() => stop('timeout'), timeout);
      try {
        const value = await Promise.race([operation(), stopped]);
        active();
        return value;
      } finally { clearTimeout(timer); }
    }

    const db = sdk.getFirestore(apps[0]);
    const root = sdk.doc(db, 'shouts', shoutA);
    const comment = sdk.doc(root, 'comments', commentId);
    const reply = sdk.doc(root, 'privateReplies', replyId);
    // Restrict even the list test to this single fixture, regardless of other activity.
    const page = sdk.query(sdk.collection(root, 'comments'), sdk.where(sdk.documentId(), '==', commentId), sdk.limit(1));
    function inspect(snapshot, ref) {
      check(snapshot.ref.path === ref.path && snapshot.exists(), 'fixture');
      const author = snapshot.get('authorId');
      if (ref === comment) {
        check(author === readerId, 'comment');
      } else if (ref === reply) {
        const recipient = snapshot.get('recipientId');
        check(author === readerId && recipient === authorId, 'participant');
      } else {
        check(author === authorId && snapshot.get('expiresAt')?.toMillis() === expiresAtMs &&
          snapshot.get('publicUntil')?.toMillis() === expiresAtMs, 'deadline');
      }
      check(snapshot.get('contentPurged') !== true && snapshot.metadata.hasPendingWrites === false, 'unconfirmed');
      return snapshot.metadata.fromCache === false ? 'server' : 'cache';
    }
    async function read(ref, kind = 'direct') {
      return bounded(async () => {
        try {
          if (kind === 'page') {
            const result = await sdk.getDocsFromServer(page);
            check(result.size === 1 && result.metadata.hasPendingWrites === false, 'page');
            return result.metadata.fromCache === false ? inspect(result.docs[0], ref) : 'cache';
          }
          const snap = await (kind === 'cache' ? sdk.getDocFromCache(ref)
            : kind === 'transaction' ? sdk.runTransaction(db, tx => tx.get(ref), {maxAttempts: 1})
              : sdk.getDocFromServer(ref));
          return inspect(snap, ref);
        } catch (error) {
          if (kind === 'cache' && error?.code === 'unavailable') return 'miss';
          if (kind !== 'cache' && error?.code === 'permission-denied') return 'denied';
          throw error;
        }
      });
    }

    if (phase === 'open') {
      // The participant's ordinary, permitted watch spans expiry. A reused
      // snapshot on this target is not evidence for any of the public reads.
      await bounded(() => new Promise(resolve => {
        let confirmed = false;
        cleanup.push(sdk.onSnapshot(reply, {includeMetadataChanges: true}, snap => {
          try {
            if (snap.metadata.fromCache && !confirmed) return;
            check(inspect(snap, reply) === 'server', 'watch-lost');
            confirmed = true;
            resolve();
          } catch { stop('watch'); }
        }, () => stop('watch-lost')));
      }));
      for (const [ref, kind, key] of [[root, 'direct', 'a'], [comment, 'direct', 'comment'],
        [comment, 'page', 'page'], [root, 'transaction', 'txA']]) {
        check(Date.now() < localDeadline, 'open-window');
        const status = await read(ref, kind);
        if (status !== 'server') {
          report.baseline = {key, status};
          check(false, 'baseline');
        }
      }
      const remaining = localDeadline - Date.now();
      // Allow for uncertainty of the operator clock and drift during the page lifetime.
      check(remaining > 1500, 'open-window');
      report.secondsRemaining = Math.ceil(remaining / 1000);
      log('READY');
      let wake;
      try {
        await bounded(() => new Promise(resolve => { wake = setTimeout(resolve, remaining + 2000); }), remaining + 12000);
      } finally { clearTimeout(wake); }
    }

    // No access to B (including local cache) until after the shared deadline.
    const unseen = sdk.doc(db, 'shouts', shoutB);
    report.msAfter = Date.now() - localDeadline;
    check(report.msAfter > 1500, 'clock');
    if (phase === 'open') check(report.msAfter <= 12000, 'late');
    report.cacheB = await read(unseen, 'cache');
    report.cacheComment = await read(comment, 'cache');
    report.b = await read(unseen);
    report.a = await read(root);
    report.comment = await read(comment);
    report.page = await read(comment, 'page');
    report.txA = await read(root, 'transaction');
    report.txComment = await read(comment, 'transaction');
    // End the public interval before the separate, permitted participant read.
    report.publicFinishedAfterMs = Date.now() - localDeadline;
    check(report.publicFinishedAfterMs >= report.msAfter, 'clock');
    report.txParticipant = await read(reply, 'transaction');
    active();
    const publicReads = [report.b, report.a, report.comment, report.page, report.txA, report.txComment];
    report.outcome = publicReads.includes('server') ? 'public-readable'
      : publicReads.every(value => value === 'denied') && report.txParticipant === 'server' &&
        (phase === 'fresh' || report.cacheB === 'miss') ? 'public-denied' : 'inconclusive';
    log('RESULT');
  } catch {
    report.reason = failure || 'technical';
    log('FAILED');
  } finally {
    for (const unsubscribe of cleanup) unsubscribe();
  }
}
