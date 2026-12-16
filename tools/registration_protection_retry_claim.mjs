import {digest,retryApproval} from './registration_protection_state.mjs';
import {openRegistrationJournal} from './registration_protection_journal.mjs';
import {resolve} from 'node:path';

// One local approved continuation across ALL child filenames. The same durable
// lock protocol is used for claims and journals; a crash never frees a claim.
export const retryClaimName='audit-retry-2026-12-16.json';
export async function reserveRetryClaim({root,child,plan,saveChild}) {
  if(typeof child!=='string'||!child.endsWith('.json')||child===retryClaimName||plan.kind!=='registration-dev-audit-retry'||plan.approval!==retryApproval)throw Error('reserved-retry-name');
  const store=openRegistrationJournal(resolve(root,retryClaimName),{allowedRoot:root});
  try {
    if(store.load())throw Error('retry-already-reserved');
    await store.save({version:1,approval:retryApproval,child,planDigest:plan.digest,parentDigest:plan.evidence.checkpointDigest,used:false});
    // Keep a reservation even when the child write fails or its ACK is lost.
    await saveChild();
  } finally {store.close();}
}
export async function checkRetryClaim({root,child,plan,consume=false,recover=false,now=Date.now()}) {
  const store=openRegistrationJournal(resolve(root,retryClaimName),{allowedRoot:root,recover});
  try {
    const claim=store.load();
    if(claim?.version!==1||claim.approval!==retryApproval||claim.child!==child||claim.planDigest!==plan.digest||claim.parentDigest!==plan.evidence.checkpointDigest)throw Error('retry-claim-mismatch');
    if(consume) {
      if(claim.used)throw Error('retry-already-consumed');
      await store.save({...claim,used:true,usedAt:new Date(now).toISOString()});
    }else if(!claim.used)throw Error('retry-claim-not-consumed');
    return digest(claim);
  } finally {store.close();}
}
