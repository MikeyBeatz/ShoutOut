// Served only by our loopback runner, with the exact production web SDK.
import {initializeApp, deleteApp, SDK_VERSION} from '/sdk/firebase-app.js';
import {initializeAuth, inMemoryPersistence, createUserWithEmailAndPassword, initializeRecaptchaConfig,
  sendPasswordResetEmail, signInWithEmailAndPassword, GoogleAuthProvider, signInWithCredential} from '/sdk/firebase-auth.js';
import {initializeAppCheck, CustomProvider, getToken} from '/sdk/firebase-app-check.js';

const localToken = () => {
  const now = Math.floor(Date.now() / 1000);
  return [{alg: 'none'}, {sub: 'synthetic', iat: now, exp: now + 3600}].map(x => btoa(JSON.stringify(x)).replaceAll('=', '')).join('.') + '.';
};
window.registrationWebScenario = async ({name, warm = false}) => {
  const app = initializeApp({projectId: 'shoutout-registration-local', apiKey: 'synthetic-local-only', appId: 'synthetic-app', authDomain: location.host}, name);
  const check = name.includes('appcheck-missing') ? null : initializeAppCheck(app, {provider: new CustomProvider({getToken: async () => ({token: localToken(), expireTimeMillis: Date.now() + 3600000})}), isTokenAutoRefreshEnabled: false});
  const auth = initializeAuth(app, {persistence: inMemoryPersistence});
  try {
    if (check) await getToken(check);
    if (warm) {
      try {await initializeRecaptchaConfig(auth);}
      catch (error) {if (name !== 'preload-failed') throw error;}
    }
    try {
      if (name.startsWith('reset')) await sendPasswordResetEmail(auth, 'synthetic@example.test');
      else if (name.startsWith('google')) await signInWithCredential(auth, GoogleAuthProvider.credential(null, 'synthetic-google-not-a-credential'));
      else if (name.startsWith('login')) await signInWithEmailAndPassword(auth, 'synthetic@example.test', 'synthetic-password');
      else await createUserWithEmailAndPassword(auth, 'synthetic@example.test', 'synthetic-password');
      return {outcome: 'success', sdk: SDK_VERSION};
    } catch (error) {return {outcome: 'rejected', code: error.code, sdk: SDK_VERSION,
      ...(name.includes('guard-') ? {message: error.message} : {})};}
  } finally {await deleteApp(app);}
};
