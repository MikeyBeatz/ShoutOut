// Served only by our loopback runner, with the exact production web SDK.
import {initializeApp, deleteApp, SDK_VERSION} from '/sdk/firebase-app.js';
import {initializeAuth, inMemoryPersistence, createUserWithEmailAndPassword, initializeRecaptchaConfig,
  sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, GoogleAuthProvider, signInWithCredential,
  EmailAuthProvider, reauthenticateWithCredential, updatePassword, deleteUser, signOut, debugErrorMap, onAuthStateChanged,
  indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence, browserPopupRedirectResolver} from '/sdk/firebase-auth.js';
import {initializeAppCheck, CustomProvider, getToken} from '/sdk/firebase-app-check.js';

async function exerciseAccount(auth, user) {
  // The stub switches verification on between the initial lookup and this reload.
  const original = await user.getIdToken();
  if (user.emailVerified) throw Error('expected-unverified');
  await user.reload();
  if (!user.emailVerified || auth.currentUser !== user) throw Error('expected-verified');
  const fresh = await user.getIdToken(true);
  const {claims} = await user.getIdTokenResult();
  if (fresh === original || claims.email_verified !== true) throw Error('expected-new-claims');
  const credential = EmailAuthProvider.credential('synthetic@example.test', 'synthetic-password');
  await reauthenticateWithCredential(user, credential);
  if (auth.currentUser !== user) throw Error('session-after-reauth');
  await updatePassword(user, 'synthetic-new-password');
  if (auth.currentUser !== user) throw Error('session-after-password');
  await deleteUser(user);
}

function startCheck(app, appCheckToken) {
  return initializeAppCheck(app, {
    provider: new CustomProvider({getToken: async () => ({token: appCheckToken, expireTimeMillis: Date.now() + 3600000})}),
    isTokenAutoRefreshEnabled: false,
  });
}

// Verify that this SDK actually chose IndexedDB over the fallback stores.
// Count only the default app's synthetic key, without reading its contents.
async function persistedSession(app) {
  if (!(await indexedDB.databases()).some(db => db.name === 'firebaseLocalStorageDb')) return false;
  const result = request => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const open = indexedDB.open('firebaseLocalStorageDb');
  open.onupgradeneeded = () => open.transaction.abort();
  const db = await result(open);
  try {
    const records = db.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage');
    return await result(records.count('firebase:authUser:' + app.options.apiKey + ':' + app.name)) === 1;
  } finally { db.close(); }
}

// Inspect only stores already present on our private loopback origin. Calling
// open() on a missing database would itself change the first-start reading.
async function storageCounts() {
  const counts = {auth: 0, appCheck: 0, heartbeat: 0, otherDatabases: 0,
    local: localStorage.length, session: sessionStorage.length,
    visibleCookies: document.cookie ? document.cookie.split(';').length : 0,
    caches: (await caches.keys()).length};
  const categories = new Map([
    ['firebaseLocalStorageDb', 'auth'],
    ['firebase-app-check-database', 'appCheck'],
    ['firebase-heartbeat-database', 'heartbeat'],
  ]);
  for (const {name} of await indexedDB.databases()) {
    const category = categories.get(name);
    if (!category) {counts.otherDatabases++;continue;}
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open(name);
      request.onupgradeneeded = () => request.transaction.abort();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      for (const store of db.objectStoreNames) {
        counts[category] += await new Promise((resolve, reject) => {
          const request = db.transaction(store).objectStore(store).count();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      }
    } finally {db.close();}
  }
  return counts;
}

// Only the SDK part of the two flows. The application-specific cancellation
// and deletion records are covered by separate server and emulator tests.
async function privacyAction(auth, stage, email) {
  const password = 'synthetic-password';
  switch (stage) {
    case 'signup-refused':
    case 'personal-signup':
    case 'business-signup': {
      const {user} = await createUserWithEmailAndPassword(auth, email, password);
      await sendEmailVerification(user);
      break;
    }
    case 'logout':
      await signOut(auth);
      break;
    case 'request-reset':
      await sendPasswordResetEmail(auth, email);
      break;
    case 'login':
      await signInWithEmailAndPassword(auth, email, password);
      break;
    case 'delete-refused':
    case 'personal-delete':
    case 'business-cancel': {
      const user = auth.currentUser;
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(email, password));
      await deleteUser(user);
      break;
    }
    case 'cold':
    case 'restore':
    case 'after-logout':
    case 'after-delete':
    case 'after-cancel':
      break;
    default: throw Error('unknown-storage-stage');
  }
}

async function sessionScenario(app, stage, appCheckToken, privacy) {
  try {
    if (stage !== 'late') startCheck(app, appCheckToken);
    const auth = initializeAuth(app, {
      errorMap: debugErrorMap,
      persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
    const first = await new Promise((resolve, reject) => {
      const unsubscribe = onAuthStateChanged(auth, user => {unsubscribe(); resolve(user);}, reject);
    });
    // The negative control installs the provider only after Auth's initial lookup.
    if (stage === 'late') await getToken(startCheck(app, appCheckToken));
    if (privacy) {
      if (privacy.warm) await initializeRecaptchaConfig(auth);
      let outcome = 'success';
      try {await privacyAction(auth, stage, privacy.email);}
      catch (error) {outcome = error.code ?? 'unexpected';}
      const userState = user => !user ? 'none' :
        user.uid === privacy.uid && user.email === privacy.email ? 'expected' : 'different';
      return {sdk: SDK_VERSION, outcome, restored: userState(first), current: userState(auth.currentUser),
        persisted: await persistedSession(app), storage: await storageCounts()};
    }
    if (stage === 'login') {
      await initializeRecaptchaConfig(auth);
      await signInWithEmailAndPassword(auth, 'synthetic@example.test', 'synthetic-password');
    }
    return {sdk: SDK_VERSION, restored: first?.uid === 'synthetic', signedIn: auth.currentUser?.uid === 'synthetic',
      persisted: await persistedSession(app)};
  } finally {await deleteApp(app);}
}

window.registrationWebScenario = async ({name, warm = false, appCheckToken, restart, privacy}) => {
  const options = {projectId: 'shoutout-registration-local', apiKey: 'synthetic-local-only', appId: 'synthetic-app', authDomain: location.host};
  if (restart) {
    const before = privacy && restart === 'cold' ? await storageCounts() : undefined;
    const result = await sessionScenario(initializeApp(options), restart, appCheckToken, privacy);
    if (before) result.before = before;
    return result;
  }
  const app = initializeApp(options, name);
  const check = appCheckToken ? startCheck(app, appCheckToken) : null;
  const auth = initializeAuth(app, {persistence: inMemoryPersistence});
  try {
    if (check) await getToken(check);
    if (warm) {
      try {await initializeRecaptchaConfig(auth);}
      catch (error) {if (name !== 'preload-failed') throw error;}
    }
    let account;
    try {
      if (name.startsWith('reset')) await sendPasswordResetEmail(auth, 'synthetic@example.test');
      else if (name.startsWith('google')) await signInWithCredential(auth, GoogleAuthProvider.credential(null, 'synthetic-google-not-a-credential'));
      else if (name.startsWith('login')) await signInWithEmailAndPassword(auth, 'synthetic@example.test', 'synthetic-password');
      else {
        const {user} = await createUserWithEmailAndPassword(auth, 'synthetic@example.test', 'synthetic-password');
        if (name.startsWith('verify-')) await sendEmailVerification(user);
        if (name.startsWith('account-')) {
          account = user;
          await exerciseAccount(auth, user);
        }
      }
      return {outcome: 'success', sdk: SDK_VERSION, signedIn: !!auth.currentUser};
    } catch (error) {return {outcome: 'rejected', code: error.code, sdk: SDK_VERSION, signedIn: !!auth.currentUser,
      ...(account ? {sameSession: auth.currentUser === account} : {}),
      ...(name.includes('guard-') ? {message: error.message} : {})};}
  } finally {await deleteApp(app);}
};
