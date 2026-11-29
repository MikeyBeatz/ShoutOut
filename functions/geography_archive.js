// Geography-only equivalence never rewrites an archive or a report's scope.
// Its lifetime is inherited from the two retained, validated archive records.
import { createHash } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { lifecycleBodyHash, validateLifecycleArchive } from './content_lifecycle.js';

const digest = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
export function geographyArchiveOrigin(data) {
  const stamp = data?.sourceCreateTime ?? (data?.captureMode === 'atomic-write' ? data.archivedAt : null);
  return stamp instanceof Timestamp ? stamp : null;
}
export function geographyArchiveIdentity(data, key) {
  if (data.redactedFromHash !== undefined || !digest(key)) return null;
  return data.geographyRootKey ?? key;
}
export async function geographicEvidenceIdentity(tx, db, report, cache = new Map()) {
  if (!digest(report?.contentArchiveKey) || !digest(report?.shoutArchiveKey) || report.parentContextPurged === true) return null;
  const read = async key => {
    const path = `contentLifecycleArchive/${key}`;
    if (!cache.has(path)) cache.set(path, await tx.get(db.doc(path)));
    const doc = cache.get(path);
    if (!doc.exists) return null;
    validateLifecycleArchive(db, doc.id, doc.data());
    const data = doc.data();
    if (data.geographyRootKey !== undefined) {
      if (!digest(data.geographyRootKey) || data.geographyRootKey === key || data.kind !== 'shout' ||
          !(data.geographySourceCreateTime instanceof Timestamp) || !data.sourceCreateTime?.isEqual(data.geographySourceCreateTime)) return null;
      const rootPath = `contentLifecycleArchive/${data.geographyRootKey}`;
      if (!cache.has(rootPath)) cache.set(rootPath, await tx.get(db.doc(rootPath)));
      const original = cache.get(rootPath);
      if (!original.exists) return null;
      validateLifecycleArchive(db, original.id, original.data());
      const origin = original.data();
      if (!origin || origin.geographyRootKey !== undefined || origin.redactedFromHash !== undefined || origin.sourcePath !== data.sourcePath ||
          !origin.sourceCreatedAt.isEqual(data.sourceCreatedAt) || !origin.threadCreatedAt.isEqual(data.threadCreatedAt) ||
          origin.sourceCreateTime && !origin.sourceCreateTime.isEqual(data.geographySourceCreateTime) ||
          origin.archivedAt.toMillis() > data.geographySourceCreateTime.toMillis() ||
          lifecycleBodyHash({ ...origin.content, geography: data.content.geography }) !== lifecycleBodyHash(data.content)) return null;
    }
    return data;
  };
  const body = await read(report.contentArchiveKey), parent = await read(report.shoutArchiveKey);
  if (!body || !parent || parent.kind !== 'shout' || parent.sourcePath !== `shouts/${report.shoutId}` ||
      body.threadId !== report.shoutId || !body.threadCreatedAt.isEqual(parent.sourceCreatedAt)) return null;
  const expectedPath = `shouts/${report.shoutId}` + (body.kind === 'shout' ? '' :
    `/${body.kind === 'comment' ? 'comments' : 'privateReplies'}/${report.commentId ?? report.privateReplyId}`);
  if (body.sourcePath !== expectedPath || body.content.authorId !== report.authorId ||
      body.kind === 'shout' && report.contentArchiveKey !== report.shoutArchiveKey) return null;
  const a = geographyArchiveIdentity(body, report.contentArchiveKey), b = geographyArchiveIdentity(parent, report.shoutArchiveKey);
  return a && b ? createHash('sha256').update(JSON.stringify([a, b])).digest('hex') : null;
}
