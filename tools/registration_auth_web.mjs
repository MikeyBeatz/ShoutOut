// Bind the operator's out-of-band digest to a small, public release manifest.
// This module is never required to restore the previous App Check mode.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {digest, target} from './registration_protection_state.mjs';
import {bodyOf} from './registration_native_session.mjs';

const names = ['index.html','app-config.json','main.dart.js','auth-action.html'];
const rollback = '2696d443c2484722ff9b3ad4e0365e47ec7efe3398b5c1472acad12b36f88ba4';
const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const keys = (value, list) => value && typeof value === 'object' &&
  Object.keys(value).length === list.length && list.every(name => Object.hasOwn(value, name));

export function releaseDigest(proof) {
  if (!keys(proof, ['sourceCommit','ciRun','artifactDigest','rollbackDigest','files']) ||
      typeof proof.sourceCommit !== 'string' || !/^[a-f0-9]{40}$/.test(proof.sourceCommit) ||
      typeof proof.ciRun !== 'string' || !/^[1-9]\d{0,19}$/.test(proof.ciRun) ||
      !sha(proof.artifactDigest) || proof.rollbackDigest !== rollback ||
      !keys(proof.files, names) || !names.every(name => sha(proof.files[name]))) {
    throw Error('auth-window-release');
  }
  return digest(proof);
}

export async function verifyAuthWeb({release, request = fetch,
  readProof = () => JSON.parse(readFileSync(new URL('../auth-release.json', import.meta.url), 'utf8'))}) {
  const proof = readProof();
  if (release !== releaseDigest(proof)) throw Error('auth-window-release');
  const signal = AbortSignal.timeout(15000);
  await Promise.all(['web.app','firebaseapp.com'].flatMap(domain =>
    [...names,'','auth/action'].map(async path => {
      const expected = proof.files[path === 'auth/action' ? 'auth-action.html' : path || 'index.html'];
      const url = 'https://' + target.project + '.' + domain + '/' + path;
      const response = await request(url, {cache:'no-store', credentials:'omit', redirect:'error', signal});
      if (response.status !== 200 || response.redirected ||
          createHash('sha256').update(await bodyOf(response, 16 * 1024 * 1024)).digest('hex') !== expected) {
        throw Error('auth-window-hosting');
      }
    })));
}
