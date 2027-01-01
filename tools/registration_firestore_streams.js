// Real modular SDK, served only by the loopback test. The browser has one
// Firestore instance and one in-memory Auth session across both accounts.
import {initializeApp, deleteApp, SDK_VERSION} from '/firebase-app.js';
import {connectAuthEmulator, initializeAuth, inMemoryPersistence, signInWithEmailAndPassword, signOut} from '/firebase-auth.js';
import {CustomProvider, getToken, initializeAppCheck} from '/firebase-app-check.js';
import {disableNetwork, doc, enableNetwork, initializeFirestore, onSnapshot, terminate} from '/firebase-firestore.js';

window.watchScenario = async ({projectId, force, token}) => {
  const app = initializeApp({apiKey: 'synthetic-only', appId: 'streams', projectId}, 'watch-' + force);
  const auth = initializeAuth(app, {persistence: inMemoryPersistence});
  connectAuthEmulator(auth, location.origin, {disableWarnings: true});
  let generation = 0;
  const check = initializeAppCheck(app, {
    provider: new CustomProvider({getToken: async () => ({token: token + ++generation, expireTimeMillis: Date.now() + 3600000})}),
    isTokenAutoRefreshEnabled: false,
  });
  const db = initializeFirestore(app, {host: location.host, ssl: false, experimentalForceLongPolling: force});
  const events = [];
  let stop, timer;
  const {promise, resolve, reject} = Promise.withResolvers();
  function watch(collection, onChange) {
    const ref = doc(db, collection, auth.currentUser.uid);
    stop = onSnapshot(ref, {includeMetadataChanges: collection === 'users'}, snapshot => {
      if (!snapshot.exists()) return;
      const {marker, status} = snapshot.data();
      const source = snapshot.metadata.fromCache ? 'cache' : 'server';
      events.push([auth.currentUser?.uid, snapshot.ref.path, marker, status ?? null, source]);
      onChange(marker, source);
    }, reject);
  }
  async function signIn(uid) {
    await signInWithEmailAndPassword(auth, uid + '@example.test', 'synthetic-password');
  }
  async function run() {
    await signIn('personal');
    const initial = Promise.withResolvers(), offline = Promise.withResolvers(), online = Promise.withResolvers();
    watch('users', (marker, source) => {
      if (source === 'cache') offline.resolve();
      else if (marker === 'before') initial.resolve();
      else if (marker === 'resumed') online.resolve();
    });
    await initial.promise;
    await disableNetwork(db);
    await offline.promise;
    await getToken(check, true);
    await enableNetwork(db);
    await online.promise;
    // Explicitly detach the old listener as the application does when the
    // account changes. Do not clear the SDK's cache or recreate Firestore.
    stop();
    await signOut(auth);
    await signIn('business');
    watch('businessApplications', (marker, source) => {
      if (source === 'server' && marker === 'reconnected') resolve({sdk: SDK_VERSION, events});
    });
  }
  try {
    timer = setTimeout(() => reject(Error('watch-timeout ' + JSON.stringify(events))), 15000);
    run().catch(reject);
    return await promise;
  } finally {
    clearTimeout(timer);
    stop?.();
    await terminate(db);
    await deleteApp(app);
  }
};
