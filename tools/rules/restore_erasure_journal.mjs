// Only the two synthetic restore drills use this format. Its independent
// high-water mark must not be inferred from what survived in the snapshot.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export const digest = value => createHash('sha256').update(value).digest('hex');

export function replayDecisions({profiles, sequence}, journal, manifest) {
  assert(journal && digest(journal) === manifest.journal, 'incomplete decisions');
  const allowed = new Map(profiles.map(p => [p.uid, {...p}]));
  assert.equal(allowed.size, profiles.length, 'duplicate identity');
  let cursor = sequence;
  for (const event of JSON.parse(journal)) {
    assert.equal(event.sequence, ++cursor, 'gap');
    const p = allowed.get(event.uid);
    assert(p && p.incarnation === event.incarnation, 'identity mismatch');
    switch (event.kind) {
      case 'erase':
      case 'restrict':
        allowed.delete(event.uid);
        break;
      case 'correct':
        assert.equal(typeof event.nickname, 'string', 'missing correction');
        p.nickname = event.nickname;
        break;
      case 'revoke':
        assert.equal(p.role, 'administrator', 'unexpected role');
        p.role = 'moderator';
        break;
      default: throw Error('unsupported decision');
    }
  }
  assert.equal(cursor, manifest.through, 'stale journal');
  return allowed;
}
