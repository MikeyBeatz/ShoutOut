// Synthetic fixture only; never use these numbers as a live policy.
import {createHash} from 'node:crypto';
import {Buffer} from 'node:buffer';
export const laboratoryPolicy = (overrides = {}) => ({schemaVersion: 1, purpose: 'laboratory-only', projectId: 'shoutout-rules-test', scopeId: 'unit',
  keyFingerprint: createHash('sha256').update(Buffer.alloc(32, 7)).digest('hex'),
  global: {limit: 5, windowMs: 60000}, ip: {limit: 2, windowMs: 60000}, receiptRetentionMs: 120000,
  ipRetentionMs: 120000, eventMaxAgeMs: 60000, clockSkewMs: 1000, handlerBudgetMs: 4000, ...overrides});
export const laboratoryEvent = (id = 'a', time = 1700000000000, provider = 'password', ip = '192.0.2.1') => ({
  eventId: id, eventType: 'providers/cloud.auth/eventTypes/user.beforeCreate:' + provider, timestamp: new Date(time).toISOString(), authType: 'USER',
  resource: {name: 'projects/shoutout-rules-test', service: 'identitytoolkit.googleapis.com'}, data: {uid: 'synthetic-' + id},
  ipAddress: ip, additionalUserInfo: {providerId: provider},
});
