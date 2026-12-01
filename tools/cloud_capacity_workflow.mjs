// API cohort state, separated from Auth secrets and from aggregate evidence.
import { existsSync } from 'node:fs';
import { capacitySchedule, capacityViewerId, requireCapacity as check } from './cloud_capacity_core.mjs';
import { runnerDigest as hash, writeCapacityCheckpoint, readCapacityCheckpoint } from './cloud_capacity_runner.mjs';
import { unpackFeedReply } from '../functions/feed_wire.js';

export const capacityFixturePoint = Object.freeze({ latitude: 50.6603327, longitude: 14.0381357 });
const context = { point: capacityFixturePoint, radiusKm: 50, order: 'nearest', category: null, readPolicy: 'confirmed-v1' };
const syntheticContent = { comment: { text: 'Synthetic capacity comment.' }, report: { reason: 'Synthetic capacity report.' },
  publication: { title: 'Synthetic measured publication', text: 'Synthetic capacity fixture.' } };
const fields = ['id', 'bodyVersion', 'selectionVersion', 'frozenContentHash', 'read', 'distanceKm', 'state'];
function safeReply(reply) {
  const value = unpackFeedReply(reply);
  if (!value.bodyPage) {
    check(!value.items?.some(row => row?.data || row?.text || row?.title), 'capacity-workflow-unexpected-legacy-content');
    return value;
  }
  // Never persist body text or Auth/App Check tokens in the workflow journal.
  return { ...value, bodyPage: { ...value.bodyPage, bodies: value.bodyPage.bodies.map(body => ({ id: body.id, bodyVersion: body.bodyVersion })),
    rows: value.bodyPage.rows.map(row => ({ ...Object.fromEntries(fields.filter(key => key !== 'state').map(key => [key, row[key]])),
      state: { expiresAt: row.state.expiresAt } })) } };
}
export function createCapacityWorkflow(manifest, file, { identity, fixtures, invoke,
  bank, clock = () => Date.now(), wait = ms => new Promise(ok => setTimeout(ok, ms)) } = {}) {
  check(Array.isArray(fixtures) && fixtures.length === 200 && new Set(fixtures.map(row => row.id)).size === 200 &&
    fixtures.every(row => /^[a-f0-9]{64}$/.test(row.id)), 'capacity-workflow-fixture-required');
  const events = new Map(capacitySchedule(manifest).map(row => [row.id, row]));
  // Persist one viewer at a time: rewriting every client's signed page proofs
  // after each response would make the generator itself a quadratic bottleneck.
  const state = existsSync(file) ? readCapacityCheckpoint(file) : { v: 2, digest: manifest.digest, sessions: manifest.sessions };
  check(state.v === 2 && state.digest === manifest.digest && state.sessions === manifest.sessions, 'capacity-workflow-journal-mismatch');
  if (!existsSync(file)) writeCapacityCheckpoint(file, state);
  const viewers = new Map(), viewerFile = n => file + '.viewer-' + n + '.json';
  const save = v => writeCapacityCheckpoint(viewerFile(v.index), v);
  function viewer(n) {
    check(Number.isInteger(n) && n >= 0 && n < manifest.sessions, 'capacity-workflow-viewer-required');
    if (viewers.has(n)) return viewers.get(n);
    const v = existsSync(viewerFile(n)) ? readCapacityCheckpoint(viewerFile(n)) : { v: 2, index: n, digest: manifest.digest,
      payloads: {}, finished: {}, pending: {}, followupResults: {}, inProgress: {}, followups: 0,
      cache: {}, allRows: {}, pages: [], next: null, lastPage: null, refreshPages: [], movement: 0,
      moved: null, readRevision: 0, lastMutationAt: 0 };
    check(v.v === 2 && v.index === n && v.digest === manifest.digest, 'capacity-workflow-viewer-journal-mismatch');
    viewers.set(n, v); return v;
  }
  async function key(event) {
    const token = await identity.get(capacityViewerId(manifest, event.viewer));
    check(Number.isSafeInteger(token.serverIssuedSeconds), 'capacity-server-clock-required');
    return `op1_${token.serverIssuedSeconds}_${hash({ digest: manifest.digest, id: event.id }).slice(0, 32)}`;
  }
  async function payload(event) {
    const expected = events.get(event.id);
    check(expected?.endpoint === event.endpoint && expected.viewer === event.viewer && expected.phase === event.phase, 'capacity-workflow-event-required');
    const v = viewer(event.viewer), uid = capacityViewerId(manifest, event.viewer);
    if (['reaction', 'save', 'comment', 'publication', 'report'].includes(event.phase)) {
      const delay = v.lastMutationAt + 1100 - clock(); if (delay > 0) await wait(delay);
    }
    if (v.payloads[event.id]) return { ...structuredClone(v.payloads[event.id]), ...syntheticContent[event.phase] };
    let data;
    if (event.endpoint === 'getReadStatePage') data = { knownRevision: v.readRevision };
    else if (event.phase === 'promo-context') data = { format: 'delta-v1', wireFormat: 'feed-packed-v1', mode: 'presentation', routes: [], point: context.point, cold: true };
    else if (event.phase === 'start' || event.phase === 'refresh') data = { format: 'delta-v1', wireFormat: 'feed-packed-v1', context, cold: !Object.keys(v.cache).length };
    else if (event.phase === 'next') { check(v.next, 'capacity-workflow-next-page-missing'); data = { format: 'delta-v1', wireFormat: 'feed-packed-v1', cursor: v.next, cold: false }; }
    else if (event.phase === 'body-completion') {
      check(v.lastPage?.token, 'capacity-workflow-body-proof-missing');
      data = { format: 'delta-v1', wireFormat: 'feed-packed-v1', mode: 'complete', token: v.lastPage.token,
        missing: v.lastPage.rows.filter(row => v.cache[row.id] !== row.bodyVersion).map(row => row.id) };
    } else if (event.phase === 'refresh-upload') {
      const items = Object.values(v.allRows).slice(0, 32).map(row => ({ shoutId: row.id, contentHash: row.frozenContentHash, expiresAt: row.state.expiresAt }));
      check(items.length === 32, 'capacity-workflow-read-sample-missing'); data = { items };
    } else if (event.phase === 'movement') {
      if (v.movement === 0) { check(v.refreshPages[0]?.movementToken, 'capacity-workflow-movement-proof-missing');
        data = { format: 'delta-v1', wireFormat: 'feed-packed-v1', mode: 'recenter', token: v.refreshPages[0].movementToken,
          point: { latitude: context.point.latitude + .004, longitude: context.point.longitude }, cold: false };
      } else if (v.movement === 1) data = { format: 'delta-v1', wireFormat: 'feed-packed-v1', mode: 'complete', token: v.moved.token,
        missing: v.moved.rows.filter(row => v.cache[row.id] !== row.bodyVersion).map(row => row.id) };
      else { const page = v.refreshPages[v.movement - 2]; check(page?.token, 'capacity-workflow-retained-page-missing');
        data = { format: 'delta-v1', mode: 'movement-state', token: page.token, movementToken: v.moved.movementToken, ids: page.rows.map(row => row.id) }; }
    } else {
      const shoutId = fixtures[(event.viewer + 1) % 100].id, idempotencyKey = await key(event);
      if (event.phase === 'reaction') data = { shoutId, button: 'like', idempotencyKey };
      else if (event.phase === 'save') data = { shoutId, idempotencyKey };
      else if (event.phase === 'comment') data = { shoutId, ...syntheticContent.comment, idempotencyKey };
      else if (event.phase === 'report') data = { shoutId, targetType: 'shout', ...syntheticContent.report, idempotencyKey };
      else if (event.phase === 'publication') data = { ...syntheticContent.publication, categories: ['Dotaz'],
        durationMinutes: 1440, location: { latitude: context.point.latitude + 5, longitude: context.point.longitude }, idempotencyKey };
      else throw Error('capacity-workflow-unknown-phase');
    }
    data.expectedUserId = uid;
    v.payloads[event.id] = Object.fromEntries(Object.entries(data).filter(([name]) => !['text', 'title', 'reason'].includes(name)));
    save(v); return data;
  }
  function absorb(v, page) {
    check(page && Array.isArray(page.rows) && page.rows.length <= 50 && Array.isArray(page.bodies), 'capacity-workflow-invalid-body-page');
    for (const body of page.bodies) v.cache[body.id] = body.bodyVersion;
    for (const row of page.rows) v.allRows[row.id] = row;
    v.lastPage = page;
  }
  async function followup(action, signal) {
    const root = events.get(action.id.split('/')[0]); check(root, 'capacity-workflow-unknown-followup');
    const v = viewer(root.viewer);
    const cached = v.followupResults[action.id];
    if (!cached) return invoke(action, signal);
    const fingerprint = hash({ viewer: action.viewer, endpoint: action.endpoint, data: action.data });
    check(cached.fingerprint === fingerprint, 'capacity-workflow-followup-conflict');
    if (bank) {
      const op = bank.state.operations[action.id];
      check(op?.fingerprint === fingerprint, 'capacity-workflow-followup-reservation-missing');
      bank.settle(action.id, 'done', hash(cached.reply));
    }
    return { result: structuredClone(cached.reply), replayed: true };
  }
  async function onResult(action, raw, signal) {
    const event = events.get(action.id);
    if (!event) {
      const root = events.get(action.id.split('/')[0]); check(root, 'capacity-workflow-unknown-followup');
      const v = viewer(root.viewer);
      const reply = safeReply(raw);
      if (reply.bodyPage) check(reply.bodyPage.project === manifest.projectId && reply.bodyPage.uid === action.viewer, 'capacity-workflow-body-scope-mismatch');
      v.followupResults[action.id] = { fingerprint: hash({ viewer: action.viewer, endpoint: action.endpoint, data: action.data }), reply };
      save(v); return reply;
    }
    const v = viewer(event.viewer); let reply = safeReply(raw);
    if (reply.bodyPage) check(reply.bodyPage.project === manifest.projectId && reply.bodyPage.uid === action.viewer, 'capacity-workflow-body-scope-mismatch');
    if (v.finished[event.id]) return structuredClone(v.finished[event.id]);
    reply = v.inProgress[event.id] ?? reply;
    v.inProgress[event.id] = reply; save(v);
    for (let step = 0; reply.state === 'preparing' && step < 32; step++) {
      const pending = v.pending[event.id] ??= { cursor: reply.next, step: 0 }; save(v);
      check(pending.cursor && pending.step < 32, 'capacity-workflow-continuation-limit');
      const data = { expectedUserId: action.viewer, format: 'delta-v1', wireFormat: 'feed-packed-v1', cursor: pending.cursor, cold: action.data.cold ?? false };
      const result = await followup({ ...action, id: action.id + '/continuation/' + pending.step, data }, signal);
      check(result.result, 'capacity-workflow-continuation-state-missing'); reply = safeReply(result.result);
      pending.cursor = reply.next; pending.step++; v.followups++; v.inProgress[event.id] = reply; save(v);
    }
    check(!['preparing', 'reset'].includes(reply.state), 'capacity-workflow-feed-not-ready');
    if (event.endpoint === 'getReadStatePage') {
      check(reply.version === 1 && reply.next === null && Number.isSafeInteger(reply.revision) && Array.isArray(reply.items), 'capacity-workflow-read-page-budget'); v.readRevision = reply.revision;
    }
    if (event.endpoint === 'syncReadBatch') check(reply.items?.length === 32 && reply.items.every(row => row.status === 'accepted'), 'capacity-workflow-read-upload-not-confirmed');
    if (event.endpoint === 'getFeedPage') check(reply.bodyPage || reply.version === 1 && reply.state === 'movement-state' &&
      reply.baseline === v.movedBaseline && Array.isArray(reply.rows) && reply.rows.length <= action.data.ids.length &&
      reply.rows.every(row => action.data.ids.includes(row.id) && Number.isFinite(row.distanceKm) && row.distanceKm >= 0), 'capacity-workflow-feed-reply-invalid');
    if (reply.bodyPage) {
      check(reply.bodyPage.project === manifest.projectId && reply.bodyPage.uid === action.viewer, 'capacity-workflow-body-scope-mismatch');
      absorb(v, reply.bodyPage);
      if (['start', 'next'].includes(event.phase)) { v.pages.push(reply.bodyPage); v.next = reply.next; }
      if (event.phase === 'refresh') {
        check(reply.next, 'capacity-workflow-second-refresh-page-missing');
        v.refreshPages = [reply.bodyPage];
        // Explicit extra scroll after refresh supplies two real proofs for the
        // existing four-RPC movement matrix. It is measured/reserved separately.
        const second = await followup({ ...action, id: action.id + '/post-refresh-page', data: {
          expectedUserId: action.viewer, format: 'delta-v1', wireFormat: 'feed-packed-v1', cursor: reply.next, cold: false } }, signal);
        const next = safeReply(second.result); check(next.state === 'ready' && next.bodyPage?.project === manifest.projectId && next.bodyPage?.uid === action.viewer, 'capacity-workflow-refresh-followup-not-ready');
        v.refreshPages.push(next.bodyPage); absorb(v, next.bodyPage); v.followups++;
      }
      if (event.phase === 'movement' && v.movement === 0) { v.moved = reply.bodyPage; v.movedBaseline = reply.baseline; }
    }
    if (event.phase === 'movement') v.movement++;
    if (['reaction', 'save', 'comment', 'publication', 'report'].includes(event.phase)) v.lastMutationAt = clock();
    v.finished[event.id] = reply; delete v.pending[event.id]; delete v.inProgress[event.id]; save(v); return structuredClone(reply);
  }
  return { payload, onResult, summary: () => {
    for (let i = 0; i < manifest.sessions; i++) if (existsSync(viewerFile(i))) viewer(i);
    const records = [...viewers.values()];
    return { digest: state.digest, viewers: records.length, completed: records.reduce((n, v) => n + Object.keys(v.finished).length, 0),
      additionalFollowups: records.reduce((n, v) => n + v.followups, 0), retainedAuthTokens: 0, retainedBodyTexts: 0 };
  } };
}
