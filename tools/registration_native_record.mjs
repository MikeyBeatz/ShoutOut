// Only this closed, credential-free schema may cross the machine boundary.
import {digest, target} from './registration_protection_state.mjs';

export const nativePilotKind = 'dev-native-window-v1';
const observed = {email:'AUDIT', auth:'UNENFORCED', firestore:'UNENFORCED'};
const fields = Object.keys(observed);
const required = ['kind','project','runId','stamp','sequence','binding','operator','baseline',
  'mirrored','start','end','attempted','restored','unconfirmed','pending','userSteps'];
const optional = ['emergency','observationEnd','reason','lastPoll','closed','closedAt','protectedStateMatched','rehearsal'];
const reasons = ['interrupted','operator-stop','window-ended','user-step-limit','setup-overrun',
  'unexpected-volume','monitor-overrun','observation-failed'];

function requireValid(value) {
  if (!value) throw Error('native-recovery-record-invalid');
}
function shape(value, keys, extra = []) {
  requireValid(value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype &&
    keys.every(k => Object.hasOwn(value, k)) && Reflect.ownKeys(value).every(k => {
      const field = Object.getOwnPropertyDescriptor(value, k);
      return (keys.includes(k) || extra.includes(k)) && field.enumerable && field.value !== undefined;
    }));
}
function list(values, choices) {
  requireValid(Array.isArray(values) && Object.getPrototypeOf(values) === Array.prototype &&
    values.length <= choices.length && Reflect.ownKeys(values).length === values.length + 1);
  for (let i = 0; i < values.length; i++) {
    requireValid(choices.includes(Object.getOwnPropertyDescriptor(values, i)?.value));
  }
  requireValid(new Set(values).size === values.length);
}
const hex = (s, n) => typeof s === 'string' && s.length === n && /^[a-f0-9]+$/.test(s);
const time = n => Number.isSafeInteger(n) && n >= 0 && n <= 8640000000000000;

export function validateNativeEntry(entry) {
  shape(entry, ['record','checksum']);
  const r = entry.record;
  shape(r, required, optional);
  requireValid(r.kind === nativePilotKind && r.project === target.project && r.mirrored === true &&
    hex(r.runId, 32) && hex(r.stamp, 32) && Number.isSafeInteger(r.sequence) && r.sequence > 0 &&
    [r.binding, r.operator, r.baseline].every(v => hex(v, 64)) &&
    time(r.start) && time(r.end) && r.end - r.start === 1800000 &&
    Number.isSafeInteger(r.userSteps) && r.userSteps >= 0 && r.userSteps <= 20);
  list(r.attempted, fields);
  list(r.restored, r.attempted);
  requireValid(r.attempted.every((v, i) => v === fields[i]) &&
    (r.unconfirmed === null || (r.unconfirmed === r.attempted.at(-1) && !r.restored.includes(r.unconfirmed))));
  if (r.reason !== undefined) requireValid(reasons.includes(r.reason));
  if (r.emergency !== undefined) requireValid(r.emergency === true && r.reason);
  if (r.rehearsal !== undefined) requireValid(r.rehearsal === true);
  if (r.restored.length) requireValid(r.reason);
  if (r.observationEnd !== undefined) {
    requireValid(r.reason && time(r.observationEnd) && r.start <= r.observationEnd && r.observationEnd <= r.end);
  }
  if (r.pending !== null) {
    shape(r.pending, ['field','value']);
    const {field, value} = r.pending;
    requireValid(r.attempted.includes(field) && !r.restored.includes(field) &&
      (value === 'OFF' ? r.reason && r.unconfirmed !== field :
        r.unconfirmed === field && value === observed[field]));
  }
  if (r.lastPoll !== undefined) {
    shape(r.lastPoll, ['end','tokens','verdicts']);
    const {end, tokens, verdicts} = r.lastPoll;
    const at = typeof end === 'string' ? Date.parse(end) : NaN;
    requireValid(time(at) && new Date(at).toISOString() === end && at >= r.start && at <= r.end &&
      [tokens, verdicts].every(v => typeof v === 'string' && /^\d{1,32}$/.test(v)));
  }
  if (r.closed !== undefined || r.closedAt !== undefined || r.protectedStateMatched !== undefined) {
    requireValid(r.closed === true && r.reason && time(r.closedAt) && r.closedAt >= r.start &&
      r.pending === null && r.unconfirmed === null && r.restored.length === r.attempted.length &&
      typeof r.protectedStateMatched === 'boolean');
  }
  requireValid(hex(entry.checksum, 64) && entry.checksum === digest(r));
  return entry;
}
