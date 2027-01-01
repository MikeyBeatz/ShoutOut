// Served on loopback by registration_firestore_sdk.test.mjs only.
import {initializeApp, deleteApp, SDK_VERSION} from '/firebase-app.js';
import {connectAuthEmulator, initializeAuth, inMemoryPersistence, signInWithEmailAndPassword} from '/firebase-auth.js';
import {CustomProvider, initializeAppCheck} from '/firebase-app-check.js';
import {doc, initializeFirestore, runTransaction} from '/firebase-firestore.js';

window.firestoreScenario = async ({name, token, projectId, email}) => {
  const app = initializeApp({apiKey: 'synthetic-only', appId: 'local-only', projectId}, name);
  try {
    if (token) initializeAppCheck(app, {
      provider: new CustomProvider({getToken: async () => ({token, expireTimeMillis: Date.now() + 3600000})}),
      isTokenAutoRefreshEnabled: false,
    });
    const auth = initializeAuth(app, {persistence: inMemoryPersistence});
    connectAuthEmulator(auth, location.origin, {disableWarnings: true});
    const {user} = await signInWithEmailAndPassword(auth, email, 'synthetic-password');
    const db = initializeFirestore(app, {host: location.host, ssl: false});
    const ref = doc(db, 'users', user.uid);
    async function transact(operation) {
      try {
        return await runTransaction(db, operation, {maxAttempts: 1});
      } catch (error) {
        return error.code;
      }
    }
    const read = await transact(async tx => (await tx.get(ref)).data().marker);
    const write = await transact(async tx => {
      tx.set(ref, {marker: 'after'});
      return 'committed';
    });
    return {sdk: SDK_VERSION, uid: auth.currentUser.uid, read, write};
  } finally {
    await deleteApp(app);
  }
};
