// Metadata-only ownership manifest. Record before sending a creating action.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { validateCreateShout } from '../functions/create_shout.js';
import { validateCreateComment } from '../functions/create_comment.js';
import { validateContentReport } from '../functions/create_content_report.js';
import { capacityViewerId, validateCapacityManifest, requireCapacity as check } from './cloud_capacity_core.mjs';
import { runnerDigest as hash, writeCapacityCheckpoint, readCapacityCheckpoint } from './cloud_capacity_runner.mjs';
const id = value => createHash('sha256').update(value).digest('hex');

export function createCapacityWriteRegistry(manifest, file) {
  validateCapacityManifest(manifest);
  check(manifest.sessions === 100, 'capacity-registry-stage100-required');
  const users = new Set(Array.from({ length: 100 }, (_, i) => capacityViewerId(manifest, i)));
  const state = existsSync(file) ? readCapacityCheckpoint(file) : { digest: manifest.digest, actions: {} };
  check(state.digest === manifest.digest, 'capacity-registry-manifest-mismatch');
  const snapshot = () => ({ digest: state.digest, users: [...users], actions: structuredClone(state.actions),
    paths: Object.values(state.actions).map(row => row.path) });
  const save = () => writeCapacityCheckpoint(file, state); save();
  return {
    record(action) {
      if (!['createShout', 'createComment', 'createContentReport'].includes(action.endpoint)) return;
      const { endpoint, viewer: uid, data } = action;
      check(users.has(uid) && data?.expectedUserId === uid && typeof action.id === 'string', 'capacity-registry-user-required');
      const payload = ({ createShout: validateCreateShout, createComment: validateCreateComment, createContentReport: validateContentReport })[endpoint](data);
      const roots = new Set(Object.values(state.actions).filter(row => row.endpoint === 'createShout').map(row => row.path.split('/')[1]));
      let path;
      if (endpoint === 'createShout') path = 'shouts/' + id(`${uid}\n${payload.idempotencyKey}`);
      else {
        check(roots.has(payload.shoutId), 'capacity-registry-unowned-parent');
        if (endpoint === 'createComment') path = `shouts/${payload.shoutId}/comments/` + id(`${uid}\ncreateComment\n${payload.idempotencyKey}`);
        else { check(payload.targetType === 'shout', 'capacity-registry-report-type'); path = `reports/${uid}_${payload.shoutId}`; }
      }
      const record = { endpoint, userId: uid, path, fingerprint: hash({ endpoint, uid, payload }) };
      const prior = state.actions[action.id];
      if (prior) check(hash(prior) === hash(record), 'capacity-registry-request-changed');
      else {
        const sameKind = Object.values(state.actions).filter(row => row.endpoint === endpoint);
        check(sameKind.length < ({ createShout: 202, createComment: 10, createContentReport: 1 })[endpoint] &&
          !Object.values(state.actions).some(row => row.path === path), 'capacity-registry-dataset-limit');
        state.actions[action.id] = record; save();
      }
    },
    snapshot,
    summary() { const s = snapshot(); return { digest: manifest.digest, ownershipDigest: hash(s),
      publications: s.paths.filter(path => /^shouts\/[^/]+$/.test(path)).length,
      comments: s.paths.filter(path => path.includes('/comments/')).length, reports: s.paths.filter(path => path.startsWith('reports/')).length,
      retainedText: false, retainedTokens: false }; },
  };
}
