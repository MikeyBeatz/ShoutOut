// Offline comparison of the measured fixture, not production sizing or cost.
import { readFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';

export function projectFeedReadOptimization(report, { activeSessions = 5000, movementEventsPerSession = 1, encoding = 'gzip' } = {}) {
  if (report?.version !== 1 || report.kind !== 'local-feed-read-optimization-not-cloud-capacity' ||
      !['readCases', 'httpCases', 'movementCases'].every(key => Array.isArray(report[key])) ||
      !Number.isSafeInteger(activeSessions) || activeSessions < 0 || !Number.isSafeInteger(movementEventsPerSession) || movementEventsPerSession < 0 ||
      !['identity', 'gzip', 'br'].includes(encoding)) throw Error('invalid-read-projection-input');
  const metrics = ['readUnits', 'committedWrites', 'requestBodyBytes', 'responseBodyBytes', 'requestHttpBytes', 'responseHttpBytes'];
  const select = (cases, fields, keys) => {
    const found = cases.filter(row => Object.entries(fields).every(([key, value]) => row[key] === value));
    if (found.length !== 1 || !keys.every(key => Number.isSafeInteger(found[0][key]) && found[0][key] >= 0)) throw Error('read-projection-sample-required');
    return Object.fromEntries(keys.map(key => [key, found[0][key]]));
  };
  const comparison = (cases, fields, keys) => {
    const before = select(cases, { ...fields, optimize: false }, keys), after = select(cases, { ...fields, optimize: true }, keys);
    return { ...fields, before, after, saved: Object.fromEntries(keys.map(key => [key, before[key] - after[key]])) };
  };
  const movement = [false, true].map(optimize => {
    const stages = ['recenter', 'movementRefill', 'retainedPage1', 'retainedPage2']
      .map(label => ({ label, ...select(report.movementCases, { optimize, encoding, label }, metrics) }));
    const perEvent = Object.fromEntries(metrics.map(key => [key, stages.reduce((sum, stage) => sum + stage[key], 0)]));
    const events = activeSessions * movementEventsPerSession;
    if (!Number.isSafeInteger(events) || Object.values(perEvent).some(value => !Number.isSafeInteger(value * events))) throw Error('unsafe-read-projection');
    return { optimize, encoding, stages, perEvent, events, callableRequests: events * stages.length,
      projected: Object.fromEntries(metrics.map(key => [key, perEvent[key] * events])) };
  });
  return { kind: 'offline-read-optimization-comparison-not-cloud-capacity', sourceCommit: report.sourceCommit,
    assumptions: { activeSessions, movementEventsPerSession, encoding, fixture: report.fixtures },
    reads: [50, 200, 2000].flatMap(sources => ['cold', 'warm', ...(sources > 50 ? ['next'] : [])]
      .map(label => comparison(report.readCases, { sources, label }, ['readUnits', 'committedWrites', 'returnedBodies']))),
    http: ['cold', 'warm', 'next', 'oneBody'].map(label => comparison(report.httpCases, { label, encoding }, metrics)), movement,
    limits: ['Movement is the measured200-source fixture:100 already loaded cards,50 new body fetches and two retained-page checks.',
      'The same event shape is multiplied; different page/author counts, caches, preparation/retries and missing bodies change work.',
      'Initial loading, other application traffic, TLS/platform framing, cloud compression and monetary billing are excluded.',
      'No automatic scaling setting, capacity proof or live flag is changed.'] };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2] ?? fileURLToPath(new URL('../docs/benchmarks/FEED_READ_OPTIMIZATION_2026-11-30.json', import.meta.url));
  console.log(JSON.stringify(projectFeedReadOptimization(JSON.parse(readFileSync(file, 'utf8'))), null, 2));
}
