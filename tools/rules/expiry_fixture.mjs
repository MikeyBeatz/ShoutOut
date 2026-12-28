import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { observeArchiveIdentity } from '../../functions/archive_identity.js';
import { preparedArchiveIdentityRuntime } from '../../functions/archive_identity_runtime.js';
import { prepareNewsControlChange } from '../../functions/feed_news_signals.js';
import { currentLegalPolicy, legalPolicy, preparedArchiveLegalVersion } from '../../functions/legal_policy.js';

const sdk = createRequire(new URL('../../functions/package.json', import.meta.url));
const { Firestore, GeoPoint } = sdk('firebase-admin/firestore');
const projectId = 'shoutout-rules-test';

// Each run owns the isolated emulator database. No live credentials or records.
export async function expiryFixture() {
  if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080') throw Error('expiry-fixture-emulator-only');
  const env = await initializeTestEnvironment({ projectId, firestore: { host: '127.0.0.1', port: 8080 } });
  const db = new Firestore({ projectId });
  const close = async () => {
    try { await db.terminate(); } finally { await env.cleanup(); }
  };
  try {
    await env.clearFirestore();
    const authorId = 'expiry_business', readerId = 'expiry_reader';
    const actors = [[authorId, 'TestBusiness'], [readerId, 'Bright_Otter_182']];
    const now = Date.now(), births = [now - 120000, now - 60000];
    const disclosurePolicy = legalPolicy({ archiveDisclosureEnabled: true, version: preparedArchiveLegalVersion });
    const batch = db.batch();
    const add = (path, data) => batch.create(db.doc(path), data);
    for (const [uid, nickname] of actors) {
      add(`users/${uid}`, { nickname, avatarId: 'fox', avatarBackgroundStart: 'teal',
        avatarBackgroundEnd: 'navy', avatarGradientDirection: 'diagonal' });
      add(`publicProfiles/${uid}`, { nickname, accountStatus: 'active' });
      for (const name of new Set([currentLegalPolicy().acceptanceDocument, disclosurePolicy.acceptanceDocument])) {
        add(`users/${uid}/legal/${name}`, {});
      }
    }
    add(`accountRoles/${authorId}`, { role: 'business', level: 2 });
    add(`businessProfiles/${authorId}`, { status: 'active' });
    for (const [id, displayName, location] of [
      ['usti', 'Ústí', new GeoPoint(50.66, 14.04)],
      ['litomerice', 'Litoměřice', new GeoPoint(50.53, 14.13)],
    ]) {
      add(`businessProfiles/${authorId}/locations/${id}`, { active: true, deleted: false, geocodingStatus: 'verified', displayName, location });
    }

    const control = { schemaVersion: 1, revision: 1, mode: 'active' };
    add('contentLifecycleControl/current', control);
    add('moderationQueueControl/current', { ...control, incarnation: randomBytes(32).toString('hex') });
    add('geographyControl/current', { ...control, resolverVersion: 'geoapify-v1' });
    const generation = 'feed-v3', generations = ['feed-v1', 'feed-v2', generation];
    add('feedIndexControl/current', { ...control, schemaVersion: 2, readGenerationId: generation, writeGenerationIds: generations,
      cardReadGenerationId: generation, cardWriteGenerationIds: [generation] });
    for (const id of generations) {
      add(`feedIndexGenerations/${id}`, { schemaVersion: 1, v: id === generation ? 2 : 1, accountRetention: true,
        erasureRevision: 0, prunedThrough: -1, ...(id === 'feed-v1' ? {} : { readIdentity: 1 }),
        ...(id === generation ? { cardProjection: 1, cardReady: true } : {}) });
    }
    await batch.commit();
    const { createTime } = await db.doc(`feedIndexGenerations/${generation}`).get();
    await db.runTransaction(async tx => (await prepareNewsControlChange(tx, db, {
      v: 1, revision: 1, mode: 'active', generation, incarnation: [createTime.seconds, createTime.nanoseconds],
    })).apply());

    const identityRuntime = preparedArchiveIdentityRuntime(db, { enabled: true, purgeEnabled: true, captureEnabled: true,
      disclosurePolicy, encodedKey: randomBytes(32).toString('hex') });
    for (const [i, [uid]] of actors.entries()) {
      const email = `${uid}@example.test`;
      const request = { auth: { uid, token: { email, email_verified: true, auth_time: Math.floor(now / 1000) } },
        app: { appId: 'expiry-emulator' }, data: { expectedUserId: uid } };
      await observeArchiveIdentity(request, identityRuntime, {
        async getUser() { return { uid, email, emailVerified: true, metadata: { creationTime: new Date(births[i]).toISOString() } }; },
      });
    }
    return { db, identityRuntime, births, authorId, readerId, close };
  } catch (error) {
    await close();
    throw error;
  }
}
