import { premiumRulesCandidate } from '../business_premium_dev.mjs';
export function branchPremiumRulesCandidate(config, source) {
  const prepared = premiumRulesCandidate(config, source).after;
  const marker = 'function branchPremiumEnabled() { return false; }';
  const active = 'function branchPremiumEnabled() { return true; }';
  if (prepared.split(marker).length !== 2 || prepared.includes(active)) throw Error('branch-premium-rules-source-drift');
  return prepared.replace(marker, active);
}
