import test from 'node:test';
import assert from 'node:assert/strict';
import { projectFeedReadOptimization } from './feed_read_projection.mjs';
const fixture = () => {
  const metric = optimize => ({ optimize, readUnits: optimize ? 2 : 10, committedWrites: 0, returnedBodies: 50,
    requestBodyBytes: 20, responseBodyBytes: 100, requestHttpBytes: 70, responseHttpBytes: 150 });
  const pairs = fields => [false, true].map(optimize => ({ ...fields, ...metric(optimize) }));
  return { version: 1, kind: 'local-feed-read-optimization-not-cloud-capacity',
    readCases: [50, 200, 2000].flatMap(sources => ['cold', 'warm', ...(sources > 50 ? ['next'] : [])].flatMap(label => pairs({ sources, label }))),
    httpCases: ['cold', 'warm', 'next', 'oneBody'].flatMap(label => pairs({ label, encoding: 'gzip' })),
    movementCases: ['recenter', 'movementRefill', 'retainedPage1', 'retainedPage2'].flatMap(label => pairs({ label, encoding: 'gzip' })) };
};
test('movement projection includes every measured follow-up once and zero-session work is zero', () => {
  const result = projectFeedReadOptimization(fixture());
  assert.equal(result.movement[0].callableRequests, 20000);
  assert.equal(result.movement[0].projected.readUnits, 200000);
  assert.equal(result.movement[1].projected.readUnits, 40000);
  assert.equal(result.movement[0].projected.responseHttpBytes, 3000000);
  assert.equal(result.reads.length, 8);
  for (const row of projectFeedReadOptimization(fixture(), { activeSessions: 0 }).movement) assert.equal(row.projected.readUnits, 0);
});
test('missing, duplicate or invalid operation samples never silently project zero cost', () => {
  for (const change of [r => r.movementCases.pop(), r => r.movementCases.push(r.movementCases[0]),
    r => r.movementCases[0].requestHttpBytes = NaN, r => r.readCases[0].readUnits = -1]) {
    const value = fixture(); change(value); assert.throws(() => projectFeedReadOptimization(value), /sample-required/);
  }
  for (const options of [{ activeSessions: -1 }, { activeSessions: 1.2 }, { movementEventsPerSession: -1 }, { encoding: 'unknown' }]) {
    assert.throws(() => projectFeedReadOptimization(fixture(), options), /invalid-read-projection/);
  }
});
