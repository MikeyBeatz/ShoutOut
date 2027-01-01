import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';

// Match firebase_core_web3.12.0, not tools' older npm Firebase bundle.
export const registrationWebSdkVersion = '12.19.0';
export const registrationWebSdkFiles = Object.freeze({
  'firebase-app.js': '39a50952b5def557337b2290069c7d7371f3515ad46c44a43b9c520f734d8d14',
  'firebase-auth.js': '59f60ce3adcb4c85a5260e963fd14134eec088de5b18ddfb9e95771c72f65264',
  'firebase-app-check.js': '8f70ce174e025449bc73185dff619e9c9472b126fb0c242027e4c4b18ddb2ba4',
});
const firestoreFiles = Object.freeze({
  ...registrationWebSdkFiles,
  'firebase-firestore.js': '86cfce95e3b598a2c0188a06b98fa1adc0cdb378bfc0a5ea207dd7627f7e7460',
});
export async function registrationWebSdk(root, {offline = false, firestore = false} = {}) {
  const dir = resolve(root, 'build', 'registration-sdk-' + registrationWebSdkVersion), result = {};
  await mkdir(dir, {recursive: true});
  for (const [name, expected] of Object.entries(firestore ? firestoreFiles : registrationWebSdkFiles)) {
    let bytes;
    try {bytes = await readFile(resolve(dir, name));} catch (e) {if (e.code !== 'ENOENT') throw e;}
    const cached = Boolean(bytes);
    if (!cached) {
      if (offline) throw Error('registration-web-sdk-cache-required');
      // Public, byte-pinned SDK assets only. No Auth, attestation or provider API.
      const response = await fetch('https://www.gstatic.com/firebasejs/' + registrationWebSdkVersion + '/' + name,
        {redirect: 'error', signal: AbortSignal.timeout(30000)});
      if (!response.ok) throw Error('registration-web-sdk-download-failed');
      bytes = Buffer.from(await response.arrayBuffer());
    }
    if (createHash('sha256').update(bytes).digest('hex') !== expected) throw Error('registration-web-sdk-hash-mismatch');
    if (!cached) await writeFile(resolve(dir, name), bytes);
    result[name] = bytes;
  }
  return result;
}
