// DEV-only, one fixed pair. No alternate paths, caller-defined content or expiry.
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { openSync, closeSync, writeFileSync, fsyncSync, readFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createFeedRuntime } from '../functions/feed_runtime.js';
import { lifecycleTimes, lifecycleArchiveKey, validateLifecycleArchive, validateLifecycleThread } from '../functions/content_lifecycle.js';
import { legalPolicy } from '../functions/legal_policy.js';
import { encodeGeohash } from '../functions/geohash.js';
import { checkExpiryRelease, readExpiryActors, openExpiryIdentity } from './expiry_pilot_release.mjs';
import { buildExpiryProbe, expiryPilotId } from './expiry_client_probe.mjs';
import { feedAdminDatabase } from './feed_admin_database.mjs';

const { Timestamp, GeoPoint } = createRequire(new URL('../functions/package.json', import.meta.url))('firebase-admin/firestore');
const dev = 'shoutout-dev-46c81', emulator = 'shoutout-rules-test';
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const incarnation = d => [d.ref.path, d.createTime.seconds, d.createTime.nanoseconds];
const actorsPin = '6c1eb8087e4a82812b4950e6422a443aa92d132c3c97a3676ac494560f376e13';
// Branch incarnation and public coordinates, in the order Ústí, Litoměřice.
const locations = ['eb8d6bb4f7fb7a81a02e7c9b5238be74a7eb97a171d7682e2ca01f7b1f91db0b',
  '181044e9b26076fbdf378bee6eece3d1c6a61c05ff194a6cf668796719342222'];
const labels = ['TestBusiness', 'Bright_Otter_182'];
const windowMs = 15 * 60 * 1000;
const policy = legalPolicy({ archiveDisclosureEnabled: true, version: '2026-11-27' });
const id = slot => digest([dev, 'expiry-' + expiryPilotId + '-v2', slot]);
const ids = Object.freeze({ shoutA: id('A'), shoutB: id('B'), commentId: id('comment'), replyId: id('private') });
const a = 'shouts/' + ids.shoutA, b = 'shouts/' + ids.shoutB;
export const expiryPaths = Object.freeze([a, b, a + '/comments/' + ids.commentId, a + '/privateReplies/' + ids.replyId]);
const threads = [ids.shoutA, ids.shoutB].map(key => 'contentLifecycleThreads/' + key);
const check = (ok, code) => { if (!ok) throw Error('expiry-pilot-' + code); };
const directory = resolve(import.meta.dirname, '..', 'build', 'expiry-pilot-' + expiryPilotId);

function guard(db, local) {
  check(db.databaseId === '(default)' && (local
    ? db.projectId === emulator && process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080'
    : db.projectId === dev && !process.env.FIRESTORE_EMULATOR_HOST && !process.env.FIREBASE_AUTH_EMULATOR_HOST), 'database');
}

async function actors(db, local) {
  guard(db, local);
  const profiles = await Promise.all(labels.map(async nickname => {
    const matches = await db.collection('users').where('nickname', '==', nickname).select('nickname').limit(2).get();
    check(matches.size === 1, 'profile-count');
    return matches.docs[0];
  }));
  check(local || digest(profiles.map(incarnation)) === actorsPin, 'profile-pin');
  return profiles;
}

async function fence(db, tx, profiles, births, local) {
  const [author, reader] = profiles.map(p => p.id);
  const controls = ['feedIndexControl', 'contentLifecycleControl', 'moderationQueueControl', 'geographyControl', 'feedNewsControl'];
  const state = await tx.getAll(...controls.map(c => db.doc(c + '/current')));
  check(state.every(d => d.get('mode') === 'active') &&
    (local || (state[0].get('writeGenerationIds')?.length === 3 && state[0].get('cardWriteGenerationIds')?.length === 1)), 'controls');
  const now = Math.floor(state[0].readTime.toMillis());
  const keys = [], users = [];
  for (const [i, profile] of profiles.entries()) {
    const uid = profile.id;
    const [user, legal, current, deletion, ban, restriction, role, visible] = await tx.getAll(profile.ref,
      db.doc('users/' + uid + '/legal/' + policy.acceptanceDocument), db.doc('archiveIdentityCurrent/' + uid),
      db.doc('accountDeletionRequests/' + uid), db.doc('bans/' + uid), db.doc('contentRestrictions/' + uid),
      db.doc('accountRoles/' + uid), db.doc('publicProfiles/' + uid));
    check(profile.createTime.isEqual(user.createTime) && user.get('nickname') === labels[i] &&
      legal.exists && !deletion.exists && !ban.exists && !restriction.exists && visible.exists && visible.get('accountStatus') !== 'deleted' &&
      (i ? !role.exists : role.get('role') === 'business' && role.get('level') === 2), 'eligibility');
    check(current.get('profileCreateTime')?.isEqual(user.createTime) && current.get('authCreatedAtMillis') === births[i] &&
      /^[a-f0-9]{64}$/.test(current.get('accountKey')), 'observation');
    const key = current.get('accountKey');
    const account = await tx.get(db.doc('archiveIdentityAccounts/' + key));
    check(account.get('userId') === uid && account.get('authCreatedAtMillis') === births[i] &&
      account.get('profileCreateTime')?.isEqual(user.createTime) && !account.get('deletionClosedAt') &&
      !account.get('deletionRequestCreateTime'), 'identity');
    keys.push(key);
    users.push(user);
  }
  const company = db.doc('businessProfiles/' + author);
  check((await tx.get(company)).get('status') === 'active', 'company');
  const active = await tx.get(company.collection('locations').where('active', '==', true).limit(3));
  check(active.size === 2, 'branch-count');
  const branches = [];
  for (const d of active.docs) {
    const point = d.get('location');
    check(point instanceof GeoPoint && d.get('deleted') === false && d.get('geocodingStatus') === 'verified' &&
      typeof d.get('displayName') === 'string' && d.get('displayName').trim(), 'branch');
    const slot = local ? Number(point.latitude < 50.6)
      : locations.indexOf(digest([...incarnation(d), point.latitude, point.longitude]));
    check(slot >= 0 && !branches[slot], 'branch-pin');
    branches[slot] = d;
  }
  return { author, reader, users, branches, now, keys };
}

function fixture({ author, reader, users, branches }, start) {
  const createdAt = Timestamp.fromMillis(start);
  const expiresAt = Timestamp.fromMillis(start + windowMs);
  const avatar = {};
  for (const field of ['avatarId', 'avatarBackgroundStart', 'avatarBackgroundEnd', 'avatarGradientDirection']) {
    check(users[0].get(field) !== undefined, 'avatar');
    avatar[field] = users[0].get(field);
  }
  const roots = branches.map((branch, n) => {
    const letter = n ? 'B' : 'A', location = branch.get('location');
    return { ...avatar, authorId: author, authorNickname: branch.get('displayName'), businessAuthorFormat: 'branch',
      businessLocationId: branch.id, location, geohash: encodeGeohash(location.latitude, location.longitude),
      geography: { schemaVersion: 1, countryCode: 'CZ', subdivisionCode: 'CZ-42' },
      title: 'MVP expirace ' + letter + ' ' + expiryPilotId, text: 'Synthetic DEV expiry pilot ' + letter + '.',
      categories: ['Dotaz'], createdAt, expiresAt, status: 'active', commentsCount: n ? 0 : 1,
      likesCount: 0, dislikesCount: 0, savesCount: 0 };
  });
  const child = { authorId: reader, authorNickname: labels[1], createdAt };
  return [...roots, { ...child, text: 'MVP expiry ' + expiryPilotId + ' public comment', likesCount: 0, dislikesCount: 0 },
    { ...child, text: 'MVP expiry ' + expiryPilotId + ' private reply', recipientId: author, recipientNickname: labels[0],
      participants: [reader, author], targetType: 'shout' }];
}

export function validExpiryStatus(state, archivedState, now, publicUntil) {
  return state === archivedState && (state === 'active' || state === 'expired' && now >= publicUntil);
}

async function verify(db, tx, context, docs, expected) {
  const times = lifecycleTimes(expected[0].expiresAt);
  const keys = expected.map((data, i) => lifecycleArchiveKey(db.projectId, expiryPaths[i], data));
  const records = await tx.getAll(...keys.map(k => db.doc('contentLifecycleArchive/' + k)));
  for (let i = 0; i < 4; i++) {
    const d = docs[i], record = records[i];
    check(d.get('contentArchiveKey') === keys[i] && lifecycleArchiveKey(db.projectId, expiryPaths[i], d.data()) === keys[i] &&
      d.createTime.isEqual(docs[0].createTime) && record.exists && record.createTime.isEqual(d.createTime) &&
      record.get('sourcePath') === d.ref.path && record.get('authorAccountKey') === context.keys[Number(i >= 2)] &&
      record.get('captureMode') === 'atomic-write' && record.get('contentHash') === d.get('contentHash'), 'archive');
    validateLifecycleArchive(db, keys[i], record.data());
    if (i < 2) {
      const thread = docs[4 + i];
      validateLifecycleThread(thread.data(), d.id);
      const state = d.get('status');
      check(validExpiryStatus(state, record.get('state.status'), context.now, times.publicUntil.toMillis()) &&
        d.get('commentsCount') === expected[i].commentsCount &&
        d.get('expiresAt')?.isEqual(times.publicUntil) && d.get('publicUntil')?.isEqual(times.publicUntil) &&
        d.get('historyUntil')?.isEqual(times.historyUntil) && thread.createTime.isEqual(d.createTime) &&
        thread.get('sourceCreatedAt')?.isEqual(expected[i].createdAt) &&
        Object.entries(times).every(([name, time]) => thread.get(name)?.isEqual(time)), 'deadlines');
    }
  }
  return { createdAtMs: expected[0].createdAt.toMillis(), expiresAtMs: times.publicUntil.toMillis(),
    historyUntilMs: times.historyUntil.toMillis(), retainUntilMs: times.retainUntil.toMillis(),
    archives: records.length, roots: docs.slice(0, 2).map(d => ({ status: d.get('status'), updatedMs: d.updateTime.toMillis() })),
    unchanged: docs.every(d => d.createTime.isEqual(d.updateTime)) };
}

async function evaluate(db, profiles, births, local, seed = null) {
  guard(db, local);
  const target = seed ? createFeedRuntime(db, { getUser() { throw Error('unexpected-lookup'); } }, {
    enabled: true, cardStateEnabled: true, compatibleGenerations: true, newsRuntimeEnabled: true, businessPromoEnabled: true,
    contentLifecycleEnabled: true, contentCaptureEnabled: true, inlineParentAdoption: true, contentMaintenanceEnabled: false,
    enforceArchiveDisclosure: true, disclosurePolicy: policy, identityRuntime: seed.identityRuntime,
    moderationQueueEnabled: true, geographyCompatibilityEnabled: true,
  }) : null;
  if (seed) check(seed.identityRuntime?.enabled && Number.isSafeInteger(seed.start), 'seed');
  return (target?.database ?? db).runTransaction(async tx => {
    const context = await fence(db, tx, profiles, births, local);
    const docs = await tx.getAll(...[...expiryPaths, ...threads].map(path => db.doc(path)));
    if (docs.some(d => d.exists)) {
      check(docs.every(d => d.exists), 'partial');
      const start = docs[0].get('createdAt')?.toMillis();
      check(Number.isSafeInteger(start) && (!seed || start === seed.start), 'start');
      const proof = await verify(db, tx, context, docs, fixture(context, start));
      return { state: context.now < proof.expiresAtMs ? 'open' : 'elapsed', serverMs: context.now, ...proof };
    }
    if (!seed) return { state: 'empty', serverMs: context.now };
    check(context.now >= seed.start && context.now < seed.start + windowMs, 'window');
    const inputs = fixture(context, seed.start);
    const changes = inputs.slice(0, 2).map((after, i) => ({ id: docs[i].id, before: null, after }));
    const plan = await target.indexWriter.prepareBatch(tx, changes, { publication: true, additionalWrites: 2 });
    check(plan.sourceChanges === 2, 'index');
    seed.checkSource();
    inputs.forEach((value, i) => tx.create(docs[i].ref, value));
    plan.apply();
    return { state: 'created' };
  });
}

// Tests can inject a clock/identity only through the emulator boundary.
export async function inspectExpiryEmulator({ db, births, identityRuntime }, start) {
  const profiles = await actors(db, true);
  return evaluate(db, profiles, births, true, start === undefined ? null : { start, identityRuntime, checkSource() {} });
}

function persist(file, body) {
  const path = resolve(directory, file);
  let fd;
  try {
    fd = openSync(path, 'wx', 0o600);
    writeFileSync(fd, body);
    fsyncSync(fd);
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    check(file !== 'intent.json' && readFileSync(path, 'utf8') === body, 'previous-intent');
  } finally { if (fd !== undefined) closeSync(fd); }
}

export function parseExpiryOptions(args) {
  const [action, project, ci, ready] = args;
  check(['inspect', 'seed', 'status'].includes(action) && project === dev && /^[1-9]\d{0,19}$/.test(ci) &&
    (action === 'seed' ? args.length === 4 && ready === '--client-ready=' + expiryPilotId : args.length === 3), 'usage');
  return { action, ci };
}

// Firestore readTime falls between request and response. Limit uncertainty,
// not the absolute difference between the two machines' clocks.
export function calibrateExpiryClock([low, high], previous) {
  check(Number.isSafeInteger(low) && Number.isSafeInteger(high) && low <= high, 'clock');
  const offset = previous === undefined ? Math.round((low + high) / 2) : previous;
  check(Number.isSafeInteger(offset) && Math.abs(low - offset) < 1000 && Math.abs(high - offset) < 1000, 'clock');
  return offset;
}

// Compare the client result with a calibrated server snapshot of the *unchanged*
// sources. A later updateTime on an already expired root cannot prove its first change.
function beforeExpiryMaintenance(status, report) {
  const margin = 1500; // <1 s calibration uncertainty + <0.5 s client clock drift
  return status?.pilot === expiryPilotId && report?.pilot === expiryPilotId &&
    status.state === 'elapsed' && status.unchanged === true && status.clockVerified === true &&
    status.archives === 4 && Array.isArray(status.roots) && status.roots.length === 2 &&
    status.roots.every(r => r?.status === 'active') &&
    Number.isSafeInteger(status.serverMs) && Number.isSafeInteger(status.expiresAtMs) &&
    status.expiresAtMs - status.createdAtMs === windowMs &&
    report.expiresAtMs === status.expiresAtMs && report.phase === 'open' && !report.reason &&
    Number.isSafeInteger(report.secondsRemaining) && report.secondsRemaining >= 2 && report.secondsRemaining <= 900 &&
    Number.isSafeInteger(report.msAfter) && report.msAfter > margin && report.msAfter <= 12000 &&
    Number.isSafeInteger(report.publicFinishedAfterMs) && report.publicFinishedAfterMs >= report.msAfter &&
    report.publicFinishedAfterMs + margin < status.serverMs - status.expiresAtMs;
}

// A RESULT is an SDK observation, not by itself evidence about the pre-maintenance interval.
export function classifyOpenExpiry(status, report) {
  if (!beforeExpiryMaintenance(status, report)) return 'inconclusive';
  const reads = [report.b, report.a, report.comment, report.page, report.txA, report.txComment];
  if (report.outcome === 'public-readable' && reads.includes('server')) return 'public-readable';
  return report.outcome === 'public-denied' && reads.every(r => r === 'denied') &&
    report.cacheB === 'miss' && report.txParticipant === 'server' ? 'public-denied' : 'inconclusive';
}

async function main(args) {
  const { action, ci } = parseExpiryOptions(args);
  const { sha, checkSource } = checkExpiryRelease(ci);
  const db = await feedAdminDatabase(dev);
  try {
    const profiles = await actors(db, false);
    const births = await readExpiryActors(profiles.map(d => d.id));
    const inspect = async () => {
      const result = await evaluate(db, profiles, births, false);
      // Bound the clock offset on the same PC used for the browser probe.
      const before = Date.now();
      const sample = await db.doc('contentLifecycleControl/current').get();
      const server = sample.readTime.toMillis();
      return { pilot: expiryPilotId, ...result, pcOffsetMs: [Math.floor(before - server), Math.ceil(Date.now() - server)] };
    };
    let status = await inspect();
    if (action === 'seed' && status.state === 'empty') {
      const pcOffsetMs = calibrateExpiryClock(status.pcOffsetMs);
      checkSource();
      const identityRuntime = await openExpiryIdentity(db);
      const start = status.serverMs;
      mkdirSync(directory, { recursive: true });
      // One local intent even if the process stops between commit and acknowledgement.
      // An ambiguous outcome requires status, never a new deadline.
      persist('intent.json', JSON.stringify({ pilot: expiryPilotId, sha, ci, start, ids, pcOffsetMs }));
      await evaluate(db, profiles, births, false, { start, identityRuntime, checkSource });
      status = await inspect();
      check(status.state !== 'empty' && status.createdAtMs === start, 'commit');
    }
    if (status.state !== 'empty' && action !== 'inspect') {
      const intent = JSON.parse(readFileSync(resolve(directory, 'intent.json'), 'utf8'));
      check(intent.pilot === expiryPilotId && intent.sha === sha && intent.ci === ci && intent.start === status.createdAtMs &&
        digest(intent.ids) === digest(ids) && Number.isSafeInteger(intent.pcOffsetMs), 'previous-intent');
      const pcOffsetMs = calibrateExpiryClock(status.pcOffsetMs, intent.pcOffsetMs);
      status.clockVerified = true;
      if (status.state === 'open') persist('open.js', buildExpiryProbe({ phase: 'open', pcOffsetMs,
        authorId: profiles[0].id, readerId: profiles[1].id, ...ids, expiresAtMs: status.expiresAtMs }));
    }
    console.log('EXPIRY_STATUS', JSON.stringify(status));
  } finally { await db.terminate(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch(e => {
    console.error(/^expiry-pilot-[a-z-]+$/.test(e.message) ? e.message : 'expiry-pilot-stopped');
    process.exitCode = 1;
  });
}
