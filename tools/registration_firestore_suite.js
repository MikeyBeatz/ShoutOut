// Served on loopback by registration_firestore_sdk.test.mjs only.
import {initializeApp, deleteApp, SDK_VERSION} from '/firebase-app.js';
import {connectAuthEmulator, initializeAuth, inMemoryPersistence, signInWithEmailAndPassword} from '/firebase-auth.js';
import {CustomProvider, initializeAppCheck} from '/firebase-app-check.js';
import {doc, initializeFirestore, runTransaction} from '/firebase-firestore.js';

async function connect(app, email, getToken) {
  // Flutter registers its provider without explicitly setting auto-refresh.
  if (getToken) initializeAppCheck(app, {provider: new CustomProvider({getToken})});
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
  return {
    uid: () => auth.currentUser.uid,
    read: () => transact(async tx => (await tx.get(ref)).data().marker),
    write: () => transact(async tx => {
      tx.set(ref, {marker: 'after'});
      return 'committed';
    }),
  };
}

const create = (projectId, name) =>
  initializeApp({apiKey: 'synthetic-only', appId: 'local-only', projectId}, name);
const grant = token => ({token, expireTimeMillis: Date.now() + 3600000});

window.firestoreScenario = async ({name, token, projectId, email}) => {
  const app = create(projectId, name);
  try {
    const session = await connect(app, email, token ? async () => grant(token) : undefined);
    return {sdk: SDK_VERSION, uid: session.uid(), read: await session.read(), write: await session.write()};
  } finally {
    await deleteApp(app);
  }
};

// Advance only this isolated page's clock past both expirations. The loopback
// server independently rejects both old credentials at that point.
window.startSession = async ({projectId, email, token, failRefresh}) => {
  const app = create(projectId, 'renew-' + failRefresh);
  let grants = 0, outage = false;
  const session = await connect(app, email, async () => {
    if (outage) throw Error('local-app-check-unavailable');
    return grant(++grants === 1 ? token : token + '-next');
  });
  const now = Date.now;
  const first = await session.read();
  Date.now = () => now() + 1800000;
  const result = {first, read: await session.read(), uid: session.uid(), grants};
  outage = failRefresh;
  Date.now = () => now() + 3601000;
  window.useSession = async recover => {
    if (recover) outage = false;
    try {
      return {read: await session.read(), write: await session.write(), uid: session.uid(), grants};
    } finally {
      if (recover) {
        Date.now = now;
        delete window.useSession;
        await deleteApp(app);
      }
    }
  };
  return result;
};
