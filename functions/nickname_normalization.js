import { HttpsError } from 'firebase-functions/v2/https';
export const nicknameNormalizationVersion = 'web-u17-v1';
export function normalizeNickname(name) {
  if (process.versions.unicode !== '17.0') throw new HttpsError('failed-precondition', 'nickname-normalization-runtime-changed');
  if (typeof name !== 'string' || name.length > 48 || [...name].length < 3 || [...name].length > 24 ||
      /^[\p{L}0-9]+([-_][\p{L}0-9]+)*$/u.exec(name)?.[0] !== name) throw new HttpsError('invalid-argument', 'nickname-format');
  // No trim, locale conversion, accent removal, or NFC rewrite.
  return name.toLowerCase();
}
export function validNicknameReservationKey(key, version) {
  if (version === undefined) return typeof key === 'string' && key.length >= 3 && key.length <= 24 &&
    key === key.toLowerCase() && /^[\p{L}0-9]+([-_][\p{L}0-9]+)*$/u.exec(key)?.[0] === key;
  return version === nicknameNormalizationVersion && process.versions.unicode === '17.0' &&
    typeof key === 'string' && key.length >= 3 && key.length <= 96 && key === key.toLowerCase() &&
    /^[\p{L}\p{M}0-9]+([-_][\p{L}\p{M}0-9]+)*$/u.exec(key)?.[0] === key;
}
export function validStoredNicknameIdentity(data) {
  if (!data || !validNicknameReservationKey(data.nicknameLower, data.nicknameNormalizationVersion) || typeof data.nickname !== 'string') return false;
  if (data.nicknameNormalizationVersion === undefined) return data.nickname.toLowerCase() === data.nicknameLower;
  try { return normalizeNickname(data.nickname) === data.nicknameLower; } catch { return false; }
}
