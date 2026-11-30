// Optional transport only. Does not select, authorize, reorder or cache rows.
import { canonicalBody } from './feed_body_contract.js';

export const packedFeedFormat = 'feed-packed-v1';
const columns = ['id', 'bodyVersion', 'selectionVersion', 'frozenContentHash', 'read', 'distanceKm'];
const unsafe = new Set(['__proto__', 'prototype', 'constructor']);
const validKey = key => typeof key === 'string' && !unsafe.has(key);

export function packFeedReply(reply) {
  if (!reply?.bodyPage) return reply;
  const { rows, ...page } = reply.bodyPage;
  if (!Array.isArray(rows) || rows.length > 50 || new Set(rows.map(row => row.id)).size !== rows.length) throw Error('invalid-pack-rows');
  const stateSchemas = [], schemas = new Map();
  const packed = rows.map(row => {
    if (Object.keys(row).some(key => key !== 'state' && !columns.includes(key)) || columns.some(key => !(key in row)) ||
        !row.state || row.state.bodyVersion !== row.bodyVersion || row.state.selectionVersion !== row.selectionVersion) throw Error('invalid-pack-row');
    const keys = Object.keys(row.state).filter(key => !['bodyVersion', 'selectionVersion'].includes(key)).sort();
    if (keys.some(key => !validKey(key))) throw Error('invalid-pack-state');
    const identity = JSON.stringify(keys);
    if (!schemas.has(identity)) { schemas.set(identity, stateSchemas.length); stateSchemas.push(keys); }
    return [schemas.get(identity), ...columns.map(key => row[key]), ...keys.map(key => row.state[key])];
  });
  const result = { ...reply, wireFormat: packedFeedFormat, bodyPage: { ...page, stateSchemas, rows: packed } };
  if (reply.newsCheckpoint !== undefined && canonicalBody(reply.newsCheckpoint) === canonicalBody(page.newsCheckpoint ?? null)) result.newsCheckpoint = true;
  return result;
}

// Used by local HTTP probes and cross-language fixtures, not by the host.
export function unpackFeedReply(reply) {
  if (reply?.wireFormat === undefined) return reply;
  if (reply.wireFormat !== packedFeedFormat || !reply.bodyPage) throw Error('invalid-packed-feed');
  const { stateSchemas, rows, ...page } = reply.bodyPage;
  if (!Array.isArray(stateSchemas) || stateSchemas.length > 50 || !Array.isArray(rows) || rows.length > 50 ||
      stateSchemas.some(keys => !Array.isArray(keys) || keys.some(key => !validKey(key) || ['bodyVersion', 'selectionVersion'].includes(key)) ||
        new Set(keys).size !== keys.length)) throw Error('invalid-packed-schemas');
  const decoded = rows.map(row => {
    if (!Array.isArray(row) || !Number.isSafeInteger(row[0]) || !stateSchemas[row[0]] || row.length !== 7 + stateSchemas[row[0]].length) throw Error('invalid-packed-row');
    const state = Object.fromEntries(stateSchemas[row[0]].map((key, i) => [key, row[7 + i]]));
    const descriptor = Object.fromEntries(columns.map((key, i) => [key, row[i + 1]]));
    return { ...descriptor, state: { ...state, bodyVersion: descriptor.bodyVersion, selectionVersion: descriptor.selectionVersion } };
  });
  if (new Set(decoded.map(row => row.id)).size !== decoded.length) throw Error('duplicate-packed-row');
  const root = { ...reply }; delete root.wireFormat;
  if (root.newsCheckpoint === true && page.newsCheckpoint === undefined) throw Error('missing-packed-checkpoint');
  return { ...root, ...(root.newsCheckpoint === true ? { newsCheckpoint: page.newsCheckpoint } : {}),
    bodyPage: { ...page, rows: decoded } };
}
