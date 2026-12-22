// Standalone DEV handover drill. No account, mode, deployment or restore actions.
// A failed preparation may be inspected or cleaned up, never run a second time.
import {randomBytes} from 'node:crypto';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {registrationGuardJournalDirectory} from './registration_guard_window.mjs';
import {openRegistrationJournal} from './registration_protection_journal.mjs';
import {digest, target} from './registration_protection_state.mjs';
import {verifyDrillSource} from './registration_native_release.mjs';
import {createDrillObjects, drillEntry} from './registration_native_objects.mjs';
import {createDrillPins, createNativePins} from './registration_native_pins.mjs';
import {inspectDrillBucket, enforceDrillBucket} from './registration_native_bucket.mjs';
import {phoneCommand, phoneInput} from './registration_native_drill_phone.mjs';
import {openDrillTransport} from './registration_native_drill_transport.mjs';

const script = fileURLToPath(import.meta.url);
const repository = dirname(dirname(script));
const same = (left,right) => digest(left) === digest(right);
const actions = new Map([
  ['check','check'], ['plan','check'], ['enforce','enforce'], ['confirm','check'],
  ['prepare','prepare'], ['phone','check'], ['cleanup','cleanup'],
]);

function requireThat(ok, code) {
  if (!ok) throw Error('native-drill-'+code);
}

function parse([action,...args]) {
  const values = {};
  requireThat(actions.has(action), 'action');
  const required = {project: target.project};
  if (action !== 'check') {
    required['source-commit'] = /^[a-f0-9]{40}$/;
    required['ci-run'] = /^[1-9]\d{0,19}$/;
    if (action !== 'plan') required.plan = /^[a-f0-9]{64}$/;
  }
  if (actions.get(action) !== 'check') required.apply = true;
  for (const arg of args) {
    const [,key,value] = /^--([a-z-]+)(?:=(.+))?$/.exec(arg) ?? [];
    if (key === 'recover' && ['plan','confirm','cleanup'].includes(action)) required.recover = true;
    const rule = required[key];
    requireThat(Object.hasOwn(required,key) && !Object.hasOwn(values,key) &&
      (rule instanceof RegExp ? rule.test(value) : rule === (value ?? true)), 'arguments');
    values[key] = value ?? true;
  }
  requireThat(Object.keys(values).length === Object.keys(required).length,'arguments');
  return {action,sourceCommit:values['source-commit'],ciRun:values['ci-run'],plan:values.plan,recover:!!values.recover};
}

function journal(root, recover) {
  const allowedRoot = registrationGuardJournalDirectory(root);
  return openRegistrationJournal(join(allowedRoot,'native-drill-v1.json'),{allowedRoot,recover});
}

export async function runDrill(args, {root=repository, open=openDrillTransport, verify=verifyDrillSource,
  inspect=inspectDrillBucket, enforce=enforceDrillBucket, clock=Date.now}={}) {
  const {action,sourceCommit,ciRun,plan,recover} = parse(args);
  const proof = action !== 'check' && verify({root,sourceCommit,ciRun});
  const {send,operator,verifyOperator} = await open(actions.get(action));
  requireThat(/^[a-f0-9]{64}$/.test(operator) && await verifyOperator()===operator, 'owner');
  const pilot = createNativePins(send), pins = createDrillPins(send), objects = createDrillObjects(send);
  const initial = await inspect(send);
  const free = async () => requireThat(await pilot.get() === null, 'pilot-occupied');
  await free();
  if (action==='check') {
    return {bucket:initial, pilotFree:true, drillFree:await pins.get()===null};
  }
  const store = journal(root,recover);
  try {
    let state = store.load();
    const save = async () => {
      await store.save({...state,checksum:digest(state)});
    };
    if (action==='plan' && !state) {
      requireThat(!await pins.get(), 'slot-occupied');
      const binding = {project:target.project,sourceCommit,ciRun,operator,initial,runId:randomBytes(16).toString('hex')};
      state = {binding,phase:'planned',files:[],head:null};
      await save();
      return {plan:digest(binding), bucket:initial, requiredChecks:proof.requiredChecks, pilotFree:true};
    }
    const checksum = state?.checksum;
    if (state) delete state.checksum;
    requireThat(state && checksum===digest(state) &&
      (action==='plan' || plan===digest(state.binding)),'receipt');
    const {binding} = state;
    requireThat(binding.project===target.project && binding.operator===operator &&
      binding.sourceCommit===sourceCommit && binding.ciRun===ciRun, 'binding');
    const {runId} = binding;
    if (action==='plan') {
      requireThat(state.phase==='planned' && same(initial,binding.initial) && !await pins.get(),'slot-occupied');
      return {plan:digest(binding), bucket:initial, requiredChecks:proof.requiredChecks, pilotFree:true};
    }
    const entries = [1,2].map(n=>drillEntry(runId,n,operator));
    const refs = entries.map(({record,checksum})=>({runId,sequence:record.sequence,checksum}));
    if (action==='enforce') {
      requireThat(state.phase==='planned' && same(initial,binding.initial) && !await pins.get(), 'policy-drift');
      state.phase='enforcing';
      await save();
      state.bucket=await enforce(send,initial);
      state.checkedAt=clock();
      state.phase='protected';
      await save();
      return {bucket:state.bucket, checkedAt:state.checkedAt};
    }
    if (action==='confirm') {
      // An interrupted PATCH is reconciled by reading only. A changed IAM
      // policy, intervening metadata change or missing protection stops here.
      const before=binding.initial;
      const expected=BigInt(before.metageneration)+(before.mode==='enforced'?0n:1n);
      requireThat(['enforcing','protected'].includes(state.phase) && initial.mode==='enforced' &&
        before.digest===initial.digest && BigInt(initial.metageneration)===expected &&
        !await pins.get(), 'policy-drift');
      if (state.phase==='enforcing') {
        state.bucket=initial;
        state.checkedAt=clock();
        state.phase='protected';
        await save();
      }
      return {bucket:state.bucket, checkedAt:state.checkedAt};
    }
    requireThat(initial.mode==='enforced' && same(initial,state.bucket), 'policy-drift');
    const confirm = async () => {
      requireThat(await verifyOperator()===operator && same(await inspect(send),initial),'postcheck');
      await free();
    };
    if (action==='prepare') {
      requireThat(state.phase==='protected' && !await pins.get(), 'already-used');
      requireThat(clock()-state.checkedAt>=600000, 'policy-propagating');
      // Record the exact attempted name before each request. An ambiguous
      // creation is recoverable by name only for that one immutable payload.
      state.phase='preparing';
      for (const [i,ref] of refs.entries()) {
        state.attempted=i+1;
        state.pending='object';
        await save();
        const generation=await objects.create(ref,entries[i]);
        const pin={...ref,generation};
        state.files.push(pin);
        state.pending='document';
        await save();
        state.head=await pins.publish(pin,state.head);
        state.pending=null;
        await save();
      }
      await confirm();
      state.phase='ready';
      await save();
    }
    if (action==='prepare' || action==='phone') {
      requireThat(state.phase==='ready' && state.files.length===2 &&
        same(state.head.pin,state.files[1]) && same(await pins.get(),state.head),'stale');
      for (const [i,pin] of state.files.entries()) {
        requireThat(same(await objects.read(pin),entries[i]),'content');
      }
      requireThat(same(await pins.get(),state.head) && await verifyOperator()===operator,'stale');
      return {phase:'ready', files:2, sequence:state.head.pin.sequence, pilotFree:true,
        phone:phoneCommand(phoneInput(operator,entries,state.files,state.head.version))};
    }
    requireThat(action==='cleanup' && ['preparing','ready','cleaning','clean'].includes(state.phase),'phase');
    const current=await pins.get();
    const found=[];
    for (const [i,ref] of refs.slice(0,state.attempted).entries()) {
      const file=await objects.find(ref);
      if (file && state.files[i]) requireThat(same(file,state.files[i]),'replaced');
      found.push(file ?? state.files[i] ?? null);
    }
    if (current) {
      const {sequence}=current.pin;
      requireThat(same(found[sequence-1],current.pin) &&
        (same(current,state.head) || state.pending==='document' && sequence===state.attempted),
        'foreign-receipt');
    }
    requireThat(state.phase!=='clean' || !current, 'closed');
    if (state.phase!=='clean') {
      // A timeout followed by an empty read does not exclude a late create.
      // Keep that intent recoverable. A pending second PATCH can no longer
      // succeed once cleanup has removed its exact predecessor.
      if ((state.pending==='object' && found[state.attempted-1]) ||
          (state.pending==='document' && current?.pin.sequence===state.attempted)) state.pending=null;
      state.files=found;
      state.head=current;
      state.phase='cleaning';
      await save();
      if (current) await pins.remove(current);
      if (state.pending==='document' && state.attempted===2) state.pending=null;
      for (const file of found) if (file) await objects.remove(file);
    }
    requireThat(!await pins.get(),'document-remaining');
    for (const ref of refs) requireThat(!await objects.find(ref),'object-remaining');
    await confirm();
    requireThat(!state.pending,'late-write-unresolved');
    state.phase='clean';
    await save();
    return {phase:'clean',pilotFree:true,drillFree:true,filesRemaining:0,bucket:initial};
  } finally { store.close(); }
}

if (process.argv[1] && resolve(process.argv[1])===script) {
  try {
    const {phone,...status}=await runDrill(process.argv.slice(2));
    console.log(JSON.stringify(status));
    if (phone) console.log(phone);
  } catch (error) {
    const code = /^(native-[a-z-]+|journal-[a-z-]+|clean-exact-source-required|complete-exact-ci-required)$/.test(error?.message)
      ? error.message : 'native-drill-unconfirmed';
    console.error(JSON.stringify({error:code}));
    process.exitCode=1;
  }
}
