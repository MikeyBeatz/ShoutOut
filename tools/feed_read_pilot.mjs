// Read-only pilot operator. Publications/deletions use the real existing client.
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync } from 'node:fs';
import { resolve, relative, isAbsolute, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { feedAdminDatabase } from './feed_admin_database.mjs';
import { inspectTransitionRelease } from './feed_generation_transition.mjs';
import { assertFeedReadRelease, feedReadProject as project } from './feed_read_dev_release.mjs';
import { planReadPilot, validateReadPilot, adoptReadPilot, inspectReadPilot } from '../functions/feed_read_pilot.js';
const root = resolve(import.meta.dirname, '..');
const local = value => { const path = resolve(root, value), rel = relative(root, path);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) throw Error('read-pilot-workspace-path'); return path; };
export function parseReadPilotArgs(argv) {
  const [action, ...args] = argv, o = {};
  if (!['plan', 'status', 'adopt', 'finish'].includes(action) || args.length % 2) throw Error('read-pilot-explicit-action');
  for (let i = 0; i < args.length; i += 2) {
    if (!['--project', '--state', '--actors', '--label', '--ci-run', '--approved-digest', '--confirm-project', '--clients-complete'].includes(args[i]) ||
        !args[i + 1] || args[i + 1].startsWith('--') || Object.hasOwn(o, args[i])) throw Error('read-pilot-invalid-options'); o[args[i]] = args[i + 1];
  }
  if (o['--project'] !== project || !o['--state']) throw Error('read-pilot-exact-dev');
  local(o['--state']); if (o['--actors']) local(o['--actors']);
  if (action === 'plan' && (!o['--actors'] || existsSync(local(o['--state'])))) throw Error('read-pilot-new-state-actors');
  if (action === 'adopt' && !['A', 'B'].includes(o['--label'])) throw Error('read-pilot-exact-label');
  if (['adopt', 'finish'].includes(action) && (!/^\d+$/.test(o['--ci-run'] ?? '') ||
      !/^[a-f0-9]{64}$/.test(o['--approved-digest'] ?? '') || o['--confirm-project'] !== project)) throw Error('read-pilot-approved-ci-required');
  if (action === 'finish' && o['--clients-complete'] !== 'yes') throw Error('read-pilot-client-proof-required');
  return { action, o };
}
export async function main(argv, { openDatabase = feedAdminDatabase, inspectRelease = inspectTransitionRelease } = {}) {
  delete process.env.DEBUG; const { action, o } = parseReadPilotArgs(argv);
  if (['adopt', 'finish'].includes(action)) assertFeedReadRelease(project, inspectRelease(o));
  const file = local(o['--state']);
  const state = action === 'plan' ? null : JSON.parse(readFileSync(file, 'utf8'));
  if (state && o['--approved-digest'] && state.plan.digest !== o['--approved-digest']) throw Error('read-pilot-wrong-approved-digest');
  const db = await openDatabase(project);
  try {
    if (db.projectId !== project) throw Error('read-pilot-database-target');
    const save = value => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file + '.tmp', JSON.stringify(value, null, 2) + '\n'); renameSync(file + '.tmp', file); };
    if (action === 'plan') {
      const actors = JSON.parse(readFileSync(local(o['--actors']), 'utf8')); if (actors.projectId !== project) throw Error('read-pilot-actor-project');
      const plan = await planReadPilot(db, actors.actors, `mvp-readopt-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`);
      save({ v: 1, phase: 'planned', plan, bindings: {} }); return { phase: 'planned', digest: plan.digest, slots: plan.slots, cloudWrites: 0 };
    }
    validateReadPilot(db, state.plan);
    if (action === 'adopt') {
      if (!['planned', 'bound'].includes(state.phase)) throw Error('read-pilot-already-closed');
      state.bindings[o['--label']] = await adoptReadPilot(db, state.plan, o['--label'], state.bindings);
      state.phase = 'bound'; save(state); return { phase: state.phase, bindings: state.bindings, cloudWrites: 0 };
    }
    const result = await inspectReadPilot(db, state.plan, state.bindings, { deleted: action === 'finish' });
    if (action === 'finish') { state.phase = 'finished'; state.result = result; save(state); }
    return { phase: state.phase, ...result };
  } finally { await db.terminate(); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2))
  .then(value => process.stdout.write(JSON.stringify(value) + '\n')).catch(error => {
    process.stderr.write(JSON.stringify({ error: /^(read-|feed-)/.test(error.message ?? '') ? error.message : 'read-pilot-failed' }) + '\n'); process.exitCode = 1;
  });
