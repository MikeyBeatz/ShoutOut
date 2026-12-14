import {test, before, after, beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {initializeApp,deleteApp} from 'firebase/app';
import {getAuth,connectAuthEmulator,createUserWithEmailAndPassword,signInWithEmailAndPassword,sendPasswordResetEmail,sendEmailVerification,signOut,deleteUser,signInWithCredential,GoogleAuthProvider} from 'firebase/auth';

// Real pinned Firebase JS SDK against our loopback protocol stub. Emulator
// transport intentionally bypasses CAPTCHA: these tests prove no live verdict.
let server, origin, mode, app, auth, seen, originalFetch;
const email='synthetic@example.test', uid='local-registration-fixture';
function token() {
  const now=Math.floor(Date.now()/1000);
  return [ {alg:'none',typ:'JWT'}, {sub:uid,user_id:uid,aud:'shoutout-registration-local',iss:'https://securetoken.google.com/shoutout-registration-local',iat:now,exp:now+3600,auth_time:now,email,email_verified:false,firebase:{sign_in_provider:'password'}} ].map(x=>Buffer.from(JSON.stringify(x)).toString('base64url')).join('.')+'.';
}
before(async()=>{
  server=createServer(async(req,res)=>{
    let raw=''; for await(const part of req) raw+=part;
    const body=raw ? JSON.parse(raw) : {};
    const action=new URL(req.url,origin).pathname.split('/').at(-1);
    seen.push({action,body});
    res.setHeader('content-type','application/json');
    if(mode==='drop') { req.socket.destroy(); return; }
    if(mode) { res.statusCode=400; res.end(JSON.stringify({error:{code:400,message:mode,errors:[{message:mode}]}})); return; }
    if(action==='accounts:lookup') res.end(JSON.stringify({users:[{localId:uid,email,emailVerified:false,passwordHash:'local',providerUserInfo:[{providerId:'password',email,federatedId:email}],createdAt:String(Date.now()),lastLoginAt:String(Date.now())}]}));
    else if(action==='accounts:delete') res.end('{}');
    else if(action==='accounts:sendOobCode') res.end(JSON.stringify({email}));
    else res.end(JSON.stringify({localId:uid,email,idToken:token(),refreshToken:'local-placeholder-not-a-credential',expiresIn:'3600',registered:true,isNewUser:action==='accounts:signUp'}));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  origin=`http://127.0.0.1:${server.address().port}`;
  originalFetch=globalThis.fetch;
  globalThis.fetch=(url,options)=>{
    if(new URL(url).origin!==origin) throw Error('NON_LOOPBACK_NETWORK_FORBIDDEN');
    return originalFetch(url,options);
  };
});
beforeEach(()=>{
  mode=null; seen=[];
  app=initializeApp({apiKey:'local-fake-key',projectId:'shoutout-registration-local',authDomain:'localhost'},`local-${Date.now()}-${Math.random()}`);
  auth=getAuth(app); connectAuthEmulator(auth,origin,{disableWarnings:true});
});
after(async()=>{
  globalThis.fetch=originalFetch;
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
});
async function finish() { await signOut(auth); await deleteApp(app); }

for(const kind of ['personal','business']) test(`${kind}: SDK sends one signup, verify-email, signout, login and deletion`,async()=>{
  try {
    const credential=await createUserWithEmailAndPassword(auth,email,'synthetic-password');
    assert.equal(credential.user.uid,uid);
    const signup=seen.find(r=>r.action==='accounts:signUp');
    assert.equal(signup.body.email,email); assert.equal(signup.body.returnSecureToken,true);
    await sendEmailVerification(credential.user);
    assert.equal(seen.find(r=>r.action==='accounts:sendOobCode').body.requestType,'VERIFY_EMAIL');
    await signOut(auth); assert.equal(auth.currentUser,null);
    await signInWithEmailAndPassword(auth,email,'synthetic-password');
    assert.equal(auth.currentUser.uid,uid);
    await deleteUser(auth.currentUser); assert.equal(auth.currentUser,null);
    assert.equal(seen.filter(r=>r.action==='accounts:signUp').length,1);
  } finally { await finish(); }
});
test('reset preserves neutral UI contract and Google remains a separate provider flow',async()=>{
  try {
    await sendPasswordResetEmail(auth,email);
    assert.equal(seen[0].body.requestType,'PASSWORD_RESET');
    await signInWithCredential(auth,GoogleAuthProvider.credential(null,'local-oauth-placeholder'));
    const request=seen.find(r=>r.action==='accounts:signInWithIdp');
    assert.match(request.body.postBody,/providerId=google.com/);
    assert(!seen.some(r=>r.action==='accounts:signUp'));
  } finally { await finish(); }
});
for(const [failure,expected] of [['TOO_MANY_ATTEMPTS_TRY_LATER','auth/too-many-requests'],['CAPTCHA_CHECK_FAILED','auth/captcha-check-failed'],['INVALID_LOGIN_CREDENTIALS','auth/invalid-credential'],['drop','auth/network-request-failed']]) test(`SDK propagates ${expected} without repeating signup`,async(t)=>{
  const sdkTimers=[];
  const originalSetTimeout=globalThis.setTimeout;
  // The pinned Node SDK clears NetworkTimeout on an HTTP response, but not
  // after fetch rejects. Keep its real deadline while the test runs and clean
  // up only that SDK-owned timer AFTER the operation/assertions have settled.
  // Do not shorten timers, force process exit, or change application/CI limits.
  if(failure==='drop') t.mock.method(globalThis,'setTimeout',function(...args) {
    const timer=Reflect.apply(originalSetTimeout,globalThis,args);
    if(new Error().stack?.includes('new NetworkTimeout')) sdkTimers.push(timer);
    return timer;
  });
  try {
    mode=failure;
    await assert.rejects(createUserWithEmailAndPassword(auth,email,'synthetic-password'),e=>e.code===expected);
    assert.equal(seen.length,1);
    assert.equal(auth.currentUser,null);
    if(failure==='drop') assert.equal(sdkTimers.length,1,'pinned SDK network timer must be tracked');
  } finally {
    mode=null; await finish();
    t.mock.restoreAll();
    for(const timer of sdkTimers) clearTimeout(timer);
  }
});
