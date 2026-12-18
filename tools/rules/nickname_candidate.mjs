// Explicit local candidate; no existing release builder enables this gate.
export function nicknameRulesCandidate(source, enabled = false) {
  if (typeof enabled !== 'boolean') throw Error('nickname-rules-option-invalid');
  const marker = 'false; // nickname-authority-gate: local preparation only';
  if (source.split(marker).length !== 2) throw Error('nickname-rules-gate-drift');
  return enabled ? source.replace(marker, 'true; // nickname-authority-gate: prepared candidate') : source;
}
