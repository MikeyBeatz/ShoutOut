import { logoHash } from './business_logo_dev_release.mjs';
import { logoServerSource, logoServerPlan } from './business_logo_read_dev.mjs';
const project = 'shoutout-dev-46c81', uid = 'fixture';
const avatar = avatarId => ({ avatarId, avatarBackgroundStart: 'teal', avatarBackgroundEnd: 'navy', avatarGradientDirection: 'diagonal' });
const path = n => `businessLogos/${uid}/logo-${n}.png`;
export const receipt = (n, removed = false) => ({ id: `operation-${n}`, createdAt: n * 1000, expiresAt: n * 1000 + 7 * 86400000,
  result: { status: 'complete', path: removed ? null : path(n), version: removed ? null : n } });
export const object = n => ({ path: path(n), generation: String(n * 100), digest: (n === 6 ? 'b' : 'a').repeat(64), size: 1024, contentType: 'image/png' });
export function fixture() {
  const original = { projectId: project, uid, sourceCommit: logoServerSource, planDigest: logoServerPlan,
    priorReceiptIds: [], originalAvatar: avatar('otter'), A: object(1), colors: { A: [24,160,133,255], B: [124,77,255,255] } };
  const body = { status: 'PROPOSAL_NOT_APPLIED', projectId: project, originalServerPlan: logoServerPlan, originalServerSource: logoServerSource,
    readerSource: '454475a7607e4e31ad4f7bbd2b54f9d707eb3d07', uiSource: '74cf1afdd048417a3e32ff2385f0acf49459c828', originalAvatar: original.originalAvatar,
    observation: { sourceCommit: '74cf1afdd048417a3e32ff2385f0acf49459c828', cloudWrites: 0,
      profile: { ...avatar('owl'), businessLogoPath: path(5), businessLogoVersion: 5 }, objects: [object(5)],
      receipts: [receipt(1), receipt(2, true), receipt(3), receipt(4, true), receipt(5)] } };
  const proposal = { ...body, digest: logoHash(body) };
  const state = { original, projectId: project, reconciliationDigest: proposal.digest, operatorSource: 'a'.repeat(40), phase: 'first',
    A: object(5), finalAvatar: avatar('owl'), preservedReceipts: proposal.observation.receipts };
  const second = { profile: { ...avatar('owl'), businessLogoPath: path(6), businessLogoVersion: 6 }, objects: [object(6)],
    receipts: [...proposal.observation.receipts, receipt(6)] };
  return { original, proposal, state, second };
}
