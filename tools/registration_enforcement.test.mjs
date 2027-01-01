import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, readFileSync, realpathSync, rmdirSync, unlinkSync, writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {registrationDevEndpointUri} from '../functions/registration_guard_profile.js';
import {digest, target} from './registration_protection_state.mjs';
import {openRegistrationJournal} from './registration_protection_journal.mjs';
import {nativeWebConfig} from './registration_native_release.mjs';
import {nativeModeAdapter} from './registration_native_window.mjs';
import {kind, previewEnforcement, rehearseEnforcement, restoreEnforcement} from './registration_enforcement.mjs';
import {rehearseFirestore, restoreFirestore} from './registration_firestore_recovery.mjs';

const fields = ['email', 'auth', 'firestore'];
const counter = {status:'observed', expected:'1', other:'0'};
const flow = {tokens:counter, verdicts:counter};
const report = {
  project:target.project, start:'2026-01-01T10:00:00Z', end:'2026-01-01T10:05:00Z',
  readOnly:true, authorizesLiveChanges:false, acceptance:'manual-review-required', overlap:[],
  auth:{signUpPassword:flow, getOobCode:flow, signInWithPassword:flow},
  unclassified:{tokens:'0', verdicts:'0'},
  risk:{status:'observed', points:1, distributions:[{bucketOptions:{explicitBuckets:{bounds:[0.5]}},
    bucketCounts:['0','3']}]},
  appCheck:{auth:counter, firestoreService:{...counter, expected:'7'},
    firestoreResource:{...counter, expected:'5'}, firestoreVerdict:{...counter, expected:'4'}},
};

// An arbitrary fixture only. No risk score is configured by the tool.
const rules = [{action:'BLOCK', endScore:0.4}];
function fixture(field = 'auth', initial = {}) {
  const name = service => 'projects/' + target.number + '/services/' + service + '.googleapis.com';
  const resources = {
    email:{name:'projects/' + target.number + '/config', subtype:'IDENTITY_PLATFORM',
      signIn:{email:{enabled:true, passwordRequired:true}},
      blockingFunctions:{triggers:{beforeCreate:{functionUri:registrationDevEndpointUri}}},
      emailPrivacyConfig:{enableImprovedEmailPrivacy:true},
      recaptchaConfig:{recaptchaKeys:[{type:'WEB', key:'projects/' + target.number + '/keys/example'}],
        managedRules:structuredClone(rules)}},
    auth:{name:name('identitytoolkit'), etag:'auth-1', replayProtection:'OFF'},
    firestore:{name:name('firestore'), etag:'firestore-1'},
  };
  function set(key, value) {
    if (key === 'email') resources.email.recaptchaConfig.emailPasswordEnforcementState = value;
    else resources[key].enforcementMode = value;
  }
  for (const [key, mode] of Object.entries(initial)) set(key, mode);
  const patches = [];
  const model = {kind, async read() { return structuredClone(resources); },
    async patch(command) {
      const {body, updateMask} = command;
      patches.push(command);
      const item = resources[field];
      assert.equal(command.name, item.name);
      if (field === 'email') {
        assert.equal(updateMask, 'recaptchaConfig.emailPasswordEnforcementState');
        const value = body.recaptchaConfig.emailPasswordEnforcementState;
        assert.deepEqual(body, {recaptchaConfig:{emailPasswordEnforcementState:value}});
        set(field, value);
        item.blockingFunctions.triggers.beforeCreate.updateTime = '2026-12-01T01:23:4' + patches.length + '.123Z';
      } else {
        assert.equal(updateMask, 'enforcementMode');
        assert.deepEqual(body, {name:item.name, etag:item.etag, enforcementMode:body.enforcementMode});
        set(field, body.enforcementMode);
        item.etag += 'x';
        item.updateTime = '2026-12-01T01:23:4' + patches.length + 'Z';
        return structuredClone(item);
      }
    }};
  const evidence = {candidate:nativeWebConfig(true), rollback:nativeWebConfig(false),
    reviewedRules:structuredClone(rules), report:structuredClone(report)};
  const preview = () => previewEnforcement({field, resources, ...evidence});
  const plan = preview(), abort = new AbortController();
  let receipt = null;
  const journal = {load:() => structuredClone(receipt), async save(value) { receipt = structuredClone(value); }};
  const ctx = {model, plan, planDigest:digest(plan), runId:'a'.repeat(32), exclusive:true, evidence, journal,
    signal:abort.signal, verifyOperations:async () => true};
  return {ctx, model, journal, resources, patches, evidence, preview, abort, set};
}

for (const field of fields) {
  const enforced = field === 'email' ? 'ENFORCE' : 'ENFORCED';
  for (const original of ['OFF', field === 'email' ? 'AUDIT' : 'UNENFORCED']) {
    test(field + ' alone enforces and returns to ' + original + ' with fresh revisions', async () => {
      const other = field === 'firestore' ? 'auth' : 'firestore';
      const x = fixture(field, {[other]:'ENFORCED', ...(original === 'OFF' ? {} : {[field]:original})});
      const {ctx, resources, patches, journal} = x;
      ctx.verifyOperations = async key => {
        assert.equal(key, field);
        assert.equal(journal.load().phase, 'active');
        assert.equal(patches.length, 1);
        assert.equal(resources[other].enforcementMode, 'ENFORCED');
        return true;
      };
      assert.deepEqual(await rehearseEnforcement(ctx), {kind, field, restored:true, authorizesLiveChanges:false});
      assert.equal(journal.load().phase, 'closed');
      await restoreEnforcement(ctx);
      await assert.rejects(rehearseEnforcement(ctx), /restore-only/);
      assert.deepEqual(patches.map(p => p.body.enforcementMode ?? p.body.recaptchaConfig.emailPasswordEnforcementState),
        [enforced, original]);
      assert.deepEqual(resources.email.recaptchaConfig.managedRules, rules);
      assert.doesNotMatch(JSON.stringify([ctx.plan, journal.load()]), /recaptchaKeys|siteKey|functionUri|endScore|auth-1/i);
    });
  }

  test(field + ' rejects pre-existing enforcement and legacy audit adapter cannot enable it', async () => {
    const x = fixture(field);
    x.set(field, enforced);
    assert.throws(x.preview, /already-enabled/);
    const audit = nativeModeAdapter(async method => {
      assert.equal(method, 'GET');
      return {status:200, body:x.resources[field]};
    });
    await assert.rejects(audit.read(field), /foreign-native-mode/);
    await assert.rejects(audit.change(field, enforced), /foreign-native-mode/);
    for (const mode of [null, 'OTHER', field === 'email' ? 'ENFORCED' : 'ENFORCE']) {
      x.set(field, mode);
      assert.throws(x.preview, /rehearsal-mode/);
    }
  });

  test(field + ' restores after STOP or failed checks, never reports a successful exercise', async () => {
    for (const stop of [false,true]) {
      const x = fixture(field);
      x.ctx.verifyOperations = async () => {
        if (stop) x.abort.abort();
        return stop;
      };
      await assert.rejects(rehearseEnforcement(x.ctx), stop ? /aborted/ : /operations/);
      assert.equal(x.journal.load().phase, 'closed');
      assert.equal(x.patches.length, 2);
    }
  });
}

test('rejects other projects, partial reads, unreviewed thresholds, swapped builds and incomplete samples', () => {
  for (const edit of [
    x => x.resources.firestore.name = x.resources.auth.name, x => x.resources.auth.etag = '',
    x => x.resources.email.name = 'projects/123/config', x => x.resources.auth.error = {},
    x => x.resources.email.nextPageToken = 'more', x => x.resources.email.recaptchaConfig.recaptchaKeys = [],
    x => x.resources.email.blockingFunctions.triggers.beforeCreate.functionUri += '-different',
    x => x.resources.email.blockingFunctions.triggers.beforeCreate.updateTime = 'bad',
    x => x.resources.email.recaptchaConfig.managedRules = [], x => x.evidence.reviewedRules = undefined,
    x => x.evidence.reviewedRules[0].endScore = 0.8, x => x.evidence.candidate.serverTechnicalLogs = false,
    x => x.evidence.rollback = x.evidence.candidate, x => x.evidence.report.project = 'other',
    x => x.evidence.report.overlap.push('tokens'), x => x.evidence.report.unclassified.verdicts = '1',
    x => x.evidence.report.risk.status = 'no-data',
    x => x.evidence.report.risk.distributions[0].bucketCounts = ['0','0'],
    x => x.evidence.report.auth.getOobCode.verdicts = {...counter, expected:'2'},
    x => x.evidence.report.auth.signInWithPassword.tokens = {...counter, other:'1'},
    x => x.evidence.report.auth.signUpPassword.tokens = {...counter, expected:'0'},
    x => x.evidence.report.authorizesLiveChanges = true,
  ]) {
    const x = fixture('email');
    edit(x);
    assert.throws(x.preview, /rehearsal-|native-trigger-update/);
  }
  for (const key of Object.keys(report.appCheck)) {
    const x = fixture(key === 'auth' ? key : 'firestore');
    delete x.evidence.report.appCheck[key];
    assert.throws(x.preview, /audit-sample/);
  }
  const x = fixture('firestore');
  delete x.resources.email.recaptchaConfig.managedRules;
  assert.equal(x.preview().authorizesLiveChanges, false);
  assert.throws(() => previewEnforcement({field:'__proto__'}), /rehearsal-field/);
});

test('wrong binding, aborted run or stale preview never starts', async () => {
  for (const edit of [x => x.ctx.planDigest = 'b'.repeat(64), x => x.ctx.exclusive = false,
    x => x.resources.auth.etag += 'a', x => x.set('firestore','UNENFORCED'),
    x => x.ctx.model.kind = 'live', x => x.abort.abort(), x => x.ctx.plan.field = 'email']) {
    const x = fixture();
    edit(x);
    await assert.rejects(rehearseEnforcement(x.ctx));
    assert.deepEqual(x.patches, []);
  }
});

test('email reconciles lost replies by reading only after the durable intent', async () => {
  for (const fail of ['starting','restoring']) {
    const {ctx, model, patches, journal} = fixture('email');
    const patch = model.patch;
    model.patch = async command => {
      const phase = patches.length ? 'restoring' : 'starting';
      assert.equal(journal.load().phase, phase);
      await patch(command);
      if (fail === phase) throw Error('reply-lost');
    };
    if (fail === 'starting') await assert.rejects(rehearseEnforcement(ctx), /reply-lost/);
    else await rehearseEnforcement(ctx);
    assert.equal(journal.load().phase, 'closed');
    assert.equal(patches.length, 2);
  }
});

for (const field of ['auth','firestore']) {
  test(field + ' cannot claim a foreign enforcement revision before the first readback', async () => {
    for (const fail of ['before-ack','after-ack']) {
      const {ctx, model, patches, resources, journal} = fixture(field);
      const patch = model.patch;
      let acknowledged = null;
      model.patch = async command => {
        if (command.body.enforcementMode !== 'ENFORCED') return patch(command);
        const ack = await patch(command);
        resources[field].etag = 'another-operator';
        if (fail === 'before-ack') throw Error('reply-lost');
        acknowledged = digest(ack.etag);
        return ack;
      };
      await assert.rejects(rehearseEnforcement(ctx), /activation-unresolved|revision/);
      await assert.rejects(restoreEnforcement(ctx), /activation-unresolved|revision/);
      assert.equal(patches.length, 1);
      assert.equal(resources[field].enforcementMode, 'ENFORCED');
      assert.equal(journal.load().phase, fail === 'before-ack' ? 'starting' : 'active');
      assert.equal(journal.load().revision, acknowledged);
    }
  });
}

test('Auth requires an activation ACK for the expected settings, service, mode and a new etag', async () => {
  for (const change of [() => undefined, ack => ({...ack, etag:'auth-1'}),
    ack => ({...ack, name:nativeModeResource('firestore').name}),
    ack => ({...ack, enforcementMode:'OFF'}), ack => ({...ack, replayProtection:'ENFORCED'})]) {
    const {ctx, model, patches, journal} = fixture();
    const patch = model.patch;
    model.patch = async command => change(await patch(command));
    await assert.rejects(rehearseEnforcement(ctx), /activation-unresolved/);
    await assert.rejects(restoreEnforcement(ctx), /activation-unresolved/);
    assert.equal(journal.load().phase, 'starting');
    assert.equal(patches.length, 1);
  }
});

test('Auth leaves a replaced revision alone when STOP arrives during activation', async () => {
  for (const replace of [false,true]) {
    const {ctx, model, journal, patches, resources, abort} = fixture();
    const patch = model.patch;
    model.patch = async command => {
      const ack = await patch(command);
      if (command.body.enforcementMode === 'ENFORCED') {
        abort.abort();
        await assert.rejects(restoreEnforcement(ctx), /busy/);
        if (replace) resources.auth.etag = 'other-activation';
      }
      return ack;
    };
    ctx.verifyOperations = async () => assert.fail('STOP must skip verification');
    await assert.rejects(rehearseEnforcement(ctx), replace ? /revision/ : /aborted/);
    if (replace) await assert.rejects(restoreEnforcement(ctx), /revision/);
    else await restoreEnforcement(ctx);
    assert.equal(journal.load().phase, replace ? 'active' : 'closed');
    assert.equal(patches.length, replace ? 1 : 2);
    assert.equal(resources.auth.enforcementMode, replace ? 'ENFORCED' : 'OFF');
  }
});

test('Auth can return on its own and keeps the acknowledged return revision until all services recover', async () => {
  for (const drift of [false,true]) {
    const {ctx, model, journal, patches, resources} = fixture('auth', {auth:'UNENFORCED'});
    const read = model.read;
    model.readAuth = async () => structuredClone(resources.auth);
    model.read = async () => {
      if (patches.length) throw Error('firestore-offline');
      return read();
    };
    await assert.rejects(rehearseEnforcement(ctx), /firestore-offline/);
    assert.equal(journal.load().phase, 'restored');
    assert.equal(journal.load().revision, digest(resources.auth.etag));
    await assert.rejects(restoreEnforcement(ctx), /firestore-offline/);
    const next = {...ctx, model:{...model, read}};
    if (drift) {
      resources.auth.etag = 'another-operator';
      await assert.rejects(restoreEnforcement(next), /revision/);
      assert.equal(journal.load().phase, 'restored');
    } else {
      await restoreEnforcement(next);
      await restoreEnforcement(next);
      assert.equal(journal.load().phase, 'closed');
    }
    assert.deepEqual(patches.map(p => p.body.enforcementMode), ['ENFORCED','UNENFORCED']);
  }
});

test('Auth keeps a recoverable active receipt if the last read fails before rollback dispatch', async () => {
  const {ctx, model, journal, patches, resources} = fixture();
  let reads = 0;
  model.readAuth = async () => {
    if (++reads === 2) throw Error('auth-offline');
    return structuredClone(resources.auth);
  };
  await assert.rejects(rehearseEnforcement(ctx), /auth-offline/);
  assert.equal(journal.load().phase, 'active');
  assert.equal(patches.length, 1);
  await restoreEnforcement(ctx);
  assert.equal(journal.load().phase, 'closed');
  assert.deepEqual(patches.map(p => p.body.enforcementMode), ['ENFORCED','OFF']);
});

test('Auth reconciles a lost return reply without sending a second conditional write', async () => {
  const {ctx, model, journal, patches} = fixture();
  const patch = model.patch;
  model.patch = async command => {
    const activating = command.body.enforcementMode === 'ENFORCED';
    assert.equal(journal.load().phase, activating ? 'starting' : 'restoring');
    const ack = await patch(command);
    if (!activating) throw Error('reply-lost');
    return ack;
  };
  await rehearseEnforcement(ctx);
  await restoreEnforcement(ctx);
  assert.equal(journal.load().phase, 'closed');
  assert.equal(patches.length, 2);
});

function firestoreFixture(t, original = 'OFF') {
  const x = fixture('firestore', {firestore:original});
  const {runId, planDigest, exclusive} = x.ctx;
  const operator = digest('simulated-owner');
  const allowedRoot = realpathSync(mkdtempSync(join(tmpdir(), 'firestore-return-')));
  const file = join(allowedRoot, 'firestore-rehearsal-' + runId + '.json');
  t.after(() => {
    for (const name of [file, file + '.lock']) if (existsSync(name)) unlinkSync(name);
    rmdirSync(allowedRoot);
  });
  const binding = {runId, planDigest, operator, exclusive, allowedRoot};
  x.model.verifyOperator = async () => operator;
  const next = {...binding, originalStopped:true, model:{...x.model}};
  const first = {...binding, plan:x.ctx.plan, model:x.model, evidence:x.evidence, verifyOperations:async () => true};
  return {...x, first, next, file, entry:() => JSON.parse(readFileSync(file, 'utf8'))};
}

test('a fresh administrator session recovers after process death without Firestore client access', async t => {
  const {first, next, file, entry, resources, patches} = firestoreFixture(t, 'UNENFORCED');
  const {allowedRoot, operator, runId, planDigest, plan, exclusive, evidence} = first;
  const input = {allowedRoot, operator, runId, planDigest, plan, exclusive, evidence};
  // Exit between the durable ACK and its first readback. The lock is left
  // behind by a real dead PID, with no opportunity to execute finally.
  const child = spawnSync(process.execPath, ['--input-type=module', '--eval', `
    import {readFileSync} from 'node:fs';
    const {rehearseFirestore} = await import(process.argv[1]);
    const {input, resources} = JSON.parse(readFileSync(0, 'utf8'));
    const model = {
      kind:input.plan.kind,
      verifyOperator:async () => input.operator,
      async read() {
        if (resources.firestore.enforcementMode === 'ENFORCED') process.exit(17);
        return structuredClone(resources);
      },
      async patch({body}) {
        Object.assign(resources.firestore, body, {etag:'confirmed'});
        return structuredClone(resources.firestore);
      }
    };
    await rehearseFirestore({...input, model});
  `, new URL('./registration_firestore_recovery.mjs', import.meta.url).href],
  {input:JSON.stringify({input, resources}), encoding:'utf8', timeout:15000});
  assert.equal(child.status, 17, child.stderr);
  assert.ok(existsSync(file + '.lock'));
  assert.equal(entry().receipt.phase, 'active');
  assert.doesNotMatch(readFileSync(file,'utf8'), /recaptchaKeys|siteKey|functionUri|confirmed|firestore-1|simulated-owner/);
  Object.assign(resources.firestore, {enforcementMode:'ENFORCED', etag:'confirmed'});
  assert.equal(next.plan, undefined);
  await assert.rejects(restoreFirestore({...next, originalStopped:false}), /binding/);
  await assert.rejects(restoreFirestore({...next, exclusive:false}), /binding/);
  await assert.rejects(restoreFirestore({...next, planDigest:digest('other')}), /plan/);
  await assert.rejects(restoreFirestore({...next, operator:digest('other')}), /receipt/);
  await assert.rejects(restoreFirestore({...next, model:{...next.model,
    verifyOperator:async () => digest('other')}}), /operator/);
  assert.equal(patches.length, 0);
  const restored = await restoreFirestore(next);
  assert.deepEqual(restored, {kind, runId:first.runId, phase:'closed', checksum:entry().receipt.checksum,
    authorizesLiveChanges:false});
  assert.deepEqual(await restoreFirestore(next), restored);
  assert.deepEqual(patches.map(p => p.body.enforcementMode), ['UNENFORCED']);
  await assert.rejects(rehearseFirestore(first), /restore-only/);
});

test('only the pinned administrator can restore and conflicting sessions cannot take over', async t => {
  const {first, next, resources, patches, file, entry} = firestoreFixture(t);
  first.verifyOperations = async () => {
    await assert.rejects(restoreFirestore(next), /owned-by-live-process/);
    first.model.verifyOperator = async () => digest('changed');
    return false;
  };
  await assert.rejects(rehearseFirestore(first), /operator/);
  const saved = entry();
  assert.equal(saved.receipt.phase, 'active');
  writeFileSync(file, JSON.stringify({...saved, receipt:{...saved.receipt, phase:'starting'}}));
  await assert.rejects(restoreFirestore(next), /receipt/);
  writeFileSync(file, JSON.stringify(saved));
  resources.firestore.etag = 'other-revision';
  await assert.rejects(restoreFirestore(next), /revision/);
  resources.firestore.name = resources.auth.name;
  await assert.rejects(restoreFirestore(next), /resource/);
  assert.equal(patches.length, 1);
});

test('Firestore restoration reconciles a late original mode by reading and never resends', async t => {
  const {first, next, entry, patches, model} = firestoreFixture(t);
  const patch = model.patch;
  let pending;
  model.patch = async command => {
    if (command.body.enforcementMode === 'ENFORCED') return patch(command);
    pending = command;
    throw Error('timeout');
  };
  first.verifyOperations = async () => { throw Error('permission-denied'); };
  await assert.rejects(rehearseFirestore(first), /drift/);
  assert.equal(entry().receipt.phase, 'restoring');
  await assert.rejects(restoreFirestore(next), /restore-pending/);
  await patch(pending);
  assert.equal((await restoreFirestore(next)).phase, 'closed');
  assert.deepEqual(patches.map(p => p.body.enforcementMode), ['ENFORCED','OFF']);
});

test('a failed final administrator check leaves an unsent rollback available to recovery', async t => {
  for (const fail of ['read','operator']) {
    const {first, next, model, entry, patches} = firestoreFixture(t);
    first.verifyOperations = async () => {
      const read = model.read;
      let checks = 0;
      model.read = async () => {
        if (++checks === 2) {
          if (fail === 'read') throw Error('offline');
          model.verifyOperator = async () => digest('changed');
        }
        return read();
      };
      return true;
    };
    await assert.rejects(rehearseFirestore(first), fail === 'read' ? /offline/ : /operator/);
    assert.equal(entry().receipt.phase, 'active');
    assert.equal((await restoreFirestore(next)).phase, 'closed');
    assert.deepEqual(patches.map(p => p.body.enforcementMode), ['ENFORCED','OFF']);
  }
});

test('a denied client read triggers an independent rollback and pinned readback after restart', async t => {
  for (const drift of [false,true]) {
    const {first, next, model, entry, resources, patches} = firestoreFixture(t);
    const patch = model.patch;
    let denied = false;
    first.verifyOperations = async () => {
      denied = resources.firestore.enforcementMode === 'ENFORCED';
      throw Error('permission-denied');
    };
    model.patch = async command => {
      const ack = await patch(command);
      if (ack.enforcementMode === 'OFF') model.read = async () => { throw Error('offline'); };
      return ack;
    };
    await assert.rejects(rehearseFirestore(first), /offline/);
    assert.ok(denied);
    assert.equal(entry().receipt.phase, 'restored');
    if (drift) {
      resources.firestore.etag = 'foreign-off';
      await assert.rejects(restoreFirestore(next), /revision/);
      assert.equal(entry().receipt.phase, 'restored');
    } else {
      assert.equal((await restoreFirestore(next)).phase, 'closed');
    }
    assert.deepEqual(patches.map(p => p.body.enforcementMode), ['ENFORCED','OFF']);
  }
});

test('unsettled writes are not repeated on restart and do not silently close', async () => {
  for (const delayed of ['starting','restoring']) {
    const {ctx, model, journal, patches} = fixture();
    const patch = model.patch;
    let pending;
    model.patch = async command => {
      if (journal.load().phase !== delayed) return patch(command);
      pending = command;
      throw Error('timeout');
    };
    await assert.rejects(rehearseEnforcement(ctx), /activation-unresolved|drift/);
    await assert.rejects(restoreEnforcement(ctx), /activation-unresolved|restore-pending/);
    assert.equal(journal.load().phase, delayed);
    assert.equal(patches.length, delayed === 'starting' ? 0 : 1);
    await patch(pending);
    if (delayed === 'starting') {
      await assert.rejects(restoreEnforcement(ctx), /activation-unresolved/);
      assert.equal(journal.load().phase, 'starting');
      assert.equal(patches.length, 1);
    } else {
      await restoreEnforcement(ctx);
      assert.equal(journal.load().phase, 'closed');
      assert.equal(patches.length, 2);
    }
  }
});

test('unrelated drift is preserved and prevents a clean result, changed target is never overwritten', async () => {
  for (const edit of [x => x.resources.auth.etag += 'x', x => x.resources.auth.replayProtection = 'UNENFORCED',
    x => x.resources.email.blockingFunctions.triggers.beforeCreate.futureSetting = true]) {
    const x = fixture();
    x.ctx.verifyOperations = async () => { edit(x); return true; };
    await assert.rejects(rehearseEnforcement(x.ctx), /revision|settings-changed|drift/);
    assert.notEqual(x.journal.load().phase, 'closed');
    assert.equal(x.patches.length, x.resources.email.blockingFunctions.triggers.beforeCreate.futureSetting ? 2 : 1);
  }
});

test('locked journal survives a restart and permits only the original recovery', async t => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'registration-mode-')));
  const path = join(root, 'rehearsal.json');
  const open = () => openRegistrationJournal(path, {allowedRoot:root});
  const {ctx, model, patches} = fixture('email');
  ctx.journal = open();
  t.after(() => { ctx.journal.close(); unlinkSync(path); rmdirSync(root); });
  assert.throws(open, /already-locked/);
  const read = model.read;
  ctx.verifyOperations = async () => { model.read = async () => { throw Error('power-loss'); }; };
  await assert.rejects(rehearseEnforcement(ctx), /power-loss/);
  assert.equal(ctx.journal.load().phase, 'active');
  ctx.journal.close();
  ctx.journal = open();
  model.read = read;
  await assert.rejects(rehearseEnforcement(ctx), /restore-only/);
  await assert.rejects(restoreEnforcement({...ctx, runId:'b'.repeat(32)}), /receipt/);
  await assert.rejects(restoreEnforcement({...ctx, planDigest:'b'.repeat(64)}), /binding/);
  assert.equal(patches.length, 1);
  delete ctx.evidence;
  await restoreEnforcement(ctx);
  assert.equal(ctx.journal.load().phase, 'closed');
  assert.equal(patches.length, 2);
});

test('STOP during an unresponsive check still rolls back, even with conflicting callers', async () => {
  const {ctx, abort, journal, patches} = fixture();
  const saved = [], save = journal.save;
  journal.save = async record => {
    await save(record);
    saved.push(record.phase);
  };
  ctx.verifyOperations = async (field, signal) => {
    assert.equal(field, 'auth');
    assert.equal(signal, abort.signal);
    await assert.rejects(restoreEnforcement(ctx), /busy/);
    await assert.rejects(rehearseEnforcement(ctx), /busy/);
    abort.abort();
    return new Promise(() => {});
  };
  await assert.rejects(rehearseEnforcement(ctx), /aborted/);
  assert.deepEqual(saved, ['prepared','starting','active','restoring','restored','closed']);
  assert.equal(journal.load().phase, 'closed');
  assert.equal(patches.length, 2);
});

test('a concurrent change during either intent prevents a stale email PATCH', async () => {
  for (const phase of ['starting','restoring']) {
    const {ctx, journal, patches, resources} = fixture('email');
    const save = journal.save;
    journal.save = async value => {
      await save(value);
      if (value.phase === phase) resources.email.recaptchaConfig.managedRules[0].endScore = 0.9;
    };
    await assert.rejects(rehearseEnforcement(ctx), /preview-changed|restore-drift/);
    assert.equal(patches.length, phase === 'starting' ? 0 : 1);
    assert.notEqual(journal.load().phase, 'closed');
  }
});

test('STOP during preparation cannot dispatch and a corrupt receipt cannot authorize recovery', async () => {
  for (const phase of ['prepared','starting']) {
    const {ctx, abort, journal, patches} = fixture();
    const save = journal.save;
    journal.save = async value => {
      await save(value);
      if (value.phase === phase) abort.abort();
    };
    await assert.rejects(rehearseEnforcement(ctx), /aborted/);
    await restoreEnforcement(ctx);
    const receipt = journal.load();
    assert.equal(receipt.phase, 'closed');
    await save({...receipt, phase:'starting'});
    await assert.rejects(restoreEnforcement(ctx), /revision/);
    await save({...receipt, phase:'restoring'});
    await assert.rejects(restoreEnforcement(ctx), /receipt/);
    assert.deepEqual(patches, []);
  }
});
