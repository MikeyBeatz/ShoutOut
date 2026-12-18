// Explicit local candidate; no existing release builder enables this gate.
import { validateConfig } from '../web_environment.mjs';

export function nicknameClientCandidate(config, phase) {
  if (!['off', 'compatibility', 'active', 'rollback'].includes(phase) || config?.environment !== 'dev' ||
      config.firebase?.projectId !== 'shoutout-dev-46c81' || config.hostingSite !== 'shoutout-dev-46c81') throw Error('nickname-client-explicit-dev-required');
  const candidate = { ...config, serverNickname: ['active', 'rollback'].includes(phase) };
  validateConfig(candidate, 'dev');
  return candidate;
}
export function nicknameRulesCandidate(source, enabled = false) {
  if (typeof enabled !== 'boolean') throw Error('nickname-rules-option-invalid');
  const marker = 'false; // nickname-authority-gate: local preparation only';
  if (source.split(marker).length !== 2) throw Error('nickname-rules-gate-drift');
  return enabled ? source.replace(marker, 'true; // nickname-authority-gate: prepared candidate') : source;
}
