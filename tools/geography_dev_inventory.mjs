// Read-only metadata inventory. No provider, key, write batch or mutation CLI.
import { createHash } from 'node:crypto';
import { resolve, relative, isAbsolute, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileSync, mkdirSync } from 'node:fs';
import { feedAdminDatabase } from './feed_admin_database.mjs';
import { canonical } from '../functions/feed_block_index.js';
import { geographyCacheKey } from '../functions/geography_provider.js';
const project = 'shoutout-dev-46c81', root = resolve(import.meta.dirname, '..');
const hash = value => createHash('sha256').update(canonical(value)).digest('hex');
const stamp = value => value && Number.isSafeInteger(value.seconds) && Number.isSafeInteger(value.nanoseconds) ? [value.seconds, value.nanoseconds] : null;
const identity = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const metadata = ['status', 'createdAt', 'expiresAt', 'publicUntil', 'contentHash', 'contentArchiveKey', 'geography.schemaVersion', 'geography.resolutionStatus', 'location'];
export async function collectGeographyInventory(db, { sourceCommit, after: startAfter = null, clock = () => new Date() } = {}) {
  if (db?.projectId !== project && !(db?.projectId === 'shoutout-rules-test' && process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080')) throw Error('geography-inventory-explicit-target-required');
  if (!/^[a-f0-9]{40}$/.test(sourceCommit ?? '') || typeof clock !== 'function') throw Error('geography-inventory-source-required');
  if (startAfter !== null && !/^[A-Za-z0-9_-]{1,128}$/.test(startAfter)) throw Error('geography-inventory-cursor-required');
  const now = clock(); if (!(now instanceof Date) || !Number.isSafeInteger(now.getTime())) throw Error('geography-inventory-clock');
  const rows = [], counts = { scanned: 0, active: 0, needsGeography: 0, alreadyResolved: 0, excluded: 0, needsReview: 0 };
  let after = startAfter, complete = false;
  for (let page = 0; page < 20; page++) {
    let query = db.collection('shouts').orderBy('__name__').select(...metadata).limit(50);
    if (after) query = query.startAfter(after);
    const result = await query.get();
    for (const doc of result.docs) {
      const end = doc.get('publicUntil') ?? doc.get('expiresAt');
      const active = doc.get('status') === 'active' && stamp(end) && end.toMillis() > now.getTime();
      let state = 'excluded', cacheKey = null;
      if (active) {
        counts.active++;
        if (doc.get('geography.schemaVersion') === 1 && doc.get('geography.resolutionStatus') !== 'zeroResults') state = 'alreadyResolved';
        else if (!identity(doc.get('contentHash')) || !identity(doc.get('contentArchiveKey')) || !stamp(doc.get('createdAt'))) state = 'needsReview';
        else { try { cacheKey = geographyCacheKey(doc.get('location')); state = 'needsGeography'; } catch { state = 'needsReview'; } }
      }
      counts.scanned++; counts[state]++;
      rows.push({ path: doc.ref.path, createTime: stamp(doc.createTime), updateTime: stamp(doc.updateTime), state,
        contentHash: identity(doc.get('contentHash')) ? doc.get('contentHash') : null,
        contentArchiveKey: identity(doc.get('contentArchiveKey')) ? doc.get('contentArchiveKey') : null,
        publicUntil: stamp(end), cacheKey });
    }
    after = result.docs.at(-1)?.id ?? after;
    if (result.size < 50) { complete = true; break; }
  }
  const controls = {};
  for (const path of ['geographyControl/current', 'feedIndexControl/current', 'contentLifecycleControl/current']) {
    const doc = await db.doc(path).get(); controls[path] = doc.exists ? { updateTime: stamp(doc.updateTime),
      mode: ['off', 'active', 'paused', 'building'].includes(doc.get('mode')) ? doc.get('mode') : 'unknown',
      revision: Number.isSafeInteger(doc.get('revision')) ? doc.get('revision') : null,
      schemaVersion: Number.isSafeInteger(doc.get('schemaVersion')) ? doc.get('schemaVersion') : null } : null;
  }
  const body = { schemaVersion: 1, projectId: db.projectId, sourceCommit, checkedAt: now.toISOString(), counts, rows, controls,
    after: startAfter, nextAfter: after, complete, cloudWrites: 0, providerCalls: 0,
    note: 'Metadata only, not a transaction-wide snapshot or authorization to mutate. Runtime rechecks authors/accounts and each source incarnation.' };
  return { ...body, digest: hash(body) };
}
export function parseGeographyInventoryArguments(argv) {
  const options = {};
  for (let n = 0; n < argv.length; n += 2) {
    if (!['--project', '--source-commit', '--output', '--after'].includes(argv[n]) || typeof argv[n + 1] !== 'string' ||
        argv[n + 1].startsWith('--') || Object.hasOwn(options, argv[n])) throw Error('geography-inventory-read-only-arguments-required');
    options[argv[n]] = argv[n + 1];
  }
  if (options['--project'] !== project || !/^[a-f0-9]{40}$/.test(options['--source-commit'] ?? '') || !options['--output']) throw Error('geography-inventory-explicit-dev-source-output-required');
  const output = resolve(root, options['--output']), inside = relative(root, output);
  if (!inside || inside.startsWith('..') || isAbsolute(inside)) throw Error('geography-inventory-workspace-output-required');
  if (options['--after'] && !/^[A-Za-z0-9_-]{1,128}$/.test(options['--after'])) throw Error('geography-inventory-cursor-required');
  return { output, sourceCommit: options['--source-commit'], after: options['--after'] ?? null };
}
export async function geographyInventoryMain(argv, { openDatabase = feedAdminDatabase } = {}) {
  const options = parseGeographyInventoryArguments(argv), db = await openDatabase(project);
  try {
    if (db.projectId !== project) throw Error('geography-inventory-database-project-mismatch');
    const result = await collectGeographyInventory(db, options);
    mkdirSync(dirname(options.output), { recursive: true }); writeFileSync(options.output, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
    return { projectId: project, counts: result.counts, digest: result.digest, complete: result.complete,
      nextAfter: result.nextAfter, cloudWrites: 0, providerCalls: 0, output: options.output };
  } finally { await db.terminate(); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  geographyInventoryMain(process.argv.slice(2)).then(result => process.stdout.write(JSON.stringify(result) + '\n')).catch(() => {
    process.stderr.write('geography-inventory-failed; no mutation or provider operation is implemented by this command\n'); process.exitCode = 1;
  });
}
