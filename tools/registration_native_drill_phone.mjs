// Standalone, read-only Cloud Shell check. No local paths, private repository,
// Firebase credentials or code downloaded from the bucket are required.
import {createHash} from 'node:crypto';
import {digest} from './registration_protection_state.mjs';

// Keep this function self-contained. Only the public run ID and the fingerprints
// of the operator, two exact file generations and current receipt cross devices.
export async function phoneCheck([id,owner,generations,sums,latest],exec,request,hash) {
  const cmd = (...args) => exec('gcloud',args,{encoding:'utf8',stdio:['ignore','pipe','ignore'],timeout:30000,maxBuffer:16384});
  const account = cmd('auth','list','--filter=status:ACTIVE','--format=value(account)').trim();
  if (!account || hash(id+hash(JSON.stringify(account)))!==owner) return false;
  const project = 'shoutout-dev-46c81';
  const doc = 'projects/'+project+'/databases/(default)/documents/registrationNativeDrill/handoverV1';
  async function current() {
    const token = cmd('auth','print-access-token',account).trim();
    const res = await request('https://firestore.googleapis.com/v1/'+doc,{
      headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(15000)});
    if (res.status!==200) return false;
    const {name,fields:f,updateTime:v} = await res.json();
    return name===doc && Object.keys(f).length===4 && f.sequence.integerValue==='2' &&
      f.runId.stringValue===id && f.generation.stringValue===generations[1] &&
      hash(JSON.stringify([id,2,f.checksum.stringValue,generations[1],v]))===latest;
  }
  if (!await current()) return false;
  for (const [i,g] of generations.entries()) {
    const [checksum,content] = sums[i];
    const uri = 'gs://'+project+'.firebasestorage.app/registrationNativeDrill/v1/'+id+'/'+(i+1)+'-'+checksum+'.json#'+g;
    if (hash(cmd('storage','cat',uri,'--account='+account))!==content) return false;
  }
  return current();
}

export function phoneInput(operator, entries, pins, version) {
  const {runId, checksum, generation} = pins[1];
  return [runId, digestOperator(runId, operator), pins.map(p => p.generation),
    entries.map(e => [e.checksum, digest(e)]), digest([runId,2,checksum,generation,version])];
}

function digestOperator(id, operator) {
  return createHash('sha256').update(id+operator).digest('hex');
}

export function phoneCommand(input) {
  return [
    "node --input-type=commonjs <<'SHOUTOUT_CHECK'",
    "const h=s=>require('node:crypto').createHash('sha256').update(s).digest('hex')",
    phoneCheck.toString(),
    'phoneCheck('+JSON.stringify(input)+",require('node:child_process').execFileSync,fetch,h)",
    ".catch(()=>false).then(ok=>console.log(ok?'HANDOVER_OK':'HANDOVER_CHECK'))",
    'SHOUTOUT_CHECK',
  ].join('\n');
}
