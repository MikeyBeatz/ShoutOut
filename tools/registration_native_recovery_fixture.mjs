// Stateful local REST double shared by the journal and full operator tests.
import {target} from './registration_protection_state.mjs';

export function recoveryFixture() {
  const bucket = target.project + '.firebasestorage.app';
  const base = 'projects/' + target.project + '/databases/(default)/documents/registrationNativeRecovery/pilotV1';
  const url = 'https://firestore.googleapis.com/v1/' + base;
  const objects = new Map(), calls = [];
  const ok = body => ({status:200, body:structuredClone(body)});
  const f = {objects, calls, document:null, writes:0, send, entry:() => {
    const generation = f.document?.fields.generation.stringValue;
    const object = [...objects.values()].find(x => x.metadata.generation === generation);
    return object ? JSON.parse(object.bytes.toString('utf8')) : null;
  }};
  async function send(method, endpoint, body, kind) {
    calls.push(kind);
    if (method === 'GET' && kind === 'object-bucket') {
      return ok({kind:'storage#bucket', name:bucket, projectNumber:target.number,
        iamConfiguration:{publicAccessPrevention:'enforced', uniformBucketLevelAccess:{enabled:true}}});
    }
    if (method === 'POST' && kind === 'object-create') {
      const lines = body.bytes.toString('utf8').split('\r\n');
      const info = JSON.parse(lines[3]), bytes = Buffer.from(lines[7]);
      if (objects.has(info.name)) return {status:412};
      const metadata = {...info, kind:'storage#object', bucket, size:String(bytes.length),
        generation:String(objects.size + 1), metageneration:'1', acl:[]};
      objects.set(info.name, {metadata, bytes});
      return ok(metadata);
    }
    if (method === 'GET' && kind.startsWith('object-')) {
      const u = new URL(endpoint);
      const object = objects.get(decodeURIComponent(u.pathname.split('/o/')[1]));
      if (!object || (u.searchParams.has('generation') &&
          u.searchParams.get('generation') !== object.metadata.generation)) return {status:404};
      return ok(kind === 'object-media' ? object.bytes : object.metadata);
    }
    if (method === 'GET' && endpoint === url) {
      return f.document ? ok(f.document) :
        {status:404, body:{error:{code:404, status:'NOT_FOUND', message:'Document "' + base + '" not found.'}}};
    }
    if (method === 'PATCH' && kind === 'write') {
      const condition = f.document ? 'updateTime=' + encodeURIComponent(f.document.updateTime) : 'exists=false';
      if (endpoint !== url + '?currentDocument.' + condition) return {status:409};
      const updateTime = new Date(++f.writes).toISOString();
      f.document = {...structuredClone(body), createTime:f.document?.createTime ?? updateTime, updateTime};
      return ok(f.document);
    }
    throw Error('unexpected-transport');
  }
  return f;
}
