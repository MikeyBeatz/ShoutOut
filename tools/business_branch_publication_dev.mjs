// Reuses the existing exact-CI, source ZIP, revision-drain and cloud comparisons.
// No implicit deployments, content changes, Auth calls or quota resets.
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { canonical } from '../functions/feed_block_index.js';
import { branchPublicationIndex } from '../functions/business_branch_publication_limits.js';
import { prepareFunctionArtifact } from './function_artifact.mjs';
import { assertPremiumRelease, premiumProject, provePremiumCloud } from './business_premium_dev.mjs';
import { promoHash } from './business_promo_dev.mjs';
const phases = ['compatibility', 'active', 'rollback'];
const field = 'SHOUTOUT_BUSINESS_BRANCH_PUBLICATION_LIMITS_PHASE';
const base = `https://firestore.googleapis.com/v1/projects/${premiumProject}/databases/(default)/collectionGroups/shouts/indexes`;
const { collectionGroup: ignored, ...spec } = branchPublicationIndex;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
export function publicationEnvironment(env, phase) {
  if (!phases.includes(phase) || env?.SHOUTOUT_BUSINESS_BRANCH_PREMIUM_PHASE !== 'active' || env.SHOUTOUT_BUSINESS_PREMIUM_PHASE !== 'active')
    throw Error('publication-existing-authority-required');
  if (env[field] !== undefined && !['off',...phases].includes(env[field]) ||
      ['active','rollback'].includes(env[field]) && phase === 'compatibility') throw Error('publication-phase-regression');
  const values = { ...Object.fromEntries(Object.entries(env).filter(([k]) => k.startsWith('SHOUTOUT_'))), [field]: phase };
  return Object.entries(values).sort(([a],[b]) => a.localeCompare(b)).map(([k,v]) => {
    if (!/^[A-Z0-9_]+$/.test(k) || typeof v !== 'string' || /[\r\n]/.test(v)) throw Error('publication-unsafe-environment');
    return `${k}=${JSON.stringify(v)}`;
  }).join('\n') + '\n';
}
export function preparePublicationArtifacts(root, before, phase) {
  const old = before.functions.find(f => f.name === 'createShout');
  if (before.projectId !== premiumProject || !old || old.state !== 'ACTIVE' || old.runtime !== 'nodejs22' ||
      old.cpu !== '1' || old.min !== 0 || old.max !== 1 || old.concurrency !== 1 || old.timeout !== 15 ||
      !['256Mi','256MiB','256M'].includes(old.memory)) throw Error('publication-target-required');
  const environment = publicationEnvironment(old.env, phase);
  const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }).trim();
  const artifact = prepareFunctionArtifact(root, `functions-branch-publication-${phase}`, 'content.js');
  const envFile = `.env.${premiumProject}`;writeFileSync(resolve(artifact.target, envFile), environment);
  const target = resolve(root, `build/branch-publication-${phase}`);mkdirSync(target, { recursive: true });
  const deployConfig = resolve(target, 'createShout.firebase.json');
  writeFileSync(deployConfig, JSON.stringify({ functions: { source: artifact.target, codebase: 'default' } }, null, 2) + '\n');
  const files = [...artifact.files, 'package.json', 'package-lock.json', envFile];
  const body = { kind: 'business-branch-publication-dev', projectId: premiumProject, phase,
    sourceCommit: git(['rev-parse','HEAD']), dirty: git(['status','--porcelain','--untracked-files=all']) !== '',
    functions: { createShout: { source: artifact.target, deployConfig, names: ['createShout'],
      hashes: Object.fromEntries(files.map(file => [file, hash(readFileSync(resolve(artifact.target,file)))])) } } };
  return { ...body, digest: promoHash(body) };
}
export function assertPublicationArtifact(root, manifest, before, proof, digest) {
  assertPremiumRelease(premiumProject, proof);
  const { digest: actual, ...body } = manifest ?? {};
  if (actual !== digest || actual !== promoHash(body) || body.dirty || body.sourceCommit !== proof.commit ||
      body.projectId !== premiumProject || body.kind !== 'business-branch-publication-dev' || !phases.includes(body.phase) ||
      canonical(Object.keys(body.functions ?? {})) !== canonical(['createShout'])) throw Error('publication-artifact-proof');
  const group = body.functions.createShout, expected = resolve(root,`build/functions-branch-publication-${body.phase}`);
  if (group.source !== expected || canonical(group.names) !== canonical(['createShout'])) throw Error('publication-artifact-scope');
  if (group.deployConfig !== resolve(root,`build/branch-publication-${body.phase}/createShout.firebase.json`) ||
      canonical(JSON.parse(readFileSync(group.deployConfig,'utf8'))) !== canonical({functions:{source:expected,codebase:'default'}})) throw Error('publication-deploy-config-drift');
  const pkg=JSON.parse(readFileSync(resolve(root,'functions/package.json'),'utf8'));pkg.main='content.js';delete pkg.scripts;
  if (canonical(pkg)!==canonical(JSON.parse(readFileSync(resolve(expected,'package.json'),'utf8'))) ||
      hash(readFileSync(resolve(root,'functions/package-lock.json')))!==group.hashes['package-lock.json'] || !group.hashes['content.js']) throw Error('publication-package-drift');
  for (const [file,digest] of Object.entries(group.hashes)) {
    if (!/^[A-Za-z0-9_.-]+$/.test(file) || hash(readFileSync(resolve(expected,file))) !== digest) throw Error('publication-artifact-hash');
    if (file.endsWith('.js')) {
      const code=readFileSync(resolve(root,'functions',file),'utf8');
      if (hash(Buffer.from(code)) !== digest) throw Error('publication-source-drift');
      for (const match of code.matchAll(/\b(?:from\s*|import\s*)['"](\.\/[A-Za-z0-9_.-]+\.js)['"]/g))
        if (!group.hashes[match[1].slice(2)]) throw Error('publication-incomplete-module-graph');
    }
  }
  const listed = readdirSync(expected,{withFileTypes:true}).filter(f=>f.isFile()).map(f=>f.name).sort();
  if (canonical(listed) !== canonical(Object.keys(group.hashes).sort())) throw Error('publication-extra-artifact-file');
  const old = before.functions.find(f=>f.name==='createShout');
  if (!old || readFileSync(resolve(expected,`.env.${premiumProject}`),'utf8') !== publicationEnvironment(old.env,body.phase)) throw Error('publication-environment-drift');
  return true;
}
function normalized(index) {
  const fields = index.fields ?? [], documentNames = fields.filter(f=>f.fieldPath==='__name__');
  if (documentNames.length && (documentNames.length!==1 || fields.at(-1)!==documentNames[0] || documentNames[0].order!=='DESCENDING')) return null;
  return { queryScope:index.queryScope,fields:fields.filter(f=>f.fieldPath!=='__name__') };
}
export async function collectPublicationIndexPlan(call) {
  const indexes=[];let token;
  for(let page=0;;page++){
    if(page>=20)throw Error('publication-index-pagination');
    const result=await call('GET',`${base}${token?'?pageToken='+encodeURIComponent(token):''}`);
    for(const index of result.indexes??[]){
      if(!index.name?.startsWith(`projects/${premiumProject}/databases/(default)/collectionGroups/`))throw Error('publication-foreign-index');
      if(index.name.startsWith(base.slice('https://firestore.googleapis.com/v1/'.length)+'/'))indexes.push(index);
    }
    token=result.nextPageToken;if(!token)break;
  }
  const matches=indexes.filter(i=>canonical(normalized(i))===canonical(spec));
  if(matches.length>1||matches.some(i=>!['READY','CREATING'].includes(i.state)))throw Error('publication-index-state');
  const value={kind:'branch-publication-index',projectId:premiumProject,changesTTL:false,spec,
    state:matches[0]?.state??'MISSING',name:matches[0]?.name??null,
    actions:matches.length?[]:[{method:'POST',resource:base,body:spec}]};
  return {...value,digest:promoHash(value)};
}
export async function applyPublicationIndexPlan(plan,{approvedDigest,proof,call}) {
  assertPremiumRelease(premiumProject,proof);
  const {digest,...body}=plan??{};
  if(digest!==approvedDigest||digest!==promoHash(body)||body.projectId!==premiumProject||body.kind!=='branch-publication-index'||body.changesTTL!==false||
      canonical(body.spec)!==canonical(spec)||!['MISSING','CREATING','READY'].includes(body.state)||
      canonical(body.actions)!==canonical(body.state==='MISSING'?[{method:'POST',resource:base,body:spec}]:[]))throw Error('publication-index-proof');
  const current=await collectPublicationIndexPlan(call);
  if(current.actions.some(a=>!body.actions.some(b=>canonical(a)===canonical(b))))throw Error('publication-index-drift');
  for(const action of current.actions)await call(action.method,action.resource,action.body);
  return {submitted:current.actions.length,changesTTL:false};
}
export async function provePublicationCloud(call,before,manifest,{readHttp=fetch}={}) {
  return provePremiumCloud(call,before,manifest,before.rules,{scope:'publication',readHttp});
}
